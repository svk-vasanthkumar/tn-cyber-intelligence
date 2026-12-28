import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5179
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
    const url = new URL(route.request().url())
    const path = url.pathname
    const json = (status, body) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

    if (path === '/api/v1/auth/login') {
      return json(200, {
        access_token: 'tok-agent-fixture',
        token_type: 'bearer',
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        role: 'analyst',
      })
    }
    if (path === '/api/v1/dashboard/investigations') {
      return json(200, {
        total: 1,
        items: [
          {
            id: 'uid-mon-1',
            complaint_id: 3,
            status: 'partial',
            review_status: 'pending',
            created_at: '2026-12-28T08:00:00Z',
            updated_at: '2026-12-28T08:01:00Z',
          },
        ],
      })
    }
    if (path === '/api/v1/investigations/uid-mon-1') {
      return json(200, {
        id: 'uid-mon-1',
        complaint_id: 3,
        status: 'partial',
        review_status: 'pending',
        created_at: '2026-12-28T08:00:00Z',
        updated_at: '2026-12-28T08:01:00Z',
      })
    }
    if (path === '/api/v1/investigations/uid-mon-1/agents') {
      return json(200, [
        { name: 'complaint', status: 'completed', started_at: '2026-12-28T08:00:00Z', attempts: 1, elapsed_ms: 15 },
        { name: 'indicators', status: 'completed', started_at: '2026-12-28T08:00:01Z', attempts: 1, elapsed_ms: 30 },
        { name: 'context', status: 'timeout', started_at: '2026-12-28T08:00:02Z', attempts: 2, elapsed_ms: 4500 },
      ])
    }
    return json(404, { detail: 'Unhandled route: ' + path })
  })

  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.getByRole('heading', { name: 'Authenticated API Workspace', level: 1 }).waitFor()

  await page.locator('a[href="/investigations/agents"]').first().click()
  await page.getByText(/3 of 10 agent steps recorded as terminal/i).waitFor()
  await page.getByText('Not reported').first().waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('tnci.mock.database')), null)
  await axe('api agent monitor light')

  // Dark Tamil 115% + 6 widths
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
  await page.locator('a[href="/investigations/agents"]').first().click()
  await page.getByText(/10 இல் 3 முகவர் படிகள்/).waitFor()
  await axe('api agent monitor dark tamil 115')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    )
    assert.equal(overflow, false, `API agent monitor overflow at ${width}px`)
  }

  assert.deepEqual(errors, [], 'Unexpected page errors')
  await ctx.close()
  console.log('test:api-agents PASSED (fixture HTTP intercepts — real FastAPI tested separately)')
} finally {
  await browser.close()
  await vite.close()
}
