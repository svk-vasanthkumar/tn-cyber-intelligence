import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5174
const apiOrigin = `http://127.0.0.1:${apiPort}`
const widths = [1920, 1440, 1366, 1024, 768, 390]

process.env.VITE_DATA_MODE = 'api'
process.env.VITE_API_BASE_URL = '/api/v1'
const apiVite = await createServer({
  logLevel: 'silent',
  server: { host: '127.0.0.1', port: apiPort, strictPort: true },
})
await apiVite.listen()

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

  let logoutCalled = false
  const futureIso = new Date(Date.now() + 60 * 60_000).toISOString()

  await page.route('**/api/v1/auth/login', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}')
    if (body.username === 'fixture_analyst' && body.password === 'FixtureStrongPass#2026') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: 'tok_browser_fixture_1234567890',
          token_type: 'bearer',
          expires_at: futureIso,
          role: 'analyst',
        }),
      })
      return
    }
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ detail: 'Invalid credentials' }),
    })
  })
  await page.route('**/api/v1/auth/logout', async (route) => {
    logoutCalled = true
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ revoked: true }),
    })
  })

  // Seed leftover mock session — API mode MUST ignore it!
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

  // 1. Protected route redirects to /login; demo selector hidden
  await page.goto(apiOrigin + '/dashboard')
  await page.getByRole('heading', { name: 'Officer sign-in', level: 1 }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Demonstration accounts' }).count(), 0)
  await page.getByText(/Connected to live officer authentication/i).waitFor()
  await axe('api auth login light')

  // 2. Invalid credentials show safe error
  await page.getByRole('textbox', { name: /username/i }).fill('bad_user')
  await page.getByLabel('Password', { exact: true }).fill('wrong')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByText(/Invalid username or password/i).waitFor()

  // 3. Valid login establishes real API workspace & memory-only token
  await page.getByRole('textbox', { name: /username/i }).fill('fixture_analyst')
  await page.getByLabel('Password', { exact: true }).fill('FixtureStrongPass#2026')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('heading', { name: 'Dashboard', level: 1 }).waitFor()
  await page.getByText('fixture_analyst').first().waitFor()
  await axe('api auth workspace light')

  // Zero mock DB initialization & zero bearer token stored in Web Storage
  const storageCheck = await page.evaluate(() => ({
    mockDb: localStorage.getItem('tnci.mock.database'),
    allLocal: JSON.stringify(localStorage),
    allSession: JSON.stringify(sessionStorage),
  }))
  assert.equal(storageCheck.mockDb, null)
  assert.ok(!storageCheck.allLocal.includes('tok_browser_fixture'))
  assert.ok(!storageCheck.allSession.includes('tok_browser_fixture'))

  // 4. Capability gating on unintegrated route & RBAC denial on admin/review routes
  await page.locator('a[href="/admin/officers"]').count().then((n) => assert.equal(n, 0))
  await page.locator('a[href="/reviews"]').count().then((n) => assert.equal(n, 0))
  await page.evaluate(() => {
    window.history.pushState({}, '', '/notifications')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.getByText(/not available in the current connected deployment/i).first().waitFor()
  await page.waitForTimeout(100)

  // 5. Logout revokes token & clears memory state
  await page.locator('.shell-officer .menu-trigger').click()
  await page.getByRole('menuitem', { name: 'Sign out', exact: true }).waitFor()
  await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
  await page.getByRole('heading', { name: 'Officer sign-in', level: 1 }).waitFor()
  assert.equal(logoutCalled, true)

  // 6. Full reload keeps user signed out (memory-only token policy)
  await page.getByRole('textbox', { name: /username/i }).fill('fixture_analyst')
  await page.getByLabel('Password', { exact: true }).fill('FixtureStrongPass#2026')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
  await page.locator('h1').waitFor()
  await page.reload()
  await page.getByRole('heading', { name: 'Officer sign-in', level: 1 }).waitFor()

  // 7. Dark Tamil 115% & 6 responsive widths
  await page.evaluate(() => {
    localStorage.setItem(
      'tnci.preferences',
      JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: false, sidebarCollapsed: false }),
    )
  })
  await page.reload()
  await page.locator('h1').waitFor()
  await axe('api auth login dark tamil 115')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    )
    assert.equal(overflow, false, `API auth login overflow at ${width}px`)
  }

  assert.deepEqual(errors, [], 'Unexpected page errors')
  await ctx.close()
  console.log('test:api-auth PASSED (fixture auth intercepts — real FastAPI tested separately)')
} finally {
  await apiVite.close()
  await browser.close()
}
