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

  await page.goto(origin + '/login')
  await heading('Officer sign-in').waitFor()
  await page.evaluate(() => localStorage.setItem('tnci.mock.executionSpeed', 'fast'))
  await button(/investigator_demo/).click()
  await button('Sign in').click()
  await heading('Dashboard').waitFor()

  // 1. Unit-level parity verification of backend/app/agents/risk.py rules
  const engineChecks = await page.evaluate(async () => {
    const { classifyRiskScore, BACKEND_RISK_WEIGHTS } = await import(
      '/src/services/mock/risk/configuration.ts'
    )
    const { computeRiskAssessment } = await import('/src/services/mock/risk/scoring.ts')

    // Threshold boundaries: 24=low, 25=medium, 49=medium, 50=high, 74=high, 75=critical, 100=critical
    const boundaries = [
      classifyRiskScore(0),
      classifyRiskScore(24),
      classifyRiskScore(25),
      classifyRiskScore(49),
      classifyRiskScore(50),
      classifyRiskScore(74),
      classifyRiskScore(75),
      classifyRiskScore(100),
    ]

    // Deduplication: shared_payment (25) suppresses correlation shared_indicator (15)!
    const dedup = computeRiskAssessment({
      investigationId: 'U1',
      runId: 'R1',
      createdAt: '2026-12-27T10:00:00.000Z',
      findingId: 'F1',
      specialistResults: [
        {
          id: 'S-PAY',
          investigationId: 'U1',
          runId: 'R1',
          agent: 'payment',
          availability: 'available',
          analysisMode: 'deterministic',
          fallbackReason: null,
          analyzedAt: '2026-12-27T10:00:00.000Z',
          sourceCount: 1,
          observationCount: 0,
          limitations: [],
          observations: [],
          payment: {
            identifiers: [],
            keywords: [],
            uriCount: 0,
            flags: ['shared_payment', 'advance_fee', 'shared_payment', 'unknown_flag'],
            sharedHandles: [],
            accountVerified: null,
            unknown: [],
            limitations: [],
          },
        },
      ],
      hasCorrelationLinks: true,
      complaints: [
        {
          id: 'C1',
          reference: 'R1',
          description: 'Please share OTP immediately',
          category: 'banking',
          source: 'synthetic',
          status: 'extracted',
          district: 'Chennai',
          language: 'en',
          createdAt: '2026-12-27T09:00:00.000Z',
        },
      ],
    })

    // Zero flags assessment
    const zero = computeRiskAssessment({
      investigationId: 'U2',
      runId: 'R2',
      createdAt: '2026-12-27T10:00:00.000Z',
      findingId: 'F2',
      specialistResults: [],
      hasCorrelationLinks: false,
      complaints: [],
    })

    // Cap check (>100 raw score capped to 100)
    const capped = computeRiskAssessment({
      investigationId: 'U3',
      runId: 'R3',
      createdAt: '2026-12-27T10:00:00.000Z',
      findingId: 'F3',
      specialistResults: [
        {
          id: 'S-WEB',
          investigationId: 'U3',
          runId: 'R3',
          agent: 'website',
          availability: 'available',
          analysisMode: 'deterministic',
          fallbackReason: null,
          analyzedAt: '2026-12-27T10:00:00.000Z',
          sourceCount: 1,
          observationCount: 0,
          limitations: [],
          observations: [],
          website: [
            {
              targetId: 'T1',
              indicatorId: 'I1',
              url: 'http://x.example',
              normalizedUrl: 'http://x.example/',
              host: 'x.example',
              https: false,
              tlsVerified: null,
              fixtureId: null,
              fixtureAvailable: false,
              htmlLength: null,
              htmlSha256: null,
              htmlExcerpt: null,
              pageTitle: null,
              documentLanguage: null,
              metadata: {},
              forms: [],
              formCount: 0,
              externalReferences: [],
              redirectIndicators: [],
              keywords: [],
              flags: [
                'userinfo',
                'external_action',
                'ip_host',
                'punycode',
                'script_redirect_hint',
                'url_keywords',
                'http_only',
                'deep_host',
                'meta_refresh',
                'encoded',
                'long_url',
              ],
              unknown: [],
              limitations: [],
              observations: [],
              provenance: {
                sourceType: 'indicator',
                sourceId: 'I1',
                fixtureId: null,
                investigationId: 'U3',
                agent: 'website',
                runId: 'R3',
                analysisMethod: 'deterministic_rule',
                analyzedAt: '2026-12-27T10:00:00.000Z',
                complaintIds: [],
                indicatorIds: ['I1'],
                synthetic: true,
              },
            },
          ],
        },
        {
          id: 'S-DOM',
          investigationId: 'U3',
          runId: 'R3',
          agent: 'domain',
          availability: 'available',
          analysisMode: 'deterministic',
          fallbackReason: null,
          analyzedAt: '2026-12-27T10:00:00.000Z',
          sourceCount: 1,
          observationCount: 0,
          limitations: [],
          observations: [],
          domain: {
            targets: [
              {
                targetId: 'D1',
                indicatorId: 'I2',
                host: 'x.example',
                parentEstimate: 'x.example',
                subdomain: null,
                fixtureId: null,
                fixtureAvailable: false,
                registrar: null,
                registrationDate: null,
                expirationDate: null,
                ageDays: 5,
                ageVerified: true,
                nameservers: [],
                addresses: {},
                aliases: [],
                dnsRecords: [],
                asn: null,
                hosting: null,
                tls: { available: false, issuer: null, subject: null, validFrom: null, validTo: null, verified: null },
                flags: ['recent_registration'],
                unknown: [],
                limitations: [],
                relatedComplaintIds: [],
                observations: [],
                provenance: {
                  sourceType: 'indicator',
                  sourceId: 'I2',
                  fixtureId: null,
                  investigationId: 'U3',
                  agent: 'domain',
                  runId: 'R3',
                  analysisMethod: 'deterministic_rule',
                  analyzedAt: '2026-12-27T10:00:00.000Z',
                  complaintIds: [],
                  indicatorIds: ['I2'],
                  synthetic: true,
                },
              },
            ],
            sharedInfrastructure: [],
          },
        },
      ],
      hasCorrelationLinks: false,
      complaints: [],
    })

    return {
      weightCount: Object.keys(BACKEND_RISK_WEIGHTS).length,
      boundaries,
      dedupScore: dedup.assessment.score,
      dedupSuperseded: dedup.deduplicatedFlags.some((f) => f.includes('superseded')),
      dedupLevel: dedup.assessment.level,
      zeroScore: zero.assessment.score,
      zeroLevel: zero.assessment.level,
      cappedRaw: capped.rawScore,
      cappedFinal: capped.assessment.score,
      cappedFlag: capped.capped,
    }
  })

  assert.equal(engineChecks.weightCount, 18)
  assert.deepEqual(engineChecks.boundaries, [
    'low',
    'low',
    'medium',
    'medium',
    'high',
    'high',
    'critical',
    'critical',
  ])
  // shared_payment(25) + advance_fee(18) + urgency(8) + credential_request(20) = 71 (high); shared_indicator suppressed!
  assert.equal(engineChecks.dedupScore, 71)
  assert.equal(engineChecks.dedupSuperseded, true)
  assert.equal(engineChecks.dedupLevel, 'high')
  assert.equal(engineChecks.zeroScore, 0)
  assert.equal(engineChecks.zeroLevel, 'low')
  assert.equal(engineChecks.cappedRaw, 104)
  assert.equal(engineChecks.cappedFinal, 100)
  assert.equal(engineChecks.cappedFlag, true)

  // 2. Risk Repository UI
  await page.goto(origin + '/investigations/risk')
  await heading('Risk Assessment').waitFor()
  await page.getByText(/Provisional review priority only/).waitFor()
  await axe('Risk repository light')

  // Filter by level
  await page.getByLabel('Risk level').selectOption('critical')
  await page.getByRole('button', { name: 'Clear filters' }).click()

  // 3. Historical risk detail (INV-0)
  await page.goto(origin + '/investigations/INV-0/risk')
  await heading('Risk Assessment Details').waitFor()
  await page.getByText(/Historical seeded assessment/).waitFor()
  await axe('Risk detail historical light')

  // 4. Execute INV-11 and inspect live explainable risk assessment
  await page.goto(origin + '/investigations/INV-11')
  await heading('INV-11').waitFor()
  await button('Start investigation').click()
  await button('Confirm & start').click()
  await page.waitForFunction(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    return db.investigations.find((i) => i.id === 'INV-11')?.status === 'completed'
  })

  await page.goto(origin + '/investigations/INV-11/risk')
  await heading('Risk Assessment Details').waitFor()
  await page.getByText('mvp-1-backend-parity').waitFor()
  await page.getByText('Dimension breakdown').waitFor()
  await page.getByText('Applied backend risk policy (read-only)').waitFor()
  await axe('Risk detail computed light')

  // 5. Dark mode & Tamil enlarged (115%) + 6 responsive widths
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark'
  })
  await axe('Risk detail dark')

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
  await page.goto(origin + '/investigations/risk')
  await heading('இடர் மதிப்பீடு').waitFor()
  await axe('Risk repository Tamil enlarged')

  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    assert.ok(overflow <= 2, `Horizontal overflow ${overflow}px at width ${width}`)
  }

  assert.deepEqual(errors, [], 'Page errors detected')
  assert.deepEqual(
    requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:')),
    [],
    'External requests detected',
  )
  assert.deepEqual(
    requests.filter((u) => u.includes('/api/')),
    [],
    'Backend API requests detected',
  )

  console.log('PASS: all Phase 4.13 risk assessment parity, explainability and a11y checks passed!')
} finally {
  await browser.close()
}
