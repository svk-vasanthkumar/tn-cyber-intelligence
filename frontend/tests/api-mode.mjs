import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5174
const apiOrigin = `http://127.0.0.1:${apiPort}`
const mockOrigin = 'http://127.0.0.1:5173'
const widths = [1920, 1440, 1366, 1024, 768, 390]

const browser = await chromium.launch({ channel: 'chrome' })
let apiVite = null
try {
  // 1. Mock mode /connection check (existing Vite server on 5173)
  const mockCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const mockPage = await mockCtx.newPage()
  const mockApiCalls = []
  mockPage.on('request', (req) => {
    if (req.url().includes('/api/')) mockApiCalls.push(req.url())
  })
  await mockPage.goto(mockOrigin + '/connection')
  await mockPage.getByRole('heading', { name: 'Backend Connection Status', level: 1 }).waitFor()
  await mockPage.getByText('Mock mode (simulated)').waitFor()
  assert.deepEqual(mockApiCalls, [], 'Mock mode must make zero /api/ requests')
  await mockCtx.close()
  console.log('Mock mode /connection isolation verified')

  // 2. Start isolated programmatic Vite server explicitly in VITE_DATA_MODE=api on port 5174
  process.env.VITE_DATA_MODE = 'api'
  process.env.VITE_API_BASE_URL = '/api/v1'
  apiVite = await createServer({
    logLevel: 'silent',
    server: {
      host: '127.0.0.1',
      port: apiPort,
      strictPort: true,
    },
  })
  await apiVite.listen()

  const apiCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await apiCtx.newPage()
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

  // Seed a leftover mock session in sessionStorage — API mode MUST ignore it!
  await page.route('**/api/v1/health', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'healthy',
        project: 'TN Cyber Intelligence',
        version: '1.0.0',
        database: 'connected',
      }),
    })
  })
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'tnci.mock.session',
      JSON.stringify({
        id: '11111111-1111-4111-8111-111111111111',
        officerId: 'OFF-0',
        createdAt: Date.now(),
        lastActivityAt: Date.now(),
      }),
    )
  })

  await page.goto(apiOrigin + '/connection')
  await page.getByRole('heading', { name: 'Backend Connection Status', level: 1 }).waitFor()
  await page.getByText('Reachable').waitFor()
  await page.getByText('connected').waitFor()
  const hasMockDb = await page.evaluate(() => localStorage.getItem('tnci.mock.database') !== null)
  assert.equal(hasMockDb, false, 'API mode must NEVER initialize tnci.mock.database')
  await axe('api mode reachable light')

  // Unreachable state & retry
  await page.unroute('**/api/v1/health')
  await page.route('**/api/v1/health', (route) => route.abort('connectionrefused'))
  await page.getByRole('button', { name: 'Retry health check' }).click()
  await page.getByText('Unreachable', { exact: true }).waitFor()
  await page.getByText(/unreachable/i).first().waitFor()

  // Invalid health response schema
  await page.unroute('**/api/v1/health')
  await page.route('**/api/v1/health', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    })
  })
  await page.getByRole('button', { name: 'Retry health check' }).click()
  await page.getByText(/invalid health response/i).waitFor()

  // Enlarged Tamil + dark mode + 6 responsive widths
  await page.evaluate(() => {
    localStorage.setItem(
      'tnci.preferences',
      JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: false, sidebarCollapsed: false }),
    )
  })
  await page.reload()
  await page.getByRole('heading', { name: 'பின்தள இணைப்பு நிலை', level: 1 }).waitFor()
  await axe('api mode dark tamil 115')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    )
    assert.equal(overflow, false, `API mode overflow at ${width}px`)
  }

  assert.deepEqual(errors, [], 'Unexpected page errors')
  await apiCtx.close()
  console.log('test:api-mode PASSED (fixture health intercepts — real FastAPI tested separately)')
} finally {
  if (apiVite) await apiVite.close()
  await browser.close()
}
