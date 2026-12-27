import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const widths = [1920, 1440, 1366, 1024, 768, 390]
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  })
  const page = await context.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requests.push(request.url()))
  page.setDefaultTimeout(15000)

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

  async function measureRoute(path) {
    const start = Date.now()
    await page.goto(origin + path)
    await page.locator('h1').waitFor()
    const elapsedMs = Date.now() - start
    return elapsedMs
  }

  // 1. Measure login & authenticate as admin_demo
  const timings = {}
  timings.login = await measureRoute('/login')
  await button(/admin_demo/).click()
  await button('Sign in').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))

  // 2. Walk every authenticated route using real seeded identifiers & record timings
  const routesToWalk = [
    '/dashboard',
    '/complaints',
    '/complaints/new',
    '/complaints/import',
    '/complaints/C-001',
    '/complaints/C-001/edit',
    '/intelligence/indicators',
    '/intelligence/indicators/HOST-0',
    '/intelligence/correlation',
    '/intelligence/correlation/CLU-0',
    '/intelligence/graph',
    '/investigations',
    '/investigations/new',
    '/investigations/agents',
    '/investigations/INV-0',
    '/investigations/INV-0/intelligence',
    '/investigations/INV-0/intelligence/website',
    '/investigations/INV-0/intelligence/domain',
    '/investigations/INV-0/intelligence/payment',
    '/investigations/INV-0/intelligence/context',
    '/investigations/risk',
    '/investigations/INV-0/risk',
    '/evidence',
    '/evidence/integrity',
    '/evidence/INV-0-E0',
    '/reviews',
    '/reviews/history',
    '/reviews/INV-0',
    '/reports',
    '/reports/generate',
    '/reports/INV-0-REP',
    '/admin/officers',
    '/admin/officers/new',
    '/admin/permissions',
    '/admin/officers/OFF-1',
    '/admin/officers/OFF-1/edit',
    '/admin/audit',
    '/admin/audit/AUD-0',
    '/admin/system',
    '/settings',
    '/notifications',
    '/help',
    '/design-system',
  ]

  for (const path of routesToWalk) {
    const ms = await measureRoute(path)
    timings[path] = ms
    const h1Text = await page.locator('h1').innerText()
    assert.ok(h1Text.trim().length > 0, `Empty h1 on ${path}`)
    assert.ok(!/404|Page not found/i.test(h1Text), `Unexpected 404 on ${path}: ${h1Text}`)
  }
  console.log(`Walked all ${routesToWalk.length} authenticated routes with valid h1 headings`)

  // Unknown dynamic IDs & wildcard 404
  await page.goto(origin + '/does-not-exist')
  await heading('Page not found').waitFor()
  await page.goto(origin + '/admin/officers/NO-SUCH-ID')
  await page.getByText(/not found/i).first().waitFor()
  await page.goto(origin + '/admin/audit/NO-SUCH-ID')
  await page.getByText(/not found/i).first().waitFor()

  // 3. Representative responsive & theme matrix (EN light/dark + TA light/dark 115%)
  const keyPages = ['/dashboard', '/complaints', '/investigations/INV-0', '/admin/officers', '/admin/audit', '/admin/system', '/help']
  for (const mode of [
    { language: 'en', theme: 'light', size: 100 },
    { language: 'ta', theme: 'dark', size: 115 },
  ]) {
    await page.evaluate((prefs) => {
      localStorage.setItem(
        'tnci.preferences',
        JSON.stringify({ ...prefs, reduced: false, sidebarCollapsed: false }),
      )
    }, mode)
    for (const p of keyPages) {
      await page.goto(origin + p)
      await page.locator('h1').waitFor()
      const lang = await page.evaluate(() => document.documentElement.lang)
      assert.equal(lang, mode.language)
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 1,
        )
        assert.equal(
          overflow,
          false,
          `Overflow on ${p} (${mode.language}/${mode.theme}/${mode.size}%) at ${width}px`,
        )
      }
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    await axe(`quality ${mode.language} ${mode.theme} ${mode.size}%`)
  }

  // Record DB serialized size and key render timings
  const dbBytes = await page.evaluate(
    () => (localStorage.getItem('tnci.mock.database') ?? '').length * 2,
  )
  console.log(
    'PERF_SUMMARY=' +
      JSON.stringify({
        routesWalked: routesToWalk.length,
        dbBytes,
        sampleTimingsMs: {
          login: timings.login,
          dashboard: timings['/dashboard'],
          complaints: timings['/complaints'],
          investigationDetail: timings['/investigations/INV-0'],
          agentMonitor: timings['/investigations/agents'],
          graph: timings['/intelligence/graph'],
          evidence: timings['/evidence'],
          reportPreview: timings['/reports/INV-0-REP'],
          audit: timings['/admin/audit'],
          system: timings['/admin/system'],
        },
      }),
  )

  assert.deepEqual(errors, [], 'Unexpected page errors')
  const external = requests.filter(
    (url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'),
  )
  assert.deepEqual(external, [], 'Unexpected external requests')
  const apiCalls = requests.filter((url) => url.includes('/api/'))
  assert.deepEqual(apiCalls, [], 'Unexpected /api/ requests')

  console.log('test:quality PASSED')
} finally {
  await browser.close()
}
