import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5180
const apiOrigin = `http://127.0.0.1:${apiPort}`
const widths = [1920, 1440, 1366, 1024, 768, 390]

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

  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const json = (s, b) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
    if (path === '/api/v1/auth/login') return json(200, { access_token: 'fixture-spec-token-1234', token_type: 'bearer', expires_at: new Date(Date.now() + 3600_000).toISOString(), role: 'analyst' })
    if (path === '/api/v1/dashboard/investigations') return json(200, { total: 1, items: [{ id: 'uid-sp1', complaint_id: 1, status: 'completed', review_status: 'pending', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:01:00Z' }] })
    if (path === '/api/v1/investigations/uid-sp1') return json(200, { id: 'uid-sp1', complaint_id: 1, status: 'completed', review_status: 'pending', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:01:00Z' })
    if (path === '/api/v1/investigations/uid-sp1/agents') return json(200, [{ name: 'website', status: 'completed', started_at: '2026-12-28T08:00:00Z', attempts: 1, elapsed_ms: 10 }, { name: 'context', status: 'completed', started_at: '2026-12-28T08:00:01Z', attempts: 1, elapsed_ms: 12 }])
    if (path === '/api/v1/investigations/uid-sp1/results') return json(200, {
      complaint: { complaint_ref: 'TN-SP-1', description: 'Original Tamil: போலி KYC https://phish-demo.example' },
      website: [{ source: 'submitted URL', normalized_url: 'https://phish-demo.example/', host: 'phish-demo.example', https: true, keywords: ['kyc'], metadata: {}, forms: 1, flags: ['password_field'], unknown: ['TLS'], html_sha256: null }],
      domain: [{ source: 'submitted fixture', host: 'phish-demo.example', parent_estimate: 'phish-demo.example', age_days: 5, nameservers: ['ns1.example'], addresses: { '203.0.113.10': 'reserved' }, aliases: [], asn: 64500, hosting: 'DemoHost', flags: ['recent_registration'], unknown: [] }],
      payment: { source: 'submitted text/QR', identifiers: { 'demo@upi': 'upi' }, occurrences: { 'demo@upi': 1 }, wallet_checks: {}, keywords: ['upi'], uri_count: 1, shared: [], flags: [], unknown: ['account ownership'] },
      context: { mode: 'fallback', model: 'tn-cyber-ai', language_hint: 'Tamil/mixed', inference_ms: null, fallback_reason: 'disabled', input_truncated: false, json_valid: null, suggestion: { summary: 'Preliminary summary', category: 'phishing', indicators: [], flags: ['urgency'] } },
      evidence: [],
      failed_agents: [],
    })
    return json(404, { detail: 'Unhandled: ' + path })
  })

  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.getByRole('heading', { name: 'Authenticated API Workspace', level: 1 }).waitFor()
  await page.locator('a[href="/investigations"]').first().click()
  await page.locator('a[href="/investigations/uid-sp1"]').first().click()
  await page.locator('a[href="/investigations/uid-sp1/intelligence"]').first().click()
  await page.getByRole('heading', { name: 'Website Intelligence' }).waitFor()
  await axe('api specialists overview light')
  await page.locator('a[href="/investigations/uid-sp1/intelligence/website"]').first().click()
  await page.getByText('hxxps://phish-demo[.]example/').waitFor()
  await page.locator('a[href="/investigations/uid-sp1/intelligence"]').first().click()
  await page.locator('a[href="/investigations/uid-sp1/intelligence/domain"]').first().click()
  await page.getByText('203.0.113.10').waitFor()
  await page.locator('a[href="/investigations/uid-sp1/intelligence"]').first().click()
  await page.locator('a[href="/investigations/uid-sp1/intelligence/payment"]').first().click()
  await page.getByText('demo@upi').waitFor()
  await page.locator('a[href="/investigations/uid-sp1/intelligence"]').first().click()
  await page.locator('a[href="/investigations/uid-sp1/intelligence/context"]').first().click()
  await page.getByText('Preliminary summary').waitFor()
  await page.getByText(/Original Tamil: போலி KYC/).waitFor()

  // Dark Tamil 115% + 6 widths
  await page.evaluate(() => localStorage.setItem('tnci.preferences', JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: false, sidebarCollapsed: false })))
  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'))
  await page.locator('a[href="/investigations"]').first().click()
  await page.locator('a[href="/investigations/uid-sp1"]').first().click()
  await page.locator('a[href="/investigations/uid-sp1/intelligence"]').first().click()
  await axe('api specialists overview dark tamil 115')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), false, `Overflow at ${width}px`)
  }
  assert.deepEqual(errors, [])
  await ctx.close()
  console.log('test:api-specialists PASSED (fixture HTTP intercepts — real FastAPI tested separately)')
} finally {
  await browser.close()
  await vite.close()
}
