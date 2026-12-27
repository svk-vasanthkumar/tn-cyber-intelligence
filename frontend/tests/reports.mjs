import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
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

  await page.goto(origin + '/login')
  await heading('Officer sign-in').waitFor()
  await page.evaluate(() => localStorage.setItem('tnci.mock.executionSpeed', 'fast'))
  await button(/investigator_demo/).click()
  await button('Sign in').click()
  await heading('Dashboard').waitFor()

  // 1. Report Repository UI
  await page.goto(origin + '/reports')
  await heading('Investigation Reports').waitFor()
  await page.getByText(/Immutable preliminary and officer-reviewed report snapshots/).waitFor()
  await axe('Report repository light')

  // 2. Execute INV-11 -> automatically creates a preliminary report snapshot!
  await page.goto(origin + '/investigations/INV-11')
  await heading('INV-11').waitFor()
  await button('Start investigation').click()
  await button('Confirm & start').click()
  await page.waitForFunction(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    return db.investigations.find((i) => i.id === 'INV-11')?.status === 'completed'
  })

  const autoReport = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const rep = db.reports.find((r) => r.investigationId === 'INV-11')
    return {
      id: rep?.id,
      classification: rep?.classification,
      hasSnapshot: Boolean(rep?.snapshot),
      reviewNull: rep?.reviewId === null,
    }
  })
  assert.ok(autoReport.id, 'Expected automated preliminary report from report agent')
  assert.equal(autoReport.classification, 'preliminary')
  assert.equal(autoReport.hasSnapshot, true)
  assert.equal(autoReport.reviewNull, true)

  // 3. Report Preview + genuine PDF 1.4 structural validation!
  await page.goto(origin + `/reports/${encodeURIComponent(autoReport.id)}`)
  await heading('Report Preview').waitFor()
  await page.getByText('TN Cyber Intelligence — Investigation Report').waitFor()
  await page.getByText('Evidence Hash Manifest').waitFor()
  await axe('Report preview light')

  const pdfCheck = await page.evaluate(async (repId) => {
    const { services } = await import('/src/services/index.ts')
    const { generateReportPdfBytes } = await import(
      '/src/services/mock/reports/pdfExport.ts'
    )
    const rep = await services.reports.get(repId)
    const bytes = generateReportPdfBytes(rep.snapshot)
    const text = new TextDecoder().decode(bytes)
    return {
      length: bytes.byteLength,
      startsPdf: text.startsWith('%PDF-1.4'),
      hasA4: text.includes('/MediaBox [0 0 595 842]'),
      hasXref: text.includes('xref'),
      endsEof: text.trimEnd().endsWith('%%EOF'),
      hasInvId: text.includes('INV-11'),
    }
  }, autoReport.id)
  assert.ok(pdfCheck.length > 500)
  assert.equal(pdfCheck.startsPdf, true)
  assert.equal(pdfCheck.hasA4, true)
  assert.equal(pdfCheck.hasXref, true)
  assert.equal(pdfCheck.endsEof, true)
  assert.equal(pdfCheck.hasInvId, true)

  // 4. Cannot generate officer-reviewed report without approval (409)
  const unapprovedGuard = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    try {
      await services.reports.generate(
        'INV-11',
        { reportType: 'officer-reviewed', language: 'en' },
        { officerId: 'OFF-1' },
      )
      return 200
    } catch (err) {
      return err.status
    }
  })
  assert.equal(unapprovedGuard, 409)

  // 5. Generate Report UI creates version 2 without overwriting v1!
  await page.goto(origin + '/reports/generate?investigationId=INV-11')
  await heading('Generate Investigation Report').waitFor()
  await axe('Report generate light')
  await button('Create report snapshot').click()
  await page.waitForURL(/\/reports\/INV-11-REP-V2-/)
  await heading('Report Preview').waitFor()

  const versionCount = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    return db.reports.filter((r) => r.investigationId === 'INV-11').length
  })
  assert.equal(versionCount, 2)

  // 6. Dark theme & Tamil enlarged (115%) + 6 responsive widths
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark'
  })
  await axe('Report preview dark')

  await page.evaluate(() => {
    localStorage.setItem(
      'tnci.preferences',
      JSON.stringify({
        theme: 'light',
        language: 'ta',
        size: 115,
        reduced: true,
        sidebarCollapsed: false,
      }),
    )
  })
  await page.goto(origin + '/reports')
  await heading('புலனாய்வு அறிக்கைகள்').waitFor()
  await axe('Report repository Tamil enlarged')

  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    assert.ok(overflow <= 2, `Horizontal overflow ${overflow}px at width ${width}`)
  }

  assert.deepEqual(errors, [], 'Page errors detected')
  assert.deepEqual(
    requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:')),
    [],
    'External requests detected',
  )
  assert.deepEqual(
    requests.filter((u) => u.includes('/api/')),
    [],
    'Backend API requests detected',
  )

  console.log('PASS: all Phase 4.14 report repository, versioning, PDF 1.4, JSON and a11y checks passed!')
} finally {
  await browser.close()
}
