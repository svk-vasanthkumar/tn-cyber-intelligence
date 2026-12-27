import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const widths = [1920, 1440, 1366, 1024, 768, 390]
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  })
  const page = await context.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requests.push(request.url()))
  page.setDefaultTimeout(12000)

  const button = (name) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const heading = (name) =>
    page.getByRole('heading', { name, level: 1, exact: true })

  async function axe(label) {
    if (!(await page.evaluate(() => Boolean(window.axe)))) {
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    }
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          },
        })
      ).violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
    )
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }

  async function checkWidths(label) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 1,
      )
      assert.equal(overflow, false, `${label} overflow at ${width}px`)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  }

  async function loginAs(username) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await page
      .getByRole('heading', { name: /^(Dashboard|Audit Logs)$/, level: 1 })
      .waitFor()
  }

  // 1. Non-admin denied access to /admin/audit
  await loginAs('analyst_demo')
  await page.goto(origin + '/admin/audit')
  await heading('403 — Access Denied').waitFor()
  await button('Demo Yazhan').click()
  await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
  await heading('Officer sign-in').waitFor()

  // 2. Administrator access + seed a synthetic formula-injection test event
  await loginAs('admin_demo')
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    raw.data.audit.push({
      id: 'AUD-FORMULA-TEST',
      actorId: 'OFF-1',
      actorRole: 'investigator',
      action: 'test-formula',
      resourceType: 'complaint',
      resourceId: 'C-001',
      outcome: 'success',
      description: '=CMD("calc") synthetic check',
      createdAt: '2026-06-15T10:00:00.000Z',
    })
    raw.data.audit.push({
      id: 'AUD-SECRET-REDACT',
      actorId: 'OFF-0',
      actorRole: 'administrator',
      action: 'test-redact',
      resourceType: 'officer',
      resourceId: 'OFF-0',
      outcome: 'success',
      description: 'password=should-never-export',
      createdAt: '2026-06-15T10:05:00.000Z',
    })
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
  })

  await page.goto(origin + '/admin/audit')
  await heading('Audit Logs').waitFor()
  await axe('audit list light')
  await checkWidths('audit list')

  // No edit or delete controls rendered on audit table
  assert.equal(await page.getByRole('button', { name: /^Delete$/i }).count(), 0)
  assert.equal(await page.getByRole('button', { name: /^Edit$/i }).count(), 0)

  // Search & IST date filter
  await page.getByLabel('Search audit events').fill('AUD-FORMULA-TEST')
  await page.getByRole('link', { name: /AUD-FORMULA/i }).waitFor()

  // Open detail page & verify resource link
  await page.getByRole('link', { name: /AUD-FORMULA/i }).click()
  await heading('Audit Event Details').waitFor()
  await axe('audit detail light')
  await page.getByRole('link', { name: /TN-DEMO-001/i }).waitFor()

  // Back to list and test CSV & JSON exports
  await page.goto(origin + '/admin/audit')
  await heading('Audit Logs').waitFor()
  await page.getByLabel('From date (IST)').fill('2026-06-15')
  await page.getByLabel('To date (IST)').fill('2026-06-15')
  await page.getByRole('link', { name: /AUD-FORMULA/i }).waitFor()

  const csvDownloadPromise = page.waitForEvent('download')
  await button('Export CSV').click()
  const csvDownload = await csvDownloadPromise
  const csvStream = await csvDownload.createReadStream()
  const csvChunks = []
  for await (const chunk of csvStream) csvChunks.push(chunk)
  const csvText = Buffer.concat(csvChunks).toString('utf8')
  assert.ok(csvText.includes("'=CMD("), 'CSV formula injection must be neutralized')
  assert.ok(
    !csvText.includes('should-never-export'),
    'Sensitive keyword descriptions must be redacted from CSV export',
  )
  assert.ok(csvText.includes('AUD-FORMULA-TEST'))

  const jsonDownloadPromise = page.waitForEvent('download')
  await button('Export JSON').click()
  const jsonDownload = await jsonDownloadPromise
  const jsonStream = await jsonDownload.createReadStream()
  const jsonChunks = []
  for await (const chunk of jsonStream) jsonChunks.push(chunk)
  const jsonParsed = JSON.parse(Buffer.concat(jsonChunks).toString('utf8'))
  assert.equal(jsonParsed.synthetic, true)
  assert.equal(jsonParsed.timezone, 'Asia/Kolkata')
  assert.ok(jsonParsed.recordCount >= 2)
  assert.ok(!JSON.stringify(jsonParsed).includes('should-never-export'))

  // Export audit event recorded without exported payload
  const exportAudits = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    return raw.data.audit.filter((e) => e.action === 'export-csv' || e.action === 'export-json')
  })
  assert.ok(exportAudits.length >= 2)
  assert.ok(!JSON.stringify(exportAudits).includes('=CMD('))

  // Dark mode + enlarged Tamil
  await page.evaluate(() => {
    localStorage.setItem(
      'tnci.preferences',
      JSON.stringify({
        language: 'ta',
        size: 115,
        theme: 'dark',
        reduced: false,
        sidebarCollapsed: false,
      }),
    )
  })
  await page.goto(origin + '/admin/audit')
  await page.getByRole('heading', { name: 'தணிக்கை பதிவுகள்', level: 1 }).waitFor()
  await axe('audit list dark tamil 115')
  await checkWidths('audit list dark tamil 115')

  assert.deepEqual(errors, [], 'Unexpected page errors')
  const external = requests.filter(
    (url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'),
  )
  assert.deepEqual(external, [], 'Unexpected external requests')
  const apiCalls = requests.filter((url) => url.includes('/api/'))
  assert.deepEqual(apiCalls, [], 'Unexpected /api/ requests')

  console.log('test:audit PASSED')
} finally {
  await browser.close()
}
