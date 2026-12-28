import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5184
const apiOrigin = `http://127.0.0.1:${apiPort}`
const widths = [1920, 1440, 1366, 1024, 768, 390]

const sampleDigest = createHash('sha256').update('ev-bytes').digest('hex')
const eid = 'f'.repeat(32)
const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'ascii')

process.env.VITE_DATA_MODE = 'api'
process.env.VITE_API_BASE_URL = '/api/v1'
const vite = await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: apiPort, strictPort: true } })
await vite.listen()

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  async function axe(label) {
    if (!(await page.evaluate(() => Boolean(window.axe)))) {
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    }
    const violations = await page.evaluate(async () =>
      (await window.axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    )
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }

  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const json = (s, b) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
    if (path === '/api/v1/auth/login') {
      return json(200, { access_token: 'fixture-rep-token-123456', token_type: 'bearer', expires_at: new Date(Date.now() + 3600_000).toISOString(), role: 'analyst' })
    }
    if (path === '/api/v1/dashboard/investigations') {
      return json(200, {
        total: 2,
        items: [
          { id: 'uid-rep-rev', complaint_id: 1, status: 'completed', review_status: 'approved', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:10:00Z' },
          { id: 'uid-rep-pre', complaint_id: 2, status: 'partial', review_status: 'pending', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:05:00Z' },
        ],
      })
    }
    if (path === '/api/v1/investigations/uid-rep-rev/report') {
      return json(200, {
        id: 'uid-rep-rev',
        classification: 'officer-reviewed',
        generated_utc: '2026-12-28T08:12:00Z',
        status: 'completed',
        summary: '1 indicators extracted. 0 shared indicator groups. Review priority: High.',
        observed_submission: { complaint_ref: 'TN-SYN-REP' },
        extracted_indicators: [{ indicator_type: 'url', value: 'http://phish.example/login' }],
        linked_groups: [],
        offline_analysis: {},
        automated_suggestions: { mode: 'fallback' },
        priority: { level: 'High', score: 60 },
        unknown: [],
        evidence: [{ id: eid, case_id: 'uid-rep-rev', kind: 'results', source: 'investigation/uid-rep-rev/results', size: 8, digest: sampleDigest, created_at: '2026-12-28T08:00:00Z' }],
        executions: [{ name: 'report', status: 'completed', started_at: '2026-12-28T08:00:00Z', attempts: 1, elapsed_ms: 8 }],
        officer_review: { reviewer: 'reviewer.api', decision: 'approved', comment: 'Verified digests.', verified_findings: 'Confirmed phishing URL.', timestamp: '2026-12-28T08:10:00Z' },
      })
    }
    if (path === '/api/v1/investigations/uid-rep-rev/report.pdf') {
      return route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes })
    }
    return json(404, { detail: 'Unhandled: ' + path })
  })

  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'))

  // List
  await page.locator('a[href="/reports"]').first().click()
  await page.getByText('Officer-reviewed').first().waitFor()
  await page.getByText('Preliminary').first().waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('tnci.mock.database')), null)
  await axe('api reports list light')

  // Generate selector
  await page.locator('a[href="/reports/generate"]').first().click()
  await page.getByRole('heading', { name: 'Retrieve Investigation Report', level: 1 }).waitFor()
  await axe('api reports generate light')
  await page.getByRole('button', { name: 'Open live report' }).click()

  // Detail
  await page.getByRole('heading', { name: 'Investigation Report', level: 1 }).waitFor()
  await page.getByText('hxxp://phish[.]example/login').waitFor()
  assert.equal(await page.locator('a[href*="phish.example"]').count(), 0)
  await page.getByText(sampleDigest).waitFor()
  await page.getByText('Confirmed phishing URL.').waitFor()
  await axe('api reports detail light')

  // JSON and PDF download buttons
  await page.getByRole('button', { name: 'Download JSON' }).click()
  await page.getByText(/JSON report download started/i).waitFor()
  await page.getByRole('button', { name: 'Download PDF' }).click()
  await page.getByText(/PDF report passed %PDF- signature check/i).waitFor()

  // Tamil dark 115% + 6 widths
  await page.evaluate(() => {
    localStorage.setItem('tnci.preferences', JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: false, sidebarCollapsed: false }))
  })
  await page.reload()
  await page.locator('input[autocomplete="username"]').waitFor()
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'))
  await page.locator('a[href="/reports"]').first().click()
  await page.locator('h1').waitFor()
  await axe('api reports list dark tamil 115')

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), false, `Overflow at ${width}px`)
  }
  assert.deepEqual(errors, [])
  await ctx.close()
  console.log('test:api-reports PASSED (fixture HTTP intercepts — real FastAPI tested separately)')
} finally {
  await browser.close()
  await vite.close()
}
