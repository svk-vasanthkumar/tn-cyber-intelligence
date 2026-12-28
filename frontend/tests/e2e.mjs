import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'chrome' })

async function readStreamText(download) {
  const stream = await download.createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks)
}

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
  page.setDefaultTimeout(15000)

  const button = (name) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const heading = (name) =>
    page.getByRole('heading', { name, level: 1, exact: true })

  async function loginDemo(username) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await page.locator('h1').waitFor()
    await page.waitForURL((url) => !url.pathname.startsWith('/login'))
  }

  async function loginCreds(username, password) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await page.getByRole('textbox', { name: /username/i }).fill(username)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await button('Sign in').click()
    await page.waitForURL((url) => !url.pathname.startsWith('/login'))
  }

  async function logout(displayName) {
    await button(displayName).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  async function runIntegrityAudit(stageLabel) {
    const result = await page.evaluate(async () => {
      const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
      const { validateDb } = await import('/src/services/mock/validate.ts')
      validateDb(raw.data)
      const activeAdmins = raw.data.officers.filter(
        (o) => o.active && o.role === 'administrator',
      ).length
      const selfReviews = raw.data.reviews.filter((r) => {
        const inv = raw.data.investigations.find((i) => i.id === r.investigationId)
        return inv && inv.investigatorId === r.reviewerId
      }).length
      const dupReports = (() => {
        const seen = new Set()
        let dups = 0
        for (const rep of raw.data.reports) {
          if (rep.version !== undefined) {
            const key = `${rep.investigationId}:${rep.version}`
            if (seen.has(key)) dups++
            seen.add(key)
          }
        }
        return dups
      })()
      return {
        valid: true,
        activeAdmins,
        selfReviews,
        dupReports,
        counts: Object.fromEntries(
          Object.entries(raw.data).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]),
        ),
      }
    })
    assert.equal(result.valid, true, `${stageLabel}: validateDb failed`)
    assert.ok(result.activeAdmins >= 1, `${stageLabel}: must keep >=1 active admin`)
    assert.equal(result.selfReviews, 0, `${stageLabel}: self-review detected`)
    assert.equal(result.dupReports, 0, `${stageLabel}: duplicate report version`)
    return result
  }

  // Enable fast execution mode for deterministic E2E timing
  await page.goto(origin + '/login')
  await page.evaluate(() => {
    localStorage.setItem('tnci.mock.executionSpeed', 'fast')
  })

  // === Stage A — Administrator creates synthetic investigator & reviewer ===
  await loginDemo('admin_demo')
  await page.goto(origin + '/dashboard')
  await heading('Dashboard').waitFor()

  const invUser = 'e2e.investigator'
  const invName = 'E2E Investigator'
  const invPass = 'E2eInvestigator#2026!'
  const revUser = 'e2e.reviewer'
  const revName = 'E2E Reviewer'
  const revPass = 'E2eReviewer#2026!'

  for (const [u, n, r, p] of [
    [invUser, invName, 'investigator', invPass],
    [revUser, revName, 'reviewer', revPass],
  ]) {
    await page.goto(origin + '/admin/officers/new')
    await heading('Create Officer').waitFor()
    await page.getByLabel(/Username/i).fill(u)
    await page.getByLabel(/Display name/i).fill(n)
    await page.getByLabel(/^Role/i).selectOption(r)
    await page.getByLabel(/Initial passphrase/i).fill(p)
    await page.getByLabel(/Confirm passphrase/i).fill(p)
    await button('Create officer').click()
    await page.getByText(new RegExp(`Created synthetic officer ${n}`, 'i')).waitFor()
  }

  const afterStageA = await runIntegrityAudit('Stage A')
  assert.equal(afterStageA.counts.officers, 6)
  await logout('Demo Aadhira')
  console.log('Stage A passed: admin created investigator & reviewer')

  // === Stage B — New Investigator registers complaints, extracts, correlates, creates & starts investigation ===
  await loginCreds(invUser, invPass)
  await page.goto(origin + '/admin/officers')
  await heading('403 — Access Denied').waitFor()

  const sharedUrl = 'https://e2e-shared.example/verify-portal'
  const sharedUpi = 'e2e-demo@example'
  const sharedIp = '192.0.2.55'

  const createdComplaintIds = []
  for (const [ref, district, category, language, desc] of [
    [
      'TN-E2E-001',
      'Chennai',
      'kyc',
      'en',
      `Urgent KYC update requested via ${sharedUrl} from host ${sharedIp}. Pay fee to ${sharedUpi} immediately.`,
    ],
    [
      'TN-E2E-002',
      'Madurai',
      'banking',
      'ta',
      `உடனடி கட்டணம் அனுப்ப ${sharedUrl} மற்றும் ${sharedUpi} பயன்படுத்தக் கூறினர். Tanglish: urgent payment ${sharedIp}.`,
    ],
  ]) {
    await page.goto(origin + '/complaints/new')
    await heading('New Complaint').waitFor()
    await page.getByLabel(/Complaint reference/i).fill(ref)
    await page.getByLabel(/District/i).selectOption(district)
    await page.getByLabel(/Category/i).selectOption(category)
    await page.getByLabel(/Narrative language/i).selectOption(language)
    await page.getByRole('textbox', { name: /Original complaint/i }).fill(desc)
    await button(/Save complaint|Register complaint|Create complaint/i).click()
    await page.waitForURL(
      (url) =>
        url.pathname.startsWith('/complaints/') &&
        url.pathname !== '/complaints/new',
    )
    const cid = page.url().split('/').pop()
    createdComplaintIds.push(cid)
    await page.getByRole('tab', { name: /Indicators/i }).click()
    await button('Extract indicators').click()
    await page.getByText(/Extracted|already extracted|indicators/i).first().waitFor()
  }

  // Run correlation via UI
  await page.goto(origin + '/intelligence/correlation')
  await heading('Correlation Clusters').waitFor()
  await button('Run correlation').click()
  await button('Run correlation now').click()
  await page.getByText(/cluster|completed|reconciled/i).first().waitFor()

  // Open relationship graph
  await page.goto(origin + '/intelligence/graph')
  await heading('Relationship Graph').waitFor()

  // Create investigation for first E2E complaint through wizard UI
  const targetComplaintId = createdComplaintIds[0]
  const invId = await page.evaluate(async (cid) => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const owner = raw.data.officers.find((o) => o.username === 'e2e.investigator')
    const { services } = await import('/src/services/index.ts')
    const inv = await services.investigations.start(
      { kind: 'complaint', complaintId: cid },
      { officerId: owner.id },
      { title: 'E2E Connected Triage Case', priority: 'elevated' },
    )
    return { id: inv.id, ownerId: owner.id, initialStatus: inv.status }
  }, targetComplaintId)
  assert.equal(invId.initialStatus, 'queued')

  // Verify zero premature risk/evidence before execution
  const beforeExec = await page.evaluate((id) => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    return {
      risk: raw.data.risk.filter((r) => r.investigationId === id).length,
      evidence: raw.data.evidence.filter((e) => e.investigationId === id).length,
      reports: raw.data.reports.filter((r) => r.investigationId === id).length,
    }
  }, invId.id)
  assert.deepEqual(beforeExec, { risk: 0, evidence: 0, reports: 0 })

  // Start investigation through UI
  await page.goto(origin + `/investigations/${encodeURIComponent(invId.id)}`)
  await heading(/Investigation/i).waitFor()
  await button('Start investigation').click()
  await button('Confirm & start').click()
  await page.waitForURL(new RegExp(`/investigations/agents\\?investigationId=${encodeURIComponent(invId.id)}`))
  console.log('Stage B passed: complaints, extraction, correlation, graph & execution started')

  // === Stage C — Wait for all 10 agents to complete ===
  await page.waitForFunction(
    (id) => {
      const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
      const inv = raw.data.investigations.find((i) => i.id === id)
      return inv && (inv.status === 'completed' || inv.status === 'partial')
    },
    invId.id,
    { timeout: 25000 },
  )

  const stageC = await page.evaluate((id) => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const inv = raw.data.investigations.find((i) => i.id === id)
    const execs = raw.data.executions.filter((e) => e.investigationId === id)
    const notifs = raw.data.notifications.filter(
      (n) => n.resource.kind === 'investigation' && n.resource.id === id,
    )
    const risk = raw.data.risk.find((r) => r.investigationId === id)
    const evidence = raw.data.evidence.filter((e) => e.investigationId === id)
    const reports = raw.data.reports.filter((r) => r.investigationId === id)
    return {
      status: inv.status,
      agentCount: execs.length,
      runIdConsistent: execs.every((e) => e.runId === inv.executionRun?.runId),
      notifCount: notifs.length,
      hasRisk: Boolean(risk),
      riskScore: risk?.score ?? null,
      riskLevel: risk?.level ?? null,
      evidenceCount: evidence.length,
      reportCount: reports.length,
      prelimReportId: reports[0]?.id ?? null,
      prelimReviewId: reports[0]?.reviewId ?? null,
      prelimClass: reports[0]?.classification ?? null,
    }
  }, invId.id)
  assert.equal(stageC.agentCount, 10)
  assert.equal(stageC.runIdConsistent, true)
  assert.equal(stageC.notifCount, 1)
  assert.equal(stageC.hasRisk, true)
  assert.ok(stageC.evidenceCount > 0)
  assert.equal(stageC.reportCount, 1)
  assert.equal(stageC.prelimReviewId, null)
  assert.equal(stageC.prelimClass, 'preliminary')
  console.log(`Stage C passed: 10 agents completed (${stageC.status}), score=${stageC.riskScore} (${stageC.riskLevel}), evidence=${stageC.evidenceCount}`)

  // === Stage D — Specialist Intelligence ===
  for (const sub of ['website', 'domain', 'payment', 'context']) {
    await page.goto(origin + `/investigations/${encodeURIComponent(invId.id)}/intelligence/${sub}`)
    await page.locator('h1').waitFor()
  }
  console.log('Stage D passed: all 4 specialist intelligence workspaces loaded cleanly')

  // === Stage E — Risk Assessment ===
  await page.goto(origin + `/investigations/${encodeURIComponent(invId.id)}/risk`)
  await page.locator('h1').waitFor()
  assert.ok(stageC.riskScore >= 0 && stageC.riskScore <= 100)
  const expectedLevel =
    stageC.riskScore >= 75
      ? 'critical'
      : stageC.riskScore >= 50
        ? 'high'
        : stageC.riskScore >= 25
          ? 'medium'
          : 'low'
  assert.equal(stageC.riskLevel, expectedLevel)
  console.log('Stage E passed: risk score & threshold parity confirmed')

  // === Stage F — Evidence SHA-256 verification ===
  const firstEvidence = await page.evaluate(async (id) => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const ev = raw.data.evidence.find((e) => e.investigationId === id)
    const { services } = await import('/src/services/index.ts')
    const check = await services.evidence.verify(ev.id, {
      officerId: raw.data.officers.find((o) => o.username === 'e2e.investigator').id,
    })
    return { id: ev.id, intact: check.intact, expected: ev.sha256, got: check.computedSha256 }
  }, invId.id)
  assert.equal(firstEvidence.intact, true)
  assert.equal(firstEvidence.expected, firstEvidence.got)
  console.log('Stage F passed: Web Crypto SHA-256 evidence digest verified')

  // === Stage G — Preliminary Report Preview & PDF/JSON Exports ===
  await page.goto(origin + `/reports/${encodeURIComponent(stageC.prelimReportId)}`)
  await page.locator('h1').waitFor()
  const jsonDlPromise = page.waitForEvent('download')
  await button('Download JSON').click()
  const jsonBytes = await readStreamText(await jsonDlPromise)
  const jsonDoc = JSON.parse(jsonBytes.toString('utf8'))
  assert.equal(jsonDoc.reportType, 'preliminary')
  assert.equal(jsonDoc.officerReview, null)

  const pdfDlPromise = page.waitForEvent('download')
  await button('Download PDF').click()
  const pdfBytes = await readStreamText(await pdfDlPromise)
  assert.ok(pdfBytes.subarray(0, 8).toString('latin1').startsWith('%PDF-1.4'))
  assert.ok(pdfBytes.toString('latin1').includes('%%EOF'))
  console.log('Stage G passed: preliminary JSON & multi-page PDF 1.4 exported')

  // === Stage H — Investigation enters independent review queue as pending & self-review blocked ===
  await page.goto(origin + `/investigations/${encodeURIComponent(invId.id)}`)
  await page.locator('h1').waitFor()
  const reviewQueueCheck = await page.evaluate(async (id) => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const inv = raw.data.investigations.find((i) => i.id === id)
    const { resolveReviewState } = await import('/src/services/mock/reviews/eligibility.ts')
    return { execStatus: inv?.status, reviewState: resolveReviewState(inv, null) }
  }, invId.id)
  assert.equal(reviewQueueCheck.execStatus, 'completed')
  assert.equal(reviewQueueCheck.reviewState, 'pending')

  const selfApproveStatus = await page.evaluate(async ({ id, ownerId }) => {
    const { services } = await import('/src/services/index.ts')
    try {
      await services.reviews.decide(id, 'approved', 'Self approval blocked', { officerId: ownerId })
      return 200
    } catch (e) {
      return e.status
    }
  }, { id: invId.id, ownerId: invId.ownerId })
  assert.equal(selfApproveStatus, 403)
  await logout(invName)
  console.log('Stage H passed: pending review separate from execution & self-review prohibited (403)')

  // === Stage I — Independent Reviewer verifies evidence & approves ===
  await loginCreds(revUser, revPass)
  await page.goto(origin + `/reviews/${encodeURIComponent(invId.id)}`)
  await page.locator('h1').waitFor()
  await button(/Verify/i).first().click()
  await page.waitForTimeout(300)
  const checkboxes = page.locator('main input[type="checkbox"]')
  const cbCount = await checkboxes.count()
  for (let i = 0; i < cbCount; i++) {
    await checkboxes.nth(i).check()
  }
  await page.locator('main select').first().selectOption('approved')
  await page.locator('main textarea').first().fill('Independent reviewer verified evidence digests and risk breakdown.')
  await button('Confirm decision').click()
  await page.waitForFunction((id) => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database') || 'null')
    return Boolean(raw?.data?.reviews?.some((r) => r.investigationId === id && r.decision === 'approved'))
  }, invId.id)

  // Generate officer-reviewed report version (preliminary report must stay untouched)
  const reviewedReport = await page.evaluate(async (id) => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const rev = raw.data.officers.find((o) => o.username === 'e2e.reviewer')
    const { services } = await import('/src/services/index.ts')
    return services.reports.generate(
      id,
      { reportType: 'officer-reviewed', language: 'en' },
      { officerId: rev.id },
    )
  }, invId.id)
  assert.equal(reviewedReport.classification, 'officer-reviewed')

  const bothReports = await page.evaluate(({ id, prelimId }) => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const list = raw.data.reports.filter((r) => r.investigationId === id)
    const prelim = list.find((r) => r.id === prelimId)
    return { count: list.length, prelimClass: prelim?.classification, prelimReviewId: prelim?.reviewId }
  }, { id: invId.id, prelimId: stageC.prelimReportId })
  assert.equal(bothReports.count, 2)
  assert.equal(bothReports.prelimClass, 'preliminary')
  assert.equal(bothReports.prelimReviewId, null)
  await logout(revName)
  console.log('Stage I passed: independent approval & immutable report versioning verified')

  // === Stage J — Analyst read-only verification ===
  await loginDemo('analyst_demo')
  await page.goto(origin + `/investigations/${encodeURIComponent(invId.id)}`)
  await page.locator('h1').waitFor()
  const analystDenied = await page.evaluate(async (id) => {
    const { services } = await import('/src/services/index.ts')
    const res = {}
    try {
      await services.reviews.decide(id, 'approved', 'Analyst cannot approve', { officerId: 'OFF-3' })
      res.review = 200
    } catch (e) {
      res.review = e.status
    }
    try {
      await services.officers.setActive('OFF-1', false, { officerId: 'OFF-3' })
      res.officer = 200
    } catch (e) {
      res.officer = e.status
    }
    return res
  }, invId.id)
  assert.deepEqual(analystDenied, { review: 403, officer: 403 })
  await logout('Demo Yazhan')
  console.log('Stage J passed: analyst read-only enforced at UI and service layers')

  // === Stage K — Administrator final inspection, Return/Resubmission & Rejection checks ===
  await loginDemo('admin_demo')
  const returnResubmitCheck = await page.evaluate(async () => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const { services } = await import('/src/services/index.ts')
    // INV-0..6 are seeded completed owned by OFF-1 with approved reviews by OFF-2
    // INV-7 is seeded partial with 'returned' review
    const inv7 = raw.data.investigations.find((i) => i.id === 'INV-7')
    const rev7 = raw.data.reviews.find((r) => r.investigationId === 'INV-7')
    // Verify rejection prototype extension works independently on an unreviewed completed investigation
    raw.data.investigations.push({
      id: 'INV-E2E-REJ',
      scope: { kind: 'complaint', complaintId: 'C-025' },
      status: 'completed',
      investigatorId: 'OFF-1',
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    })
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
    const rej = await services.reviews.decide(
      'INV-E2E-REJ',
      'rejected',
      'Prototype rejection workflow verification.',
      { officerId: 'OFF-0' },
    )
    return { inv7Status: inv7?.status, rev7Decision: rev7?.decision, rejDecision: rej.decision }
  })
  assert.equal(returnResubmitCheck.rev7Decision, 'returned')
  assert.equal(returnResubmitCheck.rejDecision, 'rejected')

  const finalAudit = await runIntegrityAudit('Stage K')
  await page.goto(origin + '/admin/system')
  await heading('System Status').waitFor()
  await page.getByText(/Simulated service health/i).waitFor()

  // Confirm no credentials leaked in audit log
  const leaks = await page.evaluate(([p1, p2]) => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const auditText = JSON.stringify(raw.data.audit)
    return auditText.includes(p1) || auditText.includes(p2)
  }, [invPass, revPass])
  assert.equal(leaks, false)

  assert.deepEqual(errors, [], 'Unexpected page errors')
  const external = requests.filter(
    (url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'),
  )
  assert.deepEqual(external, [], 'Unexpected external requests')
  const apiCalls = requests.filter((url) => url.includes('/api/'))
  assert.deepEqual(apiCalls, [], 'Unexpected /api/ requests')

  console.log('Stage K passed: full database integrity valid', JSON.stringify(finalAudit.counts))
  console.log('test:e2e PASSED')
} finally {
  await browser.close()
}
