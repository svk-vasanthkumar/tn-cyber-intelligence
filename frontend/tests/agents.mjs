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

  async function loginAs(username, expected = /^(Dashboard|AI Agent Monitor)$/) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await page.getByRole('heading', { name: expected, level: 1 }).waitFor()
  }

  async function logout(name) {
    await button(name).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  // Enable fast deterministic execution timing for browser verification
  await page.goto(origin + '/login')
  await page.evaluate(() => {
    localStorage.setItem('tnci.mock.executionSpeed', 'fast')
  })

  // 1. Login as Investigator & inspect seeded legacy running investigation (INV-10)
  await loginAs('investigator_demo')
  await page.goto(origin + '/investigations/agents?investigationId=INV-10')
  await heading('AI Agent Monitor').waitFor()
  await page.getByText(/predates coordinator execution tracking/).waitFor()
  await axe('Agent monitor legacy running light')

  // Switch tabs to workflow graph & accessible table
  await page.getByRole('tab', { name: /Workflow graph/ }).click()
  await page.getByText('LangGraph conditional workflow').waitFor()
  await page.getByRole('table').first().waitFor()
  await axe('Agent monitor graph tab light')

  // Check pipeline and detail panel
  await page.getByRole('tab', { name: /Agent pipeline/ }).click()
  await page.getByRole('button', { name: /Contextual AI Analysis/ }).click()
  await page
    .getByRole('tabpanel', { name: 'Agent pipeline' })
    .getByText('backend/app/agents/context.py')
    .waitFor()

  // 2. Start queued seeded investigation (INV-11) from Investigation Detail Page
  await page.goto(origin + '/investigations/INV-11')
  await heading('INV-11').waitFor()
  await button('Start investigation').click()
  await page.getByRole('heading', { name: 'Start simulated investigation?' }).waitFor()
  await page.getByText(/No real AI inference/).waitFor()
  await axe('Start execution confirmation dialog')
  await button('Confirm & start').click()

  // Should navigate to live monitor & finish all 10 agents deterministically (normal scenario)
  await page.waitForURL(/\/investigations\/agents\?investigationId=INV-11/)
  await heading('AI Agent Monitor').waitFor()
  await page.waitForFunction(() => {
    const raw = localStorage.getItem('tnci.mock.database')
    if (!raw) return false
    const db = JSON.parse(raw).data
    const inv = db.investigations.find((i) => i.id === 'INV-11')
    return inv && inv.status === 'completed'
  })
  await page.getByText(/10 of 10 processed/).waitFor()
  await page.getByText(/^RUN-/).first().waitFor()
  await axe('Agent monitor completed light')

  // Timeline tab filtering
  await page.getByRole('tab', { name: /Execution timeline/ }).click()
  await page
    .getByRole('tabpanel', { name: /Execution timeline/ })
    .getByText(/Simulated run RUN-/)
    .first()
    .waitFor()
  await page.getByLabel('Event category').selectOption('lifecycle')
  await page
    .getByRole('tabpanel', { name: /Execution timeline/ })
    .getByText(/Investigation queued/)
    .waitFor()
  await page.getByLabel('Event category').selectOption('')

  // 3. Verify notifications emitted once (no duplicates) & zero unexpected fields
  const inv11State = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const inv = db.investigations.find((i) => i.id === 'INV-11')
    const execs = db.executions.filter((e) => e.investigationId === 'INV-11')
    const notifs = db.notifications.filter(
      (n) => n.resource?.kind === 'investigation' && n.resource?.id === 'INV-11',
    )
    const startAudits = db.audit.filter(
      (a) => a.resourceId === 'INV-11' && a.action === 'execution-start',
    )
    const endAudits = db.audit.filter(
      (a) => a.resourceId === 'INV-11' && a.action === 'execution-complete',
    )
    return {
      status: inv.status,
      execCount: execs.length,
      notifCount: notifs.length,
      startAuditCount: startAudits.length,
      endAuditCount: endAudits.length,
      riskCount: db.risk.filter((r) => r.investigationId === 'INV-11').length,
      evCount: db.evidence.filter((e) => e.investigationId === 'INV-11').length,
    }
  })
  assert.equal(inv11State.status, 'completed')
  assert.equal(inv11State.execCount, 10)
  assert.equal(inv11State.notifCount, 1)
  assert.equal(inv11State.startAuditCount, 1)
  assert.equal(inv11State.endAuditCount, 1)
  // Phase 4.13 persists real backend-aligned risk and Web Crypto SHA-256 evidence artifacts
  assert.equal(inv11State.riskCount, 1)
  assert.ok(inv11State.evCount >= 5)

  // 4. Not-found handling
  await page.goto(origin + '/investigations/agents?investigationId=DOES-NOT-EXIST')
  await page.getByText('Execution record not found').waitFor()

  // 5. Logout & login as Administrator to test scenarios: ai-unavailable fallback, recoverable-failure (partial), terminal-failure (failed), insufficient-source
  await logout('Demo Ilan')
  await loginAs('admin_demo')

  async function createAndRunAdminScenario(complaintId, scenario, expectedStatus) {
    // Queue a new investigation via service-compatible fresh reload? No, use /investigations/new UI or direct seed reload first
    await page.goto(origin + '/settings')
    // Better: create fresh queued investigation from UI wizard or reload scenario via DB helper
    const createdId = await page.evaluate(
      async ({ cid }) => {
        const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
        const existing = raw.data.investigations.find(
          (i) => i.scope.kind === 'complaint' && i.scope.complaintId === cid,
        )
        if (existing) {
          existing.status = 'queued'
          delete existing.executionRun
          raw.data.executions = raw.data.executions.filter(
            (e) => e.investigationId !== existing.id,
          )
          localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
          return existing.id
        }
        const id = 'INV-TEST-' + cid
        const ts = new Date().toISOString()
        raw.data.investigations.push({
          id,
          scope: { kind: 'complaint', complaintId: cid },
          status: 'queued',
          investigatorId: 'OFF-0',
          createdAt: ts,
          updatedAt: ts,
        })
        localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
        return id
      },
      { cid: complaintId },
    )
    await page.goto(origin + `/investigations/agents?investigationId=${createdId}`)
    await heading('AI Agent Monitor').waitFor()
    await button('Start investigation').click()
    await page.getByLabel('Simulation scenario').selectOption(scenario)
    await button('Confirm & start').click()
    await page.waitForFunction(
      ({ id, status }) => {
        const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
        const inv = db.investigations.find((i) => i.id === id)
        return inv && inv.status === status
      },
      { id: createdId, status: expectedStatus },
    )
    return createdId
  }

  // Scenario: AI unavailable -> completed with deterministic fallback
  const fallbackId = await createAndRunAdminScenario('C-010', 'ai-unavailable', 'completed')
  const fallbackCheck = await page.evaluate((id) => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const ctx = db.executions.find((e) => e.investigationId === id && e.agent === 'context')
    return { mode: ctx.executionMode, reason: ctx.fallbackReason }
  }, fallbackId)
  assert.deepEqual(fallbackCheck, { mode: 'fallback', reason: 'model_unavailable' })
  await page.getByText('Fallback used').first().waitFor()

  // Scenario: AI timeout -> completed with fallback & attempts=2
  const timeoutId = await createAndRunAdminScenario('C-011', 'ai-timeout', 'completed')
  const timeoutCheck = await page.evaluate((id) => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const ctx = db.executions.find((e) => e.investigationId === id && e.agent === 'context')
    return { mode: ctx.executionMode, reason: ctx.fallbackReason, attempts: ctx.attempts }
  }, timeoutId)
  assert.deepEqual(timeoutCheck, { mode: 'fallback', reason: 'timeout', attempts: 2 })

  // Scenario: Recoverable agent failure -> partial
  const partialId = await createAndRunAdminScenario('C-012', 'recoverable-failure', 'partial')
  const partialCheck = await page.evaluate((id) => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const corr = db.executions.find((e) => e.investigationId === id && e.agent === 'correlation')
    const rep = db.executions.find((e) => e.investigationId === id && e.agent === 'report')
    return { corrStatus: corr.status, repStatus: rep.status }
  }, partialId)
  assert.deepEqual(partialCheck, { corrStatus: 'failed', repStatus: 'completed' })
  await axe('Agent monitor partial light')

  // Scenario: Terminal required-agent failure -> failed & downstream skipped
  const failedId = await createAndRunAdminScenario('C-013', 'terminal-failure', 'failed')
  const failedCheck = await page.evaluate((id) => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const ind = db.executions.find((e) => e.investigationId === id && e.agent === 'indicators')
    const rep = db.executions.find((e) => e.investigationId === id && e.agent === 'report')
    return { indStatus: ind.status, repStatus: rep.status, repSkip: rep.skipReason }
  }, failedId)
  assert.deepEqual(failedCheck, {
    indStatus: 'failed',
    repStatus: 'skipped',
    repSkip: 'prerequisite_failed',
  })

  // Scenario: Insufficient source information -> skips optional specialist steps
  const insuffId = await createAndRunAdminScenario('C-014', 'insufficient-source', 'completed')
  const insuffCheck = await page.evaluate((id) => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const web = db.executions.find((e) => e.investigationId === id && e.agent === 'website')
    const dom = db.executions.find((e) => e.investigationId === id && e.agent === 'domain')
    const pay = db.executions.find((e) => e.investigationId === id && e.agent === 'payment')
    return { web: web.skipReason, dom: dom.skipReason, pay: pay.skipReason }
  }, insuffId)
  assert.deepEqual(insuffCheck, {
    web: 'insufficient_source_data',
    dom: 'insufficient_source_data',
    pay: 'insufficient_source_data',
  })

  // 6. Officer cancellation & refresh recovery (use slower step for reliable mid-run check)
  await page.evaluate(() => {
    localStorage.removeItem('tnci.mock.executionSpeed')
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const ts = new Date().toISOString()
    raw.data.investigations.push({
      id: 'INV-CANCEL-TEST',
      scope: { kind: 'complaint', complaintId: 'C-015' },
      status: 'queued',
      investigatorId: 'OFF-0',
      createdAt: ts,
      updatedAt: ts,
    })
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
  })
  await page.goto(origin + '/investigations/agents?investigationId=INV-CANCEL-TEST')
  await heading('AI Agent Monitor').waitFor()
  await button('Start investigation').click()
  await button('Confirm & start').click()
  await page.waitForFunction(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const inv = db.investigations.find((i) => i.id === 'INV-CANCEL-TEST')
    return inv && inv.status === 'running'
  })
  // Refresh mid-run and verify recovery keeps it running
  await page.reload()
  await heading('AI Agent Monitor').waitFor()
  await button('Cancel investigation').waitFor()
  await button('Cancel investigation').click()
  await button('Confirm cancellation').click()
  await page.waitForFunction(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    const inv = db.investigations.find((i) => i.id === 'INV-CANCEL-TEST')
    return inv && inv.status === 'cancelled'
  })

  // 7. RBAC: Analyst & Reviewer are read-only on monitor
  await logout('Demo Aadhira')
  await loginAs('analyst_demo')
  await page.goto(origin + `/investigations/agents?investigationId=${fallbackId}`)
  await heading('AI Agent Monitor').waitFor()
  await page.getByText(/Read-only monitoring/).waitFor()
  assert.equal(await button('Start investigation').count(), 0)
  assert.equal(await button('Cancel investigation').count(), 0)

  // 8. Dark theme & Tamil 115% text + 6 responsive widths check
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark'
  })
  await axe('Agent monitor dark')

  await page.evaluate(() => {
    localStorage.setItem('tnci.preferences', JSON.stringify({
      theme: 'light',
      language: 'ta',
      size: 115,
      reduced: true,
      sidebarCollapsed: false,
    }))
  })
  await page.reload()
  await heading('AI முகவர் கண்காணிப்பு').waitFor()
  await axe('Agent monitor Tamil enlarged')

  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    assert.ok(overflow <= 2, `Horizontal overflow ${overflow}px at width ${width}`)
  }

  // 9. Zero runtime console errors or external/API requests
  assert.deepEqual(errors, [], 'Page errors detected')
  const external = requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:'))
  assert.deepEqual(external, [], 'External requests detected')
  const apiHits = requests.filter((u) => u.includes('/api/'))
  assert.deepEqual(apiHits, [], 'Backend API requests detected')

  console.log('PASS: all Phase 4.11 agent execution simulation & live monitor checks passed!')
} finally {
  await browser.close()
}
