import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5182
const apiOrigin = `http://127.0.0.1:${apiPort}`
const widths = [1920, 1440, 1366, 1024, 768, 390]

const sampleBytes = Buffer.from('{"artifact":"synthetic"}\n', 'utf8')
const sampleSha = createHash('sha256').update(sampleBytes).digest('hex')
const eid = 'c'.repeat(32)

process.env.VITE_DATA_MODE = 'api'
process.env.VITE_API_BASE_URL = '/api/v1'
const vite = await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: apiPort, strictPort: true } })
await vite.listen()

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  async function axe(label) {
    if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    const violations = await page.evaluate(async () => (await window.axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })))
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }

  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const json = (s, b) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
    if (path === '/api/v1/auth/login') return json(200, { access_token: 'fixture-ev-token-1234', token_type: 'bearer', expires_at: new Date(Date.now() + 3600_000).toISOString(), role: 'analyst' })
    if (path === '/api/v1/dashboard/investigations') return json(200, { total: 1, items: [{ id: 'uid-ev1', complaint_id: 1, status: 'completed', review_status: 'pending', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:01:00Z' }] })
    if (path === '/api/v1/investigations/uid-ev1/evidence') return json(200, [{ id: eid, case_id: 'uid-ev1', kind: 'results', source: 'investigation/uid-ev1/results', size: sampleBytes.length, digest: sampleSha, created_at: '2026-12-28T08:00:00Z' }])
    if (path === `/api/v1/evidence/${eid}/verify`) return json(200, { intact: true })
    if (path === `/api/v1/evidence/${eid}/download`) return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: sampleBytes })
    return json(404, { detail: 'Unhandled: ' + path })
  })

  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'))
  await page.locator('a[href="/evidence"]').first().click()
  await page.getByText(eid.slice(0, 12)).first().waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('tnci.mock.database')), null)
  await axe('api evidence list light')

  await page.locator(`a[href^="/evidence/${eid}"]`).first().click()
  await page.getByText(sampleSha).waitFor()
  await page.getByRole('button', { name: 'Verify on backend' }).click()
  await page.getByText(/Backend verification passed/i).waitFor()
  await page.getByRole('button', { name: 'Download raw bytes' }).click()
  await page.getByText(/Independent browser Web Crypto SHA-256 \(MATCH\)/i).waitFor()
  await axe('api evidence detail light')

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), false, `Overflow at ${width}px`)
  }
  assert.deepEqual(errors, [])
  await ctx.close()
  console.log('test:api-evidence PASSED (fixture HTTP intercepts — real FastAPI tested separately)')
} finally {
  await browser.close()
  await vite.close()
}
