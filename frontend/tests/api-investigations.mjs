import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5178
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

  let invStatus = 'running'
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const method = req.method()
    const json = (status, body) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

    if (path === '/api/v1/auth/login') {
      const body = JSON.parse(req.postData() || '{}')
      const role = body.username === 'analyst.api' ? 'analyst' : 'investigator'
      return json(200, {
        access_token: 'fixture-valid-token-' + role,
        token_type: 'bearer',
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        role,
      })
    }
    if (path === '/api/v1/complaints/') {
      return json(200, {
        total: 1,
        items: [
          {
            id: 7,
            complaint_ref: 'TN-INV-007',
            description: 'Phishing SMS https://demo.example requesting OTP.',
            source: 'manual',
            category: 'kyc',
            status: 'extracted',
            created_at: '2026-12-28T08:00:00Z',
          },
        ],
      })
    }
    if (path === '/api/v1/dashboard/investigations') {
      return json(200, {
        total: 2,
        items: [
          {
            id: 'uid-case-done',
            complaint_id: 7,
            status: 'completed',
            review_status: 'pending',
            created_at: '2026-12-28T08:00:00Z',
            updated_at: '2026-12-28T08:01:00Z',
          },
          {
            id: 'uid-case-run',
            complaint_id: 7,
            status: invStatus,
            review_status: 'pending',
            created_at: '2026-12-28T08:02:00Z',
            updated_at: '2026-12-28T08:02:05Z',
          },
        ],
      })
    }
    if (path === '/api/v1/investigations' && method === 'POST') {
      return json(202, {
        id: 'uid-case-run',
        complaint_id: 7,
        status: invStatus,
        review_status: 'pending',
        created_at: '2026-12-28T08:02:00Z',
        updated_at: '2026-12-28T08:02:05Z',
      })
    }
    if (path === '/api/v1/investigations/uid-case-run' && method === 'GET') {
      return json(200, {
        id: 'uid-case-run',
        complaint_id: 7,
        status: invStatus,
        review_status: 'pending',
        created_at: '2026-12-28T08:02:00Z',
        updated_at: '2026-12-28T08:02:05Z',
      })
    }
    if (path === '/api/v1/investigations/uid-case-run/cancel' && method === 'POST') {
      invStatus = 'cancelled'
      return json(200, {
        id: 'uid-case-run',
        complaint_id: 7,
        status: 'cancelled',
        review_status: 'pending',
        created_at: '2026-12-28T08:02:00Z',
        updated_at: '2026-12-28T08:02:10Z',
      })
    }
    if (path === '/api/v1/investigations/uid-case-done' && method === 'GET') {
      return json(200, {
        id: 'uid-case-done',
        complaint_id: 7,
        status: 'completed',
        review_status: 'pending',
        created_at: '2026-12-28T08:00:00Z',
        updated_at: '2026-12-28T08:01:00Z',
      })
    }
    if (path.endsWith('/agents')) {
      return json(200, [
        { name: 'complaint', status: 'completed', started_at: '2026-12-28T08:00:00Z', attempts: 1, elapsed_ms: 11 },
        { name: 'indicators', status: 'completed', started_at: '2026-12-28T08:00:01Z', attempts: 1, elapsed_ms: 20 },
        { name: 'context', status: 'completed', started_at: '2026-12-28T08:00:02Z', attempts: 1, elapsed_ms: 1400 },
      ])
    }
    if (path === '/api/v1/investigations/uid-case-done/results') {
      return json(200, {
        complaint: { complaint_ref: 'TN-INV-007' },
        indicators: [{ id: 1 }],
        correlation: [],
        context: {
          mode: 'fallback',
          model: 'tn-cyber-ai',
          language_hint: 'English/other',
          inference_ms: null,
          fallback_reason: 'disabled',
          input_truncated: false,
          json_valid: null,
          suggestion: { summary: 'Fallback analysis output.', category: 'phishing', indicators: [], flags: [] },
        },
        risk: { score: 25, level: 'medium' },
        evidence: [{ id: 'ev1' }],
        report: { ok: true },
        failed_agents: [],
      })
    }
    return json(404, { detail: 'Unhandled route: ' + path })
  })

  // Login as investigator
  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('inv.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.getByRole('heading', { name: 'Authenticated API Workspace', level: 1 }).waitFor()

  // Repository
  await page.locator('a[href="/investigations"]').first().click()
  await page.getByRole('heading', { name: 'Backend investigations' }).waitFor()
  await page.getByText('uid-case-don').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('tnci.mock.database')), null)
  await axe('api investigations list light')

  // Create & cooperative cancel
  await page.getByRole('link', { name: 'New Investigation' }).first().click()
  await page.locator('#api-inv-complaint').selectOption('7')
  await page.getByRole('button', { name: 'Start investigation' }).click()
  await page.getByText('uid-case-run').first().waitFor()
  await page.getByRole('button', { name: 'Cancel investigation' }).click()
  await page.getByRole('button', { name: 'Confirm cancellation' }).click()
  await page.getByText('Cancelled').first().waitFor()

  // Completed case detail showing honest fallback AI mode
  await page.locator('a[href="/investigations"]').first().click()
  await page.locator('a[href="/investigations/uid-case-done"]').first().click()
  await page.getByText('Deterministic fallback').waitFor()
  await page.getByText('Fallback analysis output.').waitFor()
  await axe('api investigation detail light')

  // Dark Tamil 115% + analyst read-only + 6 widths
  await page.evaluate(() => {
    localStorage.setItem(
      'tnci.preferences',
      JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: false, sidebarCollapsed: false }),
    )
  })
  // Wait for login page in Tamil after reload, then sign in as analyst
  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
  await page.locator('h1').waitFor()
  await page.locator('a[href="/investigations"]').first().click()
  await page.getByText('uid-case-don').waitFor()
  assert.equal(await page.getByRole('link', { name: /புதிய விசாரணை/ }).count(), 0)
  await axe('api investigations analyst dark tamil 115')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    )
    assert.equal(overflow, false, `API investigations overflow at ${width}px`)
  }

  assert.deepEqual(errors, [], 'Unexpected page errors')
  await ctx.close()
  console.log('test:api-investigations PASSED (fixture HTTP intercepts — real FastAPI tested separately)')
} finally {
  await browser.close()
  await vite.close()
}
