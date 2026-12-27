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
  const roleHeading = (name) =>
    page.getByRole('heading', { name, level: 2, exact: true })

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
    await heading('Dashboard').waitFor()
  }

  async function logout(displayName) {
    await button(displayName).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  // 1. Administrator dashboard verification
  await loginAs('admin_demo')
  await roleHeading('Administrator Oversight Dashboard').waitFor()
  await page.getByText('Simulated · Local Mock Data').waitFor()
  await page
    .getByText('Service availability below reflects simulated mock records')
    .waitFor()
  const adminMetrics = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    return services.dashboard.summary()
  })
  assert.equal(adminMetrics.totalComplaints, 40)
  assert.equal(adminMetrics.totalIndicators, 112)
  assert.equal(adminMetrics.indicatorOccurrences, 208)
  assert.equal(adminMetrics.clusterCount, 8)
  assert.equal(adminMetrics.totalInvestigations, 12)
  assert.equal(adminMetrics.eligiblePendingReviews, 2)
  assert.equal(adminMetrics.adminStats.totalOfficers, 4)
  assert.equal(adminMetrics.adminStats.activeOfficers, 4)
  assert.equal(adminMetrics.adminStats.disabledOfficers, 0)
  assert.equal(adminMetrics.adminStats.availableServices, 7)
  assert.equal(adminMetrics.adminStats.totalServices, 8)
  assert.equal(adminMetrics.timezone, 'Asia/Kolkata')
  await axe('Admin dashboard light')

  // Verify Chart / Table accessible toggle
  const roleSection = page
    .getByRole('region', { name: 'Officer Distribution by Role' })
    .first()
  await roleSection.getByRole('button', { name: 'Table', exact: true }).click()
  await roleSection.getByRole('table').waitFor()
  await roleSection.getByRole('button', { name: 'Chart', exact: true }).click()

  // Verify interactive donut legend click applies investigation status filter
  await page
    .getByRole('region', { name: 'Investigation Status Distribution' })
    .getByRole('button', { name: /Completed/i })
    .click()
  await page.getByLabel('Investigation status', { exact: true }).waitFor()
  assert.equal(
    await page.getByLabel('Investigation status', { exact: true }).inputValue(),
    'completed',
  )
  await button('Clear filters').first().click()
  assert.equal(
    await page.getByLabel('Investigation status', { exact: true }).inputValue(),
    '',
  )

  // Verify custom date range validation rejects inverted range
  await page.getByLabel('Date range (IST)').selectOption('custom')
  await page.getByLabel('From date').fill('2026-02-10')
  await page.getByLabel('To date').fill('2026-01-01')
  await button('Apply range').click()
  await page
    .getByText('Start date must be on or before the end date.')
    .waitFor()
  await button('Clear filters').click()

  // Verify IST boundary arithmetic and service-level date validation
  const istChecks = await page.evaluate(async () => {
    const { toIstDateKey } = await import('/src/services/mock/dashboard.ts')
    const { services } = await import('/src/services/index.ts')
    let badRangeStatus = 200
    try {
      await services.dashboard.summary({
        datePreset: 'custom',
        fromDate: '2026-05-01',
        toDate: '2026-04-01',
      })
    } catch (error) {
      badRangeStatus = error.status
    }
    const chennai = await services.dashboard.summary({ district: 'Chennai' })
    const empty = await services.dashboard.summary({
      district: 'NonExistentDistrict',
    })
    return {
      rollover: toIstDateKey('2026-01-01T19:00:00Z'),
      beforeRollover: toIstDateKey('2026-01-01T18:29:59Z'),
      badRangeStatus,
      chennaiCount: chennai.totalComplaints,
      emptyCount: empty.totalComplaints,
    }
  })
  assert.equal(istChecks.rollover, '2026-01-02')
  assert.equal(istChecks.beforeRollover, '2026-01-01')
  assert.equal(istChecks.badRangeStatus, 422)
  assert.equal(istChecks.chennaiCount, 5)
  assert.equal(istChecks.emptyCount, 0)

  // Verify self-review exclusion when admin owns INV-8
  const originalDb = await page.evaluate(() =>
    localStorage.getItem('tnci.mock.database'),
  )
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database'))
    db.data.investigations.find((i) => i.id === 'INV-8').investigatorId =
      'OFF-0'
    localStorage.setItem('tnci.mock.database', JSON.stringify(db))
  })
  const selfExcluded = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    return (await services.dashboard.summary()).eligiblePendingReviews
  })
  assert.equal(selfExcluded, 1)
  await page.evaluate(
    (raw) => localStorage.setItem('tnci.mock.database', raw),
    originalDb,
  )

  // Verify manual refresh
  await button('Refresh data').click()
  await page.getByText(/Last refreshed:/).waitFor()

  // Verify empty filtered result UI
  await page.getByLabel('District', { exact: true }).selectOption('Chennai')
  await page.getByLabel('Investigation status', { exact: true }).selectOption('failed')
  await page.getByText('No matching records for the current filters.').waitFor()
  await button('Clear filters').first().click()

  // Verify quick action navigation for Admin
  await page
    .getByRole('link', { name: /View audit logs/i })
    .click()
  await heading('Audit Logs').waitFor()
  await page.goto(origin + '/dashboard')
  await roleHeading('Administrator Oversight Dashboard').waitFor()

  // Verify dark mode on Admin dashboard
  await button('Dark').click()
  await page.locator('html[data-theme=dark]').waitFor()
  await axe('Admin dashboard dark')

  // Verify simulated service error displays error state without fake zeros
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database'))
    db.config.scenario = 'unavailable'
    localStorage.setItem('tnci.mock.database', JSON.stringify(db))
  })
  await page.reload()
  await page.getByText('Unable to load dashboard data').waitFor()
  assert.equal(
    await page.getByRole('region', { name: 'Officer Distribution by Role' }).count(),
    0,
  )
  await page.evaluate(
    (raw) => localStorage.setItem('tnci.mock.database', raw),
    originalDb,
  )
  await button('Retry loading').click()
  await roleHeading('Administrator Oversight Dashboard').waitFor()

  // 2. Switch to Investigator and ensure zero admin data leaks
  await logout('Demo Aadhira')
  await loginAs('investigator_demo')
  await roleHeading('Investigator Operations Dashboard').waitFor()
  assert.equal(
    await page.getByRole('heading', { name: 'Administrator Oversight Dashboard' }).count(),
    0,
  )
  assert.equal(
    await page.getByRole('link', { name: /Manage officers/i }).count(),
    0,
  )
  assert.equal(
    await page.getByRole('link', { name: /Open review queue/i }).count(),
    0,
  )
  const invChecks = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const s = await services.dashboard.summary()
    return {
      owned: s.ownedInvestigationsCount,
      assigned: s.assignedComplaints,
      adminStats: s.adminStats,
      pendingReviews: s.pendingReviews,
      eligiblePending: s.eligiblePendingReviews,
      awaitingReview: s.investigationsAwaitingReview,
      uniqueIndicators: s.totalIndicators,
      occurrences: s.indicatorOccurrences,
    }
  })
  assert.equal(invChecks.owned, 12)
  assert.equal(invChecks.assigned, null)
  assert.equal(invChecks.adminStats, null)
  assert.equal(invChecks.pendingReviews, 0)
  assert.equal(invChecks.eligiblePending, 0)
  assert.equal(invChecks.awaitingReview, 2)
  assert.equal(invChecks.uniqueIndicators, 112)
  assert.equal(invChecks.occurrences, 208)
  await page.getByText('Not tracked in current complaint schema').waitFor()
  await axe('Investigator dashboard dark')

  // Verify database mutation updates Investigator dashboard live
  await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    await services.complaints.create(
      {
        reference: 'DASH-TEST-001',
        description: 'Synthetic complaint created for dashboard live refresh check.',
        category: 'banking',
        district: 'Chennai',
        language: 'en',
        source: 'manual',
      },
      { officerId: 'OFF-1' },
    )
  })
  await page.getByText('41').first().waitFor()
  await page.evaluate(
    (raw) => localStorage.setItem('tnci.mock.database', raw),
    originalDb,
  )

  // 3. Switch to Reviewer dashboard
  await logout('Demo Ilan')
  await loginAs('reviewer_demo')
  await roleHeading('Reviewer Verification Dashboard').waitFor()
  assert.equal(
    await page.getByRole('link', { name: /New complaint/i }).count(),
    0,
  )
  assert.equal(
    await page.getByRole('link', { name: /New investigation/i }).count(),
    0,
  )
  assert.equal(
    await page.getByRole('button', { name: /Approve/i }).count(),
    0,
  )
  const revChecks = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const s = await services.dashboard.summary()
    return {
      eligible: s.eligiblePendingReviews,
      totalReviews: s.totalReviews,
      approved: s.approvedReviews,
      returned: s.returnedReviews,
      adminStats: s.adminStats,
    }
  })
  assert.equal(revChecks.eligible, 2)
  assert.equal(revChecks.totalReviews, 8)
  assert.equal(revChecks.approved, 7)
  assert.equal(revChecks.returned, 1)
  assert.equal(revChecks.adminStats, null)
  await axe('Reviewer dashboard dark')

  // 4. Switch to Analyst dashboard (read-only)
  await logout('Demo Nila')
  await loginAs('analyst_demo')
  await roleHeading('Analyst Intelligence Dashboard').waitFor()
  assert.equal(
    await page.getByRole('link', { name: /New complaint/i }).count(),
    0,
  )
  assert.equal(
    await page.getByRole('link', { name: /Open review queue/i }).count(),
    0,
  )
  assert.equal(
    await page.getByRole('link', { name: /Manage officers/i }).count(),
    0,
  )
  await page.getByText('Unique digital indicators').waitFor()
  await page.getByText('Indicator occurrences').waitFor()
  await page
    .getByText('preliminary synthetic outputs subject to officer verification')
    .waitFor()
  const anaChecks = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const s = await services.dashboard.summary()
    let auditStatus = 200
    try {
      await services.audit.list(undefined, { officerId: 'OFF-0' })
    } catch (error) {
      auditStatus = error.status
    }
    return {
      unique: s.totalIndicators,
      occ: s.indicatorOccurrences,
      adminStats: s.adminStats,
      auditStatus,
    }
  })
  assert.equal(anaChecks.unique, 112)
  assert.equal(anaChecks.occ, 208)
  assert.equal(anaChecks.adminStats, null)
  assert.equal(anaChecks.auditStatus, 403)
  await button('Light').click()
  await page.locator('html[data-theme=light]').waitFor()
  await axe('Analyst dashboard light')

  // Verify reduced motion preference & enlarged Tamil responsive layouts (6 viewports)
  await button('English · Language').click()
  await page.getByRole('menuitem', { name: 'தமிழ்' }).click()
  await heading('முகப்புப் பலகை').waitFor()
  await roleHeading('பகுப்பாய்வாளர் நுண்ணறிவு முகப்புப் பலகை').waitFor()
  await button('A+ · பெரிய எழுத்து').click()

  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    )
    assert.equal(overflow, 0, 'Horizontal overflow at ' + width)
  }
  await axe('Analyst enlarged Tamil mobile')

  // Verify dataset reset empty state via Administrator
  await button('தமிழ் · மொழி').click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await page.setViewportSize({ width: 1440, height: 900 })
  await logout('Demo Yazhan')
  await loginAs('admin_demo')
  await roleHeading('Administrator Oversight Dashboard').waitFor()
  await page.goto(origin + '/settings')
  await page
    .getByRole('switch', { name: 'Reduce motion' })
    .check()
  await page.getByRole('button', { name: 'Reset demo data', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirm replacement', exact: true })
    .click()
  await page.getByText('Demo business records cleared.').waitFor()
  await page.goto(origin + '/dashboard')
  await page
    .getByText('Zero records found in the prototype database.')
    .waitFor()
  assert.equal(await page.locator('html').getAttribute('data-reduced'), 'true')

  // Restore original fixture in isolated context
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
    'PASS: all 4 role dashboards, IST filters & validation, self-review exclusion, live mutations, empty/error states, session isolation, chart/table toggle, bilingual enlarged responsive checks, reduced motion, zero API requests',
  )
} finally {
  await browser.close()
}
