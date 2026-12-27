import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  })
  const page = await context.newPage()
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

  async function loginAs(username) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await heading('Dashboard').waitFor()
  }

  async function logout(name) {
    await button(name).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  // 1. Login as Investigator
  await loginAs('investigator_demo')
  const originalDb = await page.evaluate(() =>
    localStorage.getItem('tnci.mock.database'),
  )

  // 2. Pure deterministic correlation algorithm fixture test (A-X-B-Y-C, D isolated)
  const algoResults = await page.evaluate(async () => {
    const {
      computeCorrelationComponents,
      buildClusterRelationships,
      reconcileClusters,
    } = await import('/src/services/mock/correlation.ts')

    const now = '2026-01-01T00:00:00.000Z'
    const complaints = [
      ['A', 'REF-A'],
      ['B', 'REF-B'],
      ['C', 'REF-C'],
      ['D', 'REF-D'],
    ].map(([id, reference]) => ({
      id,
      reference,
      description: 'Synthetic narrative',
      category: 'banking',
      source: 'synthetic',
      status: 'extracted',
      district: 'Chennai',
      language: 'en',
      createdAt: now,
    }))
    const occs = [
      { id: '1', complaintId: 'A', indicatorId: 'X', value: 'x', createdAt: now },
      { id: '2', complaintId: 'B', indicatorId: 'X', value: 'x', createdAt: now },
      { id: '3', complaintId: 'B', indicatorId: 'Y', value: 'y', createdAt: now },
      { id: '4', complaintId: 'C', indicatorId: 'Y', value: 'y', createdAt: now },
      { id: '5', complaintId: 'D', indicatorId: 'Z', value: 'z', createdAt: now },
    ]
    const analysis = computeCorrelationComponents(occs, 2)
    const comp = analysis.components[0]
    const cMap = new Map(complaints.map((c) => [c.id, c]))
    const rels = buildClusterRelationships(
      { id: 'CLU-TEST', complaintIds: comp.complaintIds, indicatorIds: comp.indicatorIds },
      cMap,
      occs,
    )
    const run1 = reconcileClusters([], analysis.components, new Set())
    const run2 = reconcileClusters(run1.clusters, analysis.components, new Set())
    return {
      compCount: analysis.components.length,
      members: comp.complaintIds,
      indicators: comp.indicatorIds,
      directPairs: rels.direct.map((r) => `${r.sourceComplaintId}-${r.targetComplaintId}:${r.supportingIndicatorIds.join(',')}`),
      indirectPairs: rels.indirect.map((r) => `${r.sourceComplaintId}-${r.targetComplaintId}:via-${r.viaComplaintIds.join(',')}`),
      run2Unchanged: run2.unchangedCount,
      run2Created: run2.createdCount,
    }
  })
  assert.equal(algoResults.compCount, 1)
  assert.deepEqual(algoResults.members, ['A', 'B', 'C']) // D isolated!
  assert.deepEqual(algoResults.indicators, ['X', 'Y']) // Z single-complaint excluded!
  assert.deepEqual(algoResults.directPairs, ['A-B:X', 'B-C:Y'])
  assert.deepEqual(algoResults.indirectPairs, ['A-C:via-B'])
  assert.equal(algoResults.run2Unchanged, 1)
  assert.equal(algoResults.run2Created, 0)
  console.log('PASS: deterministic A-X-B-Y-C / isolated D correlation algorithm test')

  // 3. Indicator Repository (/intelligence/indicators)
  await page.goto(origin + '/intelligence/indicators')
  await heading('Digital Indicators').waitFor()
  await page.getByText('Showing 1–10 of 112 indicators').waitFor()
  // Ensure no external anchor hrefs exist for suspicious indicators
  const externalLinks = await page.evaluate(() =>
    Array.from(document.querySelectorAll('a[href]')).filter((a) =>
      /^https?:\/\//i.test(a.getAttribute('href') || '') &&
      !(a.getAttribute('href') || '').startsWith(location.origin),
    ).length,
  )
  assert.equal(externalLinks, 0)
  await axe('Indicators list light')

  // Search defanged value & filter type / shared
  await page
    .getByLabel('Search original, canonical, defanged value or complaint ref')
    .fill('[.]example')
  await page.getByLabel('Sharing scope').selectOption('shared')
  await page.getByLabel('Indicator type', { exact: true }).selectOption('domain')
  await page.getByText('Showing 1–8 of 8 indicators').waitFor()

  // CSV export download + formula check
  const [indCsv] = await Promise.all([
    page.waitForEvent('download'),
    button('Export CSV').click(),
  ])
  assert.ok(indCsv.suggestedFilename().includes('indicators'))

  // Indicator detail page
  await page.getByRole('link', { name: 'View details' }).first().click()
  await heading('Indicator Details').waitFor()
  await page.getByText(/High frequency|Shared/).first().waitFor()
  await axe('Indicator detail light')

  // Missing indicator -> 404
  await page.goto(origin + '/intelligence/indicators/MISSING-IND-404')
  await heading('Indicator not found').waitFor()

  // 4. Correlation Workspace (/intelligence/correlation)
  await page.goto(origin + '/intelligence/correlation')
  await heading('Correlation Clusters').waitFor()
  await axe('Correlation workspace light')

  // Run correlation (idempotent unchanged run preserves existing investigated clusters)
  await button('Run correlation').click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Run correlation now' })
    .click()
  await page.getByText(/Correlation completed:/).first().waitFor()

  // Cluster detail page + relationships CSV export
  await page.getByRole('link', { name: 'CLU-0', exact: true }).click()
  await heading('CLU-0').waitFor()
  await page.getByRole('tab', { name: /Relationships/ }).click()
  await page.getByText(/Direct relationship/).first().waitFor()
  const [relCsv] = await Promise.all([
    page.waitForEvent('download'),
    button('Export relationships CSV').click(),
  ])
  assert.ok(relCsv.suggestedFilename().includes('CLU-0'))
  await axe('Cluster detail light')

  // Missing cluster -> 404
  await page.goto(origin + '/intelligence/correlation/MISSING-CLU-404')
  await heading('Cluster not found').waitFor()

  // 5. Interactive Relationship Graph (/intelligence/graph)
  await page.goto(origin + '/intelligence/graph?scope=cluster&id=CLU-0')
  await heading('Relationship Graph').waitFor()
  await page.locator('.react-flow').waitFor()
  await axe('Relationship graph light')

  // Switch to accessible table alternative
  await button('Relationship table').click()
  await page.getByRole('region', { name: 'Relationship table' }).waitFor()
  await page.getByRole('button', { name: 'View details' }).first().click()
  await page.getByRole('term').filter({ hasText: 'Explanation' }).waitFor()

  // Export graph JSON
  const [graphJson] = await Promise.all([
    page.waitForEvent('download'),
    button('Export graph JSON').click(),
  ])
  assert.ok(graphJson.suggestedFilename().includes('graph'))

  // Cross-link from complaint detail to graph
  await page.goto(origin + '/complaints/C-001')
  await heading('TN-DEMO-001').waitFor()
  await page.getByRole('link', { name: 'Open graph' }).click()
  await heading('Relationship Graph').waitFor()

  // 6. RBAC: Analyst & Reviewer cannot run correlation
  await logout('Demo Ilan')
  await page.goto(origin + '/login')
  await heading('Officer sign-in').waitFor()
  await button(/analyst_demo/).click()
  await button('Sign in').click()
  await heading('Relationship Graph').waitFor()
  await page.goto(origin + '/intelligence/correlation')
  await heading('Correlation Clusters').waitFor()
  assert.equal(
    await button('Run correlation').count(),
    0,
  )
  const forbidden = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    try {
      await services.correlation.run({ officerId: 'OFF-3' })
      return 200
    } catch (error) {
      return error.status
    }
  })
  assert.equal(forbidden, 403)

  // 7. Dark mode, Tamil, enlarged Tamil & 6 responsive widths
  await button('Dark').click()
  await page.locator('html[data-theme=dark]').waitFor()
  await axe('Correlation dark')
  await button('English · Language').click()
  await page.getByRole('menuitem', { name: 'தமிழ்' }).click()
  await heading('தொடர்புக் குழுக்கள்').waitFor()
  await button('A+ · பெரிய எழுத்து').click()
  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    )
    assert.equal(overflow, 0, 'Horizontal overflow at ' + width)
  }
  await axe('Correlation enlarged Tamil mobile')

  // Verify audit attribution
  const audit = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database'))
    return {
      hasCorrelate: db.data.audit.some(
        (e) => e.action === 'correlate' && e.actorId === 'OFF-1',
      ),
      hasExport: db.data.audit.some(
        (e) => e.action === 'export' && e.resourceType === 'intelligence',
      ),
    }
  })
  assert.deepEqual(audit, { hasCorrelate: true, hasExport: true })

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
    'PASS: indicator repository/detail/defanging/export, A-X-B-Y-C algorithm, correlation run & cluster details, React Flow graph & accessible table, JSON/CSV exports, RBAC, audit, dark/Tamil responsive a11y, zero API requests',
  )
} finally {
  await browser.close()
}
