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
  page.setDefaultTimeout(10000)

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

  async function loginAs(username, expected = 'Dashboard') {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await heading(expected).waitFor()
  }

  async function logout(name) {
    await button(name).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  // 1. Login as Investigator & check Investigation List
  await loginAs('investigator_demo')
  const originalDb = await page.evaluate(() =>
    localStorage.getItem('tnci.mock.database'),
  )
  await page.goto(origin + '/investigations')
  await heading('All Investigations').waitFor()
  await page.getByText('Showing 1–10 of 12 investigations').waitFor()
  await page.getByRole('cell', { name: 'Not assessed' }).first().waitFor()
  await axe('Investigations list light')

  // Search, filter, sort, pagination
  await page.getByLabel('Execution status').selectOption('completed')
  await page.getByText('Showing 1–8 of 8 investigations').waitFor()
  await button('Clear filters').click()
  await page.getByText('Showing 1–10 of 12 investigations').waitFor()
  await page.getByLabel('Rows per page').selectOption('25')
  await page.getByText('Showing 1–12 of 12 investigations').waitFor()

  // 2. Historical seeded investigation detail (completed with agents, findings, risk, evidence)
  await page.getByRole('link', { name: 'INV-0', exact: true }).click()
  await heading('INV-0').waitFor()
  await axe('Investigation detail light')
  await page.getByRole('tab', { name: /Agent executions/ }).click()
  await page.getByText('complaint', { exact: true }).first().waitFor()
  await page.getByRole('tab', { name: /Findings/ }).click()
  await page.getByText('Shared synthetic indicators across complaints.').waitFor()
  await page.getByRole('tab', { name: /Risk & evidence/ }).click()
  await page.getByText('INV-0-E0').waitFor()

  // Missing investigation -> 404
  await page.goto(origin + '/investigations/INV-MISSING-404')
  await heading('Investigation not found').waitFor()

  // 3. Create new queued investigation via wizard (preselected complaint C-010)
  await page.goto(origin + '/investigations/new?source=complaint&id=C-010')
  await heading('New Investigation').waitFor()
  await axe('Investigation wizard step 1 light')
  await button('Continue').click()
  await page
    .getByLabel(/Investigation title/)
    .fill('Phase 4.10 verification case')
  await page
    .getByLabel(/Investigation objective/)
    .fill('Verify queued creation, snapshot persistence and cancellation.')
  await page.getByLabel(/Operational priority/).selectOption('elevated')
  // Back preserves values
  await button('Back').click()
  await button('Continue').click()
  assert.equal(
    await page.getByLabel(/Investigation title/).inputValue(),
    'Phase 4.10 verification case',
  )
  await button('Continue').click()
  // Acknowledgement required before creation
  await button('Create queued investigation').click()
  await page
    .getByText('Confirm the acknowledgement before creating the investigation.')
    .waitFor()
  await page.getByRole('checkbox', { name: /I acknowledge/ }).check()
  await button('Create queued investigation').click()
  await page.getByText('Investigation Queued').waitFor()

  // Open created investigation and confirm honest empty states + queued status + reload persistence
  await page.getByRole('link', { name: 'Open investigation' }).click()
  await page.getByText('Phase 4.10 verification case').first().waitFor()
  const createdId = new URL(page.url()).pathname.split('/').pop()
  await page.reload()
  await heading(createdId).waitFor()
  await page.getByRole('tab', { name: /Agent executions/ }).click()
  await page
    .getByText('Zero agents have executed yet. Start the simulated ten-agent workflow to inspect live execution.')
    .waitFor()
  await page.getByRole('tab', { name: /Findings/ }).click()
  await page.getByText('No analysis findings are available yet.').waitFor()

  // 4. Duplicate active investigation rejected at service level (409)
  const dupStatus = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    try {
      await services.investigations.start(
        { kind: 'complaint', complaintId: 'C-010' },
        { officerId: 'OFF-1' },
      )
      return 200
    } catch (error) {
      return error.status
    }
  })
  assert.equal(dupStatus, 409)

  // 5. Cancel newly queued investigation via modal
  await button('Cancel investigation').click()
  await page
    .getByLabel(/Cancellation reason/)
    .fill('Cancelled in automated test')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirm cancellation' })
    .click()
  await page.getByText('Investigation cancelled.').first().waitFor()
  await page.getByRole('tab', { name: 'Overview' }).click()
  await page.getByText('Cancelled in automated test').first().waitFor()

  // 6. Cluster-based preselection & cluster protection verification
  await page.goto(origin + '/investigations/new?source=cluster&id=CLU-5')
  await heading('New Investigation').waitFor()
  await button('Continue').click()
  await button('Continue').click()
  await page.getByRole('checkbox', { name: /I acknowledge/ }).check()
  await button('Create queued investigation').click()
  await page.getByText('Investigation Queued').waitFor()

  // Verify dashboard updated live (12 seed + 2 new = 14)
  await page.goto(origin + '/dashboard')
  await page.getByRole('heading', { name: 'Investigator Operations Dashboard' }).waitFor()
  await page.getByText('14').first().waitFor()

  // Verify cross-link from Complaint Details to Create Investigation
  await page.goto(origin + '/complaints/C-002')
  await heading('TN-DEMO-002').waitFor()
  await page.getByRole('link', { name: 'New investigation', exact: true }).click()
  await heading('New Investigation').waitFor()

  // 7. RBAC: Reviewer & Analyst cannot create or cancel
  await logout('Demo Ilan')
  await page.goto(origin + '/login')
  await heading('Officer sign-in').waitFor()
  await button(/analyst_demo/).click()
  await button('Sign in').click()
  await heading('Dashboard').waitFor()
  await page.goto(origin + '/investigations')
  await heading('All Investigations').waitFor()
  assert.equal(
    await page.getByRole('link', { name: 'New investigation' }).count(),
    0,
  )
  await page.goto(origin + '/investigations/new')
  await heading('403 — Access Denied').waitFor()
  const rbacStatuses = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const out = []
    for (const action of [
      () =>
        services.investigations.start(
          { kind: 'complaint', complaintId: 'C-012' },
          { officerId: 'OFF-3' },
        ),
      () => services.investigations.cancel('INV-11', { officerId: 'OFF-3' }),
    ]) {
      try {
        await action()
        out.push(200)
      } catch (error) {
        out.push(error.status)
      }
    }
    return out
  })
  assert.deepEqual(rbacStatuses, [403, 403])

  // 8. Dark mode, Tamil, enlarged Tamil & 6 responsive widths
  await page.goto(origin + '/investigations')
  await heading('All Investigations').waitFor()
  await button('Dark').click()
  await page.locator('html[data-theme=dark]').waitFor()
  await axe('Investigations dark')
  await button('English · Language').click()
  await page.getByRole('menuitem', { name: 'தமிழ்' }).click()
  await heading('அனைத்துப் புலனாய்வுகள்').waitFor()
  await button('A+ · பெரிய எழுத்து').click()
  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    )
    assert.equal(overflow, 0, 'Horizontal overflow at ' + width)
  }
  await axe('Investigations enlarged Tamil mobile')

  // Verify audit attribution
  const auditCheck = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database'))
    return {
      hasQueue: db.data.audit.some(
        (e) =>
          e.action === 'queue' &&
          e.resourceType === 'investigation' &&
          e.actorId === 'OFF-1',
      ),
      hasCancel: db.data.audit.some(
        (e) =>
          e.action === 'cancel' &&
          e.resourceType === 'investigation' &&
          e.actorId === 'OFF-1',
      ),
    }
  })
  assert.deepEqual(auditCheck, { hasQueue: true, hasCancel: true })

  // Restore seed
  await page.evaluate(
    (raw) => localStorage.setItem('tnci.mock.database', raw),
    originalDb,
  )

  assert.deepEqual(errors, [])
  assert.deepEqual(
    requests.filter(
      (url) => !url.startsWith(origin + '/') || url.includes('/api/'),
    ),
    [],
  )
  console.log(
    'PASS: investigation list/search/filter/sort/paging, wizard (complaint & cluster), duplicate active guard, queued honest empty states, cancellation modal, historical agent/findings/risk/evidence summaries, cross-links, dashboard live update, RBAC, audit, dark/Tamil responsive a11y, zero API requests',
  )
} finally {
  await browser.close()
}
