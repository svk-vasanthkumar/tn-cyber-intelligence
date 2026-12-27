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

  async function loginAs(username) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await page.getByRole('heading', { name: /^(Dashboard|Specialist Intelligence|AI Agent Monitor)$/, level: 1 }).waitFor()
  }

  async function logout(name) {
    await button(name).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  await page.goto(origin + '/login')
  await page.evaluate(() => {
    localStorage.setItem('tnci.mock.executionSpeed', 'fast')
  })

  // 1. Historical compatibility check (INV-0 has legacy findings, no Phase 4.12 records)
  await loginAs('investigator_demo')
  await page.goto(origin + '/investigations/INV-0/intelligence')
  await heading('Specialist Intelligence').waitFor()
  await page.getByText(/predates Phase 4.12 structured specialist records/).waitFor()
  await page.getByText('Historical result unavailable').first().waitFor()
  await axe('Specialist overview legacy light')

  // 2. Execute INV-11 (cluster CLU-3 -> multiple complaints & targets!) via Start dialog
  await page.goto(origin + '/investigations/INV-11')
  await heading('INV-11').waitFor()
  await button('Start investigation').click()
  await button('Confirm & start').click()
  await page.waitForFunction(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const inv = db.investigations.find((i) => i.id === 'INV-11')
    return inv && inv.status === 'completed'
  })

  // Verify atomic persistence & zero fabricated risk/evidence
  const persisted = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const specs = (db.specialistResults ?? []).filter((r) => r.investigationId === 'INV-11')
    return {
      agents: specs.map((s) => s.agent).sort(),
      riskCount: db.risk.filter((r) => r.investigationId === 'INV-11').length,
      evCount: db.evidence.filter((e) => e.investigationId === 'INV-11').length,
      hasHtmlHash: specs.find((s) => s.agent === 'website')?.website?.[0]?.htmlSha256?.length === 64,
      complaintCount: specs.find((s) => s.agent === 'context')?.context?.complaints?.length ?? 0,
    }
  })
  assert.deepEqual(persisted.agents, ['context', 'domain', 'payment', 'website'])
  // Phase 4.13 persists risk and evidence records during the same execution run
  assert.equal(persisted.riskCount, 1)
  assert.ok(persisted.evCount >= 5)
  assert.equal(persisted.hasHtmlHash, true)
  assert.ok(persisted.complaintCount >= 2)

  // Check Agent Monitor links into Specialist workspace
  await page.goto(origin + '/investigations/agents?investigationId=INV-11')
  await heading('AI Agent Monitor').waitFor()
  await page.getByRole('button', { name: /Website Inspection/ }).click()
  await page
    .getByRole('tabpanel', { name: 'Agent pipeline' })
    .getByRole('link', { name: 'Open specialist analysis' })
    .click()
  await heading('Website Intelligence').waitFor()
  await page.getByText(/Offline synthetic specialist analysis only/).waitFor()
  await page.getByText('Not verified (offline)').waitFor()
  await axe('Website intelligence light')

  // 3. Domain & Infrastructure workspace (RFC 5737, DNS, TLS, age)
  await page.goto(origin + '/investigations/INV-11/intelligence/domain')
  await heading('Domain & Infrastructure Intelligence').waitFor()
  await page.getByText('DNS records (synthetic fixture)').waitFor()
  await page.getByText('TLS certificate metadata (synthetic)').waitFor()
  await axe('Domain intelligence light')

  // 4. Payment Intelligence workspace (unverified disclaimer, filter)
  await page.goto(origin + '/investigations/INV-11/intelligence/payment')
  await heading('Payment Intelligence').waitFor()
  await page.getByText(/Payment ownership and transaction activity have not been verified/).waitFor()
  await page.getByLabel('Identifier type').selectOption('upi')
  await axe('Payment intelligence light')

  // 5. Contextual AI Analysis workspace (original narrative preserved, comparison layout)
  await page.goto(origin + '/investigations/INV-11/intelligence/context')
  await heading('Contextual AI Analysis').waitFor()
  await page.getByText('Original complaint narrative (verbatim)').waitFor()
  await page.getByText('Structured contextual analysis').waitFor()
  await axe('Contextual analysis light')

  // 6. Consolidated overview & Investigation Detail Findings tab integration
  await page.goto(origin + '/investigations/INV-11/intelligence')
  await heading('Specialist Intelligence').waitFor()
  await page.getByText('4/4').waitFor()
  await axe('Specialist overview completed light')

  await page.goto(origin + '/investigations/INV-11')
  await heading('INV-11').waitFor()
  await page.getByRole('tab', { name: /Findings/ }).click()
  await page
    .getByRole('tabpanel', { name: /Findings/ })
    .getByRole('link', { name: 'Open specialist intelligence' })
    .waitFor()

  // 7. Missing investigation 404 check
  await page.goto(origin + '/investigations/MISSING-ID/intelligence/website')
  await page.getByText('404').waitFor()

  // 8. Admin AI-unavailable fallback scenario check (extended fields omitted!)
  await logout('Demo Ilan')
  await loginAs('admin_demo')
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const ts = new Date().toISOString()
    raw.data.investigations.push({
      id: 'INV-SPEC-FB',
      scope: { kind: 'complaint', complaintId: 'C-001' },
      status: 'queued',
      investigatorId: 'OFF-0',
      createdAt: ts,
      updatedAt: ts,
    })
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
  })
  await page.goto(origin + '/investigations/agents?investigationId=INV-SPEC-FB')
  await button('Start investigation').click()
  await page.getByLabel('Simulation scenario').selectOption('ai-unavailable')
  await button('Confirm & start').click()
  await page.waitForFunction(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    return db.investigations.find((i) => i.id === 'INV-SPEC-FB')?.status === 'completed'
  })
  await page.goto(origin + '/investigations/INV-SPEC-FB/intelligence/context')
  await heading('Contextual AI Analysis').waitFor()
  await page.getByText(/Deterministic fallback mode was used/).waitFor()
  assert.equal(await page.getByText('Requested victim actions').count(), 0)

  // Also verify shared infrastructure (CLU-0 has C-001.. -> HOST-0; synthetic check via unit test on domain.ts)
  // and missing HTML fixture on group 7 (CLU-7) + missing registration date on group 6 (CLU-6)
  const fixtureChecks = await page.evaluate(async () => {
    const { analyzeDomainTargets } = await import('/src/services/mock/specialists/domain.ts')
    const { analyzeWebsiteTargets } = await import('/src/services/mock/specialists/website.ts')
    const domRes = analyzeDomainTargets({
      investigationId: 'UNIT',
      runId: 'RUN-U',
      analyzedAt: '2026-12-27T10:00:00.000Z',
      hostIndicators: [
        { id: 'H0', type: 'domain', normalized: 'case-0.example' },
        { id: 'H4', type: 'domain', normalized: 'case-4.example' },
        { id: 'H6', type: 'domain', normalized: 'case-6.example' },
      ],
      complaints: [],
      complaintIdsByIndicator: new Map(),
    })
    const webRes = analyzeWebsiteTargets({
      investigationId: 'UNIT',
      runId: 'RUN-U',
      analyzedAt: '2026-12-27T10:00:00.000Z',
      urlIndicators: [
        { id: 'U0', type: 'url', normalized: 'https://case-0.example/kyc' },
        { id: 'U7', type: 'url', normalized: 'https://case-7.example/missing' },
      ],
      complaints: [],
      complaintIdsByIndicator: new Map(),
    })
    return {
      sharedIp: domRes.sharedInfrastructure.some((g) => g.sharedKey === '192.0.2.10'),
      h6AgeNull: domRes.targets.find((t) => t.host === 'case-6.example')?.ageDays === null,
      h0AgeDays: domRes.targets.find((t) => t.host === 'case-0.example')?.ageDays,
      u0Password: webRes[0].flags.includes('password_field'),
      u0External: webRes[0].flags.includes('external_action'),
      u7MissingFixture: webRes[1].fixtureAvailable === false,
    }
  })
  assert.equal(fixtureChecks.sharedIp, true)
  assert.equal(fixtureChecks.h6AgeNull, true)
  assert.equal(fixtureChecks.h0AgeDays, 12)
  assert.equal(fixtureChecks.u0Password, true)
  assert.equal(fixtureChecks.u0External, true)
  assert.equal(fixtureChecks.u7MissingFixture, true)

  // 9. Dark mode & Tamil enlarged (115%) across 6 widths
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark'
  })
  await axe('Specialist context dark')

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
  await page.goto(origin + '/investigations/INV-11/intelligence')
  await heading('சிறப்பு நுண்ணறிவுப் பகுப்பாய்வு').waitFor()
  await axe('Specialist overview Tamil enlarged')

  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    assert.ok(overflow <= 2, `Horizontal overflow ${overflow}px at width ${width}`)
  }

  // 10. Zero runtime errors, external requests, or /api/ calls
  assert.deepEqual(errors, [], 'Page errors detected')
  const external = requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:'))
  assert.deepEqual(external, [], 'External requests detected')
  const apiHits = requests.filter((u) => u.includes('/api/'))
  assert.deepEqual(apiHits, [], 'Backend API requests detected')

  console.log('PASS: all Phase 4.12 specialist intelligence checks passed!')
} finally {
  await browser.close()
}
