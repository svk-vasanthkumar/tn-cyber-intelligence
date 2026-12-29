import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5183
const apiOrigin = `http://127.0.0.1:${apiPort}`
const widths = [1920, 1440, 1366, 1024, 768, 390]

const sampleBytes = Buffer.from('{"artifact":"synthetic-review"}\n', 'utf8')
const sampleSha = createHash('sha256').update(sampleBytes).digest('hex')
const eid = 'e'.repeat(32)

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
    if (!(await page.evaluate(() => Boolean(window.axe)))) {
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    }
    const violations = await page.evaluate(async () =>
      (await window.axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    )
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }

  let reviewStatus = 'pending'
  let postedBody = null
  let activeRole = 'reviewer'

  await page.route('**/api/v1/**', async (route) => {
    const reqUrl = new URL(route.request().url())
    const path = reqUrl.pathname
    const json = (s, b) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
    if (path === '/api/v1/auth/login') {
      const body = JSON.parse(route.request().postData() || '{}')
      activeRole = body.username.includes('analyst') ? 'analyst' : 'reviewer'
      return json(200, { access_token: 'fixture-rev-token-123456', token_type: 'bearer', expires_at: new Date(Date.now() + 3600_000).toISOString(), role: activeRole })
    }
    if (path === '/api/v1/auth/logout') return json(200, { revoked: true })
    if (path === '/api/v1/dashboard/investigations') {
      const isQueue = reqUrl.searchParams.get('review_queue') === 'true'
      const item = { id: 'uid-rev1', complaint_id: 1, status: 'completed', review_status: reviewStatus, created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:05:00Z' }
      const items = isQueue && reviewStatus !== 'pending' ? [] : [item]
      return json(200, { total: items.length, items })
    }
    if (path === '/api/v1/investigations/uid-rev1') {
      return json(200, { id: 'uid-rev1', complaint_id: 1, status: 'completed', review_status: reviewStatus, created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:05:00Z' })
    }
    if (path === '/api/v1/investigations/uid-rev1/results') {
      return json(200, {
        id: 'uid-rev1',
        status: 'completed',
        result: {
          context: { mode: 'fallback', summary: 'Synthetic contextual narrative for review.' },
          risk: { score: 62, level: 'High', contributions: [], missing: [] },
          evidence: [eid],
          failed_agents: [],
        },
      })
    }
    if (path === '/api/v1/investigations/uid-rev1/evidence') {
      return json(200, [{ id: eid, case_id: 'uid-rev1', kind: 'results', source: 'investigation/uid-rev1/results', size: sampleBytes.length, digest: sampleSha, created_at: '2026-12-28T08:00:00Z' }])
    }
    if (path === `/api/v1/evidence/${eid}/verify`) {
      return json(200, { intact: true })
    }
    if (path === '/api/v1/investigations/uid-rev1/review' && route.request().method() === 'POST') {
      postedBody = JSON.parse(route.request().postData() || '{}')
      reviewStatus = postedBody.decision
      return json(200, { actor: 'reviewer.api', case_id: 'uid-rev1', decision: postedBody.decision, comment: postedBody.comment, findings: postedBody.findings ?? null, created_at: '2026-12-28T08:10:00Z' })
    }
    return json(404, { detail: 'Unhandled: ' + path })
  })

  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('reviewer.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'))

  // Queue
  await page.locator('a[href="/reviews"]').first().click()
  await page.getByRole('heading', { name: 'Officer Review Queue', level: 1 }).waitFor()
  await page.getByText('uid-rev1').first().waitFor()
  await page.getByText(/Independent officer review is enforced server-side/i).waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('tnci.mock.database')), null)
  await axe('api reviews queue light')

  // History
  await page.locator('a[href="/reviews/history"]').first().click()
  await page.getByRole('heading', { name: 'Review Status List', level: 1 }).waitFor()
  await page.getByText(/displays each investigation's current review status/i).waitFor()
  await axe('api reviews history light')

  // Detail & decision submission
  await page.locator('a[href="/reviews/uid-rev1"]').first().click()
  await page.getByRole('heading', { name: 'Officer Review Decision', level: 1 }).waitFor()
  await page.getByRole('button', { name: 'Verify all sequentially' }).click()
  await page.getByText(/1 intact, 0 mismatch, 0 errors/i).waitFor()

  // Local checklist required for approved
  await page.locator('#api-review-comment').fill('Evidence verified against stored digests.')
  await page.getByRole('button', { name: 'Continue to confirmation' }).click()
  await page.getByText(/Complete the local confirmation checklist/i).waitFor()

  const checkboxes = page.locator('main fieldset input[type="checkbox"]')
  for (let i = 0; i < 3; i++) await checkboxes.nth(i).check()
  await page.locator('#api-review-findings').fill('Verified synthetic indicators.')
  await axe('api reviews detail light')

  await page.getByRole('button', { name: 'Continue to confirmation' }).click()
  await page.getByRole('button', { name: 'Submit decision' }).click()
  await page.getByText(/Decision recorded: approved by reviewer\.api/i).waitFor()
  assert.equal(postedBody.decision, 'approved')
  assert.equal('checklist' in postedBody, false)

  // Tamil dark 115% + 6 widths
  await page.evaluate(() => {
    localStorage.setItem('tnci.preferences', JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: false, sidebarCollapsed: false }))
  })
  await page.reload()
  await page.locator('input[autocomplete="username"]').waitFor()
  await page.locator('input[autocomplete="username"]').fill('reviewer.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'))
  await page.locator('a[href="/reviews"]').first().click()
  await page.locator('h1').waitFor()
  await axe('api reviews queue dark tamil 115')

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), false, `Overflow at ${width}px`)
  }
  assert.deepEqual(errors, [])
  await ctx.close()
  console.log('test:api-reviews PASSED (fixture HTTP intercepts — real FastAPI tested separately)')
} finally {
  await browser.close()
  await vite.close()
}
