import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5177
const apiOrigin = `http://127.0.0.1:${apiPort}`
const widths = [1920, 1440, 1366, 1024, 768, 390]

process.env.VITE_DATA_MODE = 'api'
process.env.VITE_API_BASE_URL = '/api/v1'
const vite = await createServer({
  logLevel: 'silent',
  server: { host: '127.0.0.1', port: apiPort, strictPort: true },
})
await vite.listen()

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  async function axe(label) {
    if (!(await page.evaluate(() => Boolean(window.axe)))) {
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    }
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        })
      ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    )
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const json = (status, body) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
      })

    if (path === '/api/v1/auth/login') {
      return json(200, {
        access_token: 'fixture-intel-token',
        token_type: 'bearer',
        expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        role: 'analyst',
      })
    }
    if (path === '/api/v1/indicators/') {
      return json(200, {
        total: 3,
        items: [
          {
            id: 2,
            complaint_id: 2,
            indicator_type: 'domain',
            value: 'phish-demo.example',
            normalized_value: 'phish-demo.example',
            extraction_method: 'regex',
            created_at: '2026-12-28T08:02:00Z',
          },
          {
            id: 1,
            complaint_id: 1,
            indicator_type: 'domain',
            value: 'phish-demo.example',
            normalized_value: 'phish-demo.example',
            extraction_method: 'regex',
            created_at: '2026-12-27T08:02:00Z',
          },
        ],
      })
    }
    if (path === '/api/v1/correlation/shared-indicators') {
      return json(200, {
        total_correlations: 1,
        items: [
          {
            indicator_type: 'domain',
            normalized_value: 'phish-demo.example',
            complaint_count: 2,
            complaints: [
              { complaint_id: 1, complaint_ref: 'TN-API-001' },
              { complaint_id: 2, complaint_ref: 'TN-API-002' },
            ],
            correlation_method: 'exact_normalized_match',
            review_status: 'unreviewed',
          },
        ],
      })
    }
    if (path === '/api/v1/correlation/clusters') {
      return json(200, {
        total_clusters: 1,
        items: [
          {
            cluster_id: 'CLUSTER-000001',
            complaint_count: 2,
            complaint_ids: [1, 2],
            shared_indicator_count: 1,
            shared_indicators: [
              {
                indicator_type: 'domain',
                normalized_value: 'phish-demo.example',
                complaint_count: 2,
                complaints: [
                  { complaint_id: 1, complaint_ref: 'TN-API-001' },
                  { complaint_id: 2, complaint_ref: 'TN-API-002' },
                ],
                correlation_method: 'exact_normalized_match',
                review_status: 'unreviewed',
              },
            ],
            review_status: 'unreviewed',
          },
        ],
      })
    }
    if (path === '/api/v1/correlation/graph') {
      return json(200, {
        total_nodes: 3,
        total_edges: 2,
        nodes: [
          { id: 'complaint-1', label: 'TN-API-001', type: 'complaint' },
          { id: 'complaint-2', label: 'TN-API-002', type: 'complaint' },
          { id: 'indicator-abc', label: 'phish-demo.example', type: 'domain' },
        ],
        edges: [
          { source: 'complaint-1', target: 'indicator-abc', relationship: 'contains_indicator' },
          { source: 'complaint-2', target: 'indicator-abc', relationship: 'contains_indicator' },
        ],
      })
    }
    return json(404, { detail: 'Unhandled fixture route: ' + path })
  })

  // Login as analyst
  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.getByRole('heading', { name: 'Authenticated API Workspace', level: 1 }).waitFor()

  // Indicators list & grouped toggle (partial page warning because total=3 > items=2)
  await page.locator('a[href="/intelligence/indicators"]').first().click()
  await page.getByText('phish-demo[.]example').first().waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('tnci.mock.database')), null)
  await axe('api indicators list light')
  await page.getByRole('button', { name: 'Grouped (loaded page)' }).click()
  await page.getByText(/partial paginated response/i).waitFor()

  // Indicator detail via link
  await page.getByRole('link', { name: 'phish-demo[.]example' }).first().click()
  await page.getByRole('heading', { name: 'Indicator Details', level: 1 }).waitFor()
  await page.getByText('TN-API-001 (#1)').waitFor()

  // Correlation page (shared + clusters + cluster detail)
  await page.locator('a[href="/intelligence/correlation"]').first().click()
  await page.getByText('phish-demo[.]example').first().waitFor()
  await page.getByRole('button', { name: 'Clusters (1)' }).click()
  await page.getByRole('link', { name: 'CLUSTER-000001' }).click()
  await page.getByRole('heading', { name: 'CLUSTER-000001', level: 1 }).waitFor()

  // Relationship graph + accessible table
  await page.getByRole('link', { name: 'Relationship Graph' }).first().click()
  await page.getByRole('heading', { name: 'Accessible relationship table' }).waitFor()
  await page.getByText('contains_indicator').first().waitFor()
  await axe('api relationship graph light')

  // Dark Tamil 115% + 6 responsive widths
  await page.evaluate(() => {
    localStorage.setItem(
      'tnci.preferences',
      JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: false, sidebarCollapsed: false }),
    )
  })
  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.getByRole('heading', { name: 'அங்கீகரிக்கப்பட்ட API பணியிடம்', level: 1 }).waitFor()
  await page.locator('a[href="/intelligence/correlation"]').first().click()
  await page.getByText('phish-demo[.]example').first().waitFor()
  await axe('api correlation dark tamil 115')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    )
    assert.equal(overflow, false, `API intelligence overflow at ${width}px`)
  }

  assert.deepEqual(errors, [], 'Unexpected page errors')
  await ctx.close()
  console.log('test:api-intelligence PASSED (fixture HTTP intercepts — real FastAPI tested separately)')
} finally {
  await browser.close()
  await vite.close()
}
