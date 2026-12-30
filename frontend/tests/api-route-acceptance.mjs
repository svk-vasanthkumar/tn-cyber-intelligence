import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

/**
 * Exhaustive Phase 5.8 route-by-role matrix (P58-07) and invalid identifier /
 * query parameter verification (P58-08) in API mode.
 *
 * Uses controlled actual-contract HTTP fixtures via Vite dev server.
 * Real FastAPI authorization and upload tests remain in test:api-administration-live.
 */

const ROLES = ['administrator', 'investigator', 'reviewer', 'analyst']
const FIXTURE_PASS = 'SyntheticPass#2026'
const VALID_UID = '11111111-1111-4111-8111-111111111111'
const QUEUED_UID = '22222222-2222-4222-8222-222222222222'
const MISSING_UID = '00000000-0000-4000-8000-000000000000'
const MALFORMED_UID = 'bad!uid'
const VALID_COMPLAINT_ID = 1
const MISSING_COMPLAINT_ID = 999999
const VALID_CLUSTER_ID = 'CLU-FIX-001'
const VALID_EVIDENCE_ID = 'c'.repeat(32)
const MISSING_EVIDENCE_ID = 'd'.repeat(32)
const VALID_AUDIT_ID = 42
const VALID_OFFICER_ID = 'OFF-1'

const encodeIndicatorKey = (type, value) => {
  const b64 = Buffer.from(JSON.stringify([type, value]), 'utf8').toString('base64')
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const VALID_IND_VALUE = 'https://fixture-phish.example/login'
const VALID_IND_KEY = encodeIndicatorKey('url', VALID_IND_VALUE)
const MISSING_IND_KEY = encodeIndicatorKey('url', 'https://missing.example/none')

const SAMPLE_BYTES = Buffer.from('{"artifact":"phase58-route-fixture"}\n', 'utf8')
const SAMPLE_SHA256 = createHash('sha256').update(SAMPLE_BYTES).digest('hex')
const NOW = '2026-12-28T08:00:00Z'

const ROLE_PERMISSION = {
  read: ROLES,
  investigate: ['administrator', 'investigator'],
  review: ['administrator', 'reviewer'],
  administer: ['administrator'],
}

// Complete inventory of all 49 registered route entries in frontend/src/routes/index.tsx.
const ROUTE_INVENTORY = [
  // Public routes (2)
  { pattern: '/design-system', path: '/design-system', auth: 'public', permission: 'none', expectedHeading: /design system|foundation/i, marker: 'Foundation' },
  { pattern: '/connection', path: '/connection', auth: 'public', permission: 'none', expectedHeading: /connectivity|connection/i, marker: 'healthy' },

  // Guest-only routes (2)
  { pattern: '/login', path: '/login', auth: 'guest', permission: 'none', expectedHeading: /officer sign-in/i, marker: 'Connected to live officer authentication' },
  { pattern: '/session-expired', path: '/session-expired', auth: 'guest', permission: 'none', expectedHeading: /session expired/i },

  // Index redirect (1)
  { pattern: '/', path: '/', auth: 'authenticated', permission: 'read', redirectTo: '/dashboard', expectedHeading: /^Dashboard$/i, marker: 'Last successful refresh' },

  // Navigation module routes (19)
  { pattern: '/dashboard', path: '/dashboard', auth: 'authenticated', permission: 'read', expectedHeading: /^Dashboard$/i, marker: 'Last successful refresh' },
  { pattern: '/complaints', path: '/complaints', auth: 'authenticated', permission: 'read', expectedHeading: /All Complaints/i, marker: 'CMP-FIX-001' },
  { pattern: '/complaints/new', path: '/complaints/new', auth: 'authenticated', permission: 'investigate', expectedHeading: /New Complaint/i },
  { pattern: '/complaints/import', path: '/complaints/import', auth: 'authenticated', permission: 'investigate', expectedHeading: /Bulk Import/i },
  { pattern: '/intelligence/indicators', path: '/intelligence/indicators', auth: 'authenticated', permission: 'read', expectedHeading: /Digital Indicators/i, marker: 'fixture-phish[.]example' },
  { pattern: '/intelligence/correlation', path: '/intelligence/correlation', auth: 'authenticated', permission: 'read', expectedHeading: /Correlation Clusters/i, marker: 'fixture-phish[.]example' },
  { pattern: '/intelligence/graph', path: '/intelligence/graph', auth: 'authenticated', permission: 'read', expectedHeading: /Relationship Graph/i, marker: 'CMP-FIX-001' },
  { pattern: '/investigations', path: '/investigations', auth: 'authenticated', permission: 'read', expectedHeading: /Investigations/i, marker: VALID_UID.slice(0, 10) },
  { pattern: '/investigations/new', path: '/investigations/new', auth: 'authenticated', permission: 'investigate', expectedHeading: /New Investigation/i, marker: 'CMP-FIX-001', markerAttached: true },
  { pattern: '/investigations/agents', path: `/investigations/agents?id=${VALID_UID}`, auth: 'authenticated', permission: 'read', expectedHeading: /AI Agent Monitor/i, marker: 'complaint' },
  { pattern: '/investigations/risk', path: '/investigations/risk', auth: 'authenticated', permission: 'read', expectedHeading: /Risk Assessment/i, marker: VALID_UID.slice(0, 10) },
  { pattern: '/evidence', path: `/evidence?caseId=${VALID_UID}`, auth: 'authenticated', permission: 'read', expectedHeading: /Evidence Repository/i, marker: 'Saved evidence files' },
  { pattern: '/reviews', path: '/reviews', auth: 'authenticated', permission: 'review', expectedHeading: /Officer Review Queue/i, marker: VALID_UID.slice(0, 12) },
  { pattern: '/reports', path: '/reports', auth: 'authenticated', permission: 'read', expectedHeading: /Investigation Reports/i, marker: VALID_UID.slice(0, 12) },
  { pattern: '/admin/officers', path: '/admin/officers', auth: 'authenticated', permission: 'administer', expectedHeading: /Officer Management/i, marker: 'Create Officer' },
  { pattern: '/admin/audit', path: '/admin/audit', auth: 'authenticated', permission: 'administer', expectedHeading: /Audit Logs/i, marker: 'evidence_added' },
  { pattern: '/admin/system', path: '/admin/system', auth: 'authenticated', permission: 'administer', expectedHeading: /System Status/i, marker: 'connected' },
  { pattern: '/settings', path: '/settings', auth: 'authenticated', permission: 'read', expectedHeading: /^Settings$/i },
  { pattern: '/help', path: '/help', auth: 'authenticated', permission: 'read', expectedHeading: /Help and Documentation/i },

  // Additional explicit & parameterized routes (25)
  { pattern: '/complaints/:complaintId', path: `/complaints/${VALID_COMPLAINT_ID}`, auth: 'authenticated', permission: 'read', expectedHeading: /CMP-FIX-001/i, marker: 'Synthetic narrative' },
  { pattern: '/complaints/:complaintId/edit', path: `/complaints/${VALID_COMPLAINT_ID}/edit`, auth: 'authenticated', permission: 'investigate', expectedHeading: /edit complaint/i, marker: /read-only/i },
  { pattern: '/intelligence/indicators/:indicatorId', path: `/intelligence/indicators/${encodeURIComponent(VALID_IND_KEY)}`, auth: 'authenticated', permission: 'read', expectedHeading: /indicator/i, marker: 'fixture-phish[.]example' },
  { pattern: '/intelligence/correlation/:clusterId', path: `/intelligence/correlation/${VALID_CLUSTER_ID}`, auth: 'authenticated', permission: 'read', expectedHeading: /CLU-FIX-001/i, marker: 'fixture-phish[.]example' },
  { pattern: '/investigations/:investigationId', path: `/investigations/${VALID_UID}`, auth: 'authenticated', permission: 'read', expectedHeading: new RegExp(VALID_UID.slice(0, 8), 'i'), marker: 'Overview' },
  { pattern: '/investigations/:investigationId/intelligence', path: `/investigations/${VALID_UID}/intelligence`, auth: 'authenticated', permission: 'read', expectedHeading: /intelligence/i, marker: /website/i },
  { pattern: '/investigations/:investigationId/intelligence/website', path: `/investigations/${VALID_UID}/intelligence/website`, auth: 'authenticated', permission: 'read', expectedHeading: /website/i, marker: 'fixture-phish[.]example' },
  { pattern: '/investigations/:investigationId/intelligence/domain', path: `/investigations/${VALID_UID}/intelligence/domain`, auth: 'authenticated', permission: 'read', expectedHeading: /domain/i, marker: 'fixture-phish[.]example' },
  { pattern: '/investigations/:investigationId/intelligence/payment', path: `/investigations/${VALID_UID}/intelligence/payment`, auth: 'authenticated', permission: 'read', expectedHeading: /payment/i, marker: 'fixture@upi' },
  { pattern: '/investigations/:investigationId/intelligence/context', path: `/investigations/${VALID_UID}/intelligence/context`, auth: 'authenticated', permission: 'read', expectedHeading: /context/i, marker: 'Fixture context summary' },
  { pattern: '/investigations/:investigationId/risk', path: `/investigations/${VALID_UID}/risk`, auth: 'authenticated', permission: 'read', expectedHeading: /risk/i, marker: '42 / 100' },
  { pattern: '/evidence/integrity', path: `/evidence/integrity?caseId=${VALID_UID}`, auth: 'authenticated', permission: 'read', expectedHeading: /integrity/i, marker: VALID_EVIDENCE_ID.slice(0, 12) },
  { pattern: '/evidence/:evidenceId', path: `/evidence/${VALID_EVIDENCE_ID}?caseId=${VALID_UID}`, auth: 'authenticated', permission: 'read', expectedHeading: /evidence/i, marker: SAMPLE_SHA256 },
  { pattern: '/reviews/history', path: '/reviews/history', auth: 'authenticated', permission: 'review', expectedHeading: /Review Status List/i, marker: VALID_UID.slice(0, 12) },
  { pattern: '/reviews/:investigationId', path: `/reviews/${VALID_UID}`, auth: 'authenticated', permission: 'review', expectedHeading: /Officer Review Decision/i, marker: VALID_UID },
  { pattern: '/reports/generate', path: '/reports/generate', auth: 'authenticated', permission: 'read', expectedHeading: /Retrieve Investigation Report/i, marker: VALID_UID.slice(0, 12), markerAttached: true },
  { pattern: '/reports/:reportId', path: `/reports/${VALID_UID}`, auth: 'authenticated', permission: 'read', expectedHeading: /Investigation Report/i, marker: 'Fixture report summary' },
  { pattern: '/admin/officers/new', path: '/admin/officers/new', auth: 'authenticated', permission: 'administer', expectedHeading: /Create Officer/i },
  { pattern: '/admin/permissions', path: '/admin/permissions', auth: 'authenticated', permission: 'administer', expectedHeading: /Role & Permission Matrix/i },
  { pattern: '/admin/officers/:officerId/edit', path: `/admin/officers/${VALID_OFFICER_ID}/edit`, auth: 'authenticated', permission: 'administer', expectedHeading: /Officer Management/i, marker: 'Create Officer' },
  { pattern: '/admin/officers/:officerId', path: `/admin/officers/${VALID_OFFICER_ID}`, auth: 'authenticated', permission: 'administer', expectedHeading: /Officer Management/i, marker: 'Create Officer' },
  { pattern: '/admin/audit/:eventId', path: `/admin/audit/${VALID_AUDIT_ID}`, auth: 'authenticated', permission: 'administer', expectedHeading: /Audit Event Details/i, marker: /direct links and refresh/i },
  { pattern: '/notifications', path: '/notifications', auth: 'authenticated', permission: 'capability-gate', expectedHeading: /Feature Unavailable/i, marker: /not available in the current connected deployment/i },
  { pattern: '/access-denied', path: '/access-denied', auth: 'authenticated', permission: 'access-denied', expectedHeading: /access denied/i },
  { pattern: '*', path: '/unknown-phase58-route', auth: 'authenticated', permission: 'not-found', expectedHeading: /page not found/i },
]

assert.equal(ROUTE_INVENTORY.length, 49, 'Route inventory must cover all 49 registered routes')

function buildFixtures() {
  const complaint = {
    id: VALID_COMPLAINT_ID,
    complaint_ref: 'CMP-FIX-001',
    description: `Synthetic narrative referencing ${VALID_IND_VALUE} and fixture@upi.`,
    source: 'manual',
    category: 'phishing',
    status: 'extracted',
    created_at: NOW,
  }
  const indicator = {
    id: 101,
    complaint_id: VALID_COMPLAINT_ID,
    indicator_type: 'url',
    value: VALID_IND_VALUE,
    normalized_value: VALID_IND_VALUE,
    extraction_method: 'regex',
    created_at: NOW,
  }
  const linkedComplaints = [
    { complaint_id: VALID_COMPLAINT_ID, complaint_ref: 'CMP-FIX-001' },
    { complaint_id: 2, complaint_ref: 'CMP-FIX-002' },
  ]
  const sharedItem = {
    indicator_type: 'url',
    normalized_value: VALID_IND_VALUE,
    complaint_count: 2,
    complaints: linkedComplaints,
    correlation_method: 'exact_match',
    review_status: 'unreviewed',
  }
  const investigation = {
    id: VALID_UID,
    complaint_id: VALID_COMPLAINT_ID,
    status: 'completed',
    review_status: 'pending',
    created_at: NOW,
    updated_at: NOW,
  }
  const queuedInvestigation = {
    id: QUEUED_UID,
    complaint_id: 2,
    status: 'queued',
    review_status: 'pending',
    created_at: NOW,
    updated_at: NOW,
  }
  const executions = [
    'complaint', 'indicators', 'correlation', 'website', 'domain',
    'payment', 'context', 'risk', 'evidence', 'report',
  ].map((name, index) => ({
    name,
    status: 'completed',
    attempts: 1,
    elapsed_ms: 12 + index,
    started_at: NOW,
  }))
  const resultsPayload = {
    complaint: { id: VALID_COMPLAINT_ID, description: complaint.description },
    indicators: [indicator],
    website: [{
      source: 'offline_fixture',
      url: VALID_IND_VALUE,
      normalized_url: VALID_IND_VALUE,
      host: 'fixture-phish.example',
      https: true,
      forms: 1,
      html_sha256: SAMPLE_SHA256,
      flags: ['login_form'],
      unknown: ['live_tls'],
    }],
    domain: [{
      source: 'offline_fixture',
      host: 'fixture-phish.example',
      parent_estimate: 'fixture-phish.example',
      age_days: 5,
      asn: 64500,
      hosting: 'Synthetic Hosting',
      nameservers: ['ns1.fixture-phish.example'],
      addresses: { '192.0.2.10': 'documentation' },
      flags: ['newly_registered'],
      unknown: ['live_dns'],
    }],
    payment: {
      source: 'offline_fixture',
      uri_count: 1,
      identifiers: { 'fixture@upi': 'upi' },
      wallet_checks: { upi_syntax: 'valid' },
      shared: ['fixture@upi'],
      flags: ['payment_request'],
      unknown: ['account_owner'],
    },
    context: {
      mode: 'fallback',
      model: 'deterministic',
      inference_ms: 4,
      fallback_reason: 'disabled',
      language_hint: 'en',
      suggestion: {
        category: 'phishing',
        summary: 'Fixture context summary for Phase 5.8 route verification.',
        flags: ['urgency_language'],
        indicators: [VALID_IND_VALUE],
      },
    },
    risk: {
      score: 42,
      level: 'Medium',
      dimensions: { website: 0, domain: 20, payment: 22, context: 0 },
      version: 'v1',
      interpretation: 'Fixture moderate priority.',
      coverage: ['website', 'domain', 'payment', 'context'],
      missing: [],
      contributions: [
        { dimension: 'domain', reason: 'newly_registered', points: 20, reference: 'fixture-phish.example' },
        { dimension: 'payment', reason: 'payment_request', points: 22, reference: 'fixture@upi' },
      ],
    },
    failed_agents: [],
    evidence_count: 1,
  }
  const evidenceItem = {
    id: VALID_EVIDENCE_ID,
    case_id: VALID_UID,
    kind: 'json',
    source: `investigation/${VALID_UID}/results`,
    size: SAMPLE_BYTES.length,
    digest: SAMPLE_SHA256,
    created_at: NOW,
  }
  const auditRow = {
    id: VALID_AUDIT_ID,
    actor: 'fixture.admin',
    action: 'evidence_added',
    target: VALID_EVIDENCE_ID,
    created_at: NOW,
  }
  const dashboardStats = {
    total_complaints: 2,
    pending: 0,
    processed: 2,
    total_indicators: 1,
    total_investigations: 2,
    active: 1,
    completed: 1,
    failed: 0,
    review_queue: 1,
    evidence_bytes: SAMPLE_BYTES.length,
    investigations: { completed: 1, queued: 1 },
    risk_levels: { Medium: 1 },
    indicator_types: { url: 1 },
    categories: { phishing: 2 },
    evidence_types: { json: 1 },
    agents: { completed: 10 },
    complaint_trend: { '2026-12-28': 2 },
    investigation_trend: { '2026-12-28': 2 },
    database: 'connected',
    ollama: { available: false, model: 'none', mode: 'fallback', reason: 'disabled' },
  }
  const reportPayload = {
    id: VALID_UID,
    status: 'completed',
    classification: 'preliminary',
    generated_utc: NOW,
    summary: 'Fixture report summary for Phase 5.8 route verification.',
    observed_submission: { complaint_ref: 'CMP-FIX-001' },
    extracted_indicators: [{ indicator_type: 'url', value: VALID_IND_VALUE }],
    offline_analysis: { website: 1, domain: 1 },
    automated_suggestions: { mode: 'fallback' },
    priority: { score: 42, level: 'Medium' },
    linked_groups: [{ cluster_id: VALID_CLUSTER_ID }],
    unknown: ['live_tls'],
    executions,
    evidence: [evidenceItem],
    officer_review: null,
  }
  return {
    complaint,
    indicator,
    sharedItem,
    investigation,
    queuedInvestigation,
    executions,
    resultsPayload,
    evidenceItem,
    auditRow,
    dashboardStats,
    reportPayload,
  }
}

const fx = buildFixtures()

function installFixtures(page, { force401Ref }) {
  return page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const p = url.pathname
    const method = req.method()
    const auth = req.headers().authorization || ''
    const json = (status, body) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

    if (p === '/api/v1/health') {
      return json(200, { status: 'healthy', project: 'TN Cyber Intelligence', version: '1.0.0', database: 'connected' })
    }
    if (p === '/api/v1/auth/login' && method === 'POST') {
      const body = JSON.parse(req.postData() || '{}')
      const match = ROLES.find((role) => body.username === `fixture.${role}` && body.password === FIXTURE_PASS)
      if (!match) return json(401, { detail: 'Invalid credentials' })
      return json(200, {
        access_token: `tok_${match}_phase58_fixture_12345`,
        token_type: 'bearer',
        expires_at: new Date(Date.now() + 60 * 60_000).toISOString(),
        role: match,
      })
    }
    if (p === '/api/v1/auth/logout' && method === 'POST') {
      return json(200, { revoked: true })
    }
    if (force401Ref.active) {
      return json(401, { detail: 'Token expired' })
    }
    if (!auth.startsWith('Bearer tok_')) {
      return json(401, { detail: 'Not authenticated' })
    }
    const role = auth.split('_')[1]

    if (p === '/api/v1/dashboard') return json(200, fx.dashboardStats)
    if (p === '/api/v1/dashboard/investigations') {
      const items = [fx.investigation, fx.queuedInvestigation]
      return json(200, { total: items.length, items })
    }
    if (p === '/api/v1/audit') {
      if (role !== 'administrator') return json(403, { detail: 'Forbidden' })
      return json(200, [fx.auditRow])
    }
    if (p === '/api/v1/complaints/' && method === 'GET') {
      return json(200, { total: 1, items: [fx.complaint] })
    }
    if (p === `/api/v1/complaints/${VALID_COMPLAINT_ID}`) {
      return json(200, fx.complaint)
    }
    if (p.startsWith('/api/v1/complaints/') && p.endsWith('/risk-history')) {
      const cid = Number(p.split('/')[4])
      if (cid === VALID_COMPLAINT_ID) {
        return json(200, [{
          investigation_id: VALID_UID,
          review_status: 'pending',
          created_at: NOW,
          priority: fx.resultsPayload.risk,
        }])
      }
      return json(404, { detail: 'Complaint not found' })
    }
    if (p.startsWith('/api/v1/complaints/')) {
      return json(404, { detail: 'Complaint not found' })
    }
    if (p === '/api/v1/indicators/') {
      return json(200, { total: 1, items: [fx.indicator] })
    }
    if (p === '/api/v1/correlation/shared-indicators') {
      return json(200, { total_correlations: 1, items: [fx.sharedItem] })
    }
    if (p === '/api/v1/correlation/clusters') {
      return json(200, {
        total_clusters: 1,
        items: [{
          cluster_id: VALID_CLUSTER_ID,
          complaint_count: 2,
          complaint_ids: [1, 2],
          shared_indicator_count: 1,
          shared_indicators: [fx.sharedItem],
          review_status: 'unreviewed',
        }],
      })
    }
    if (p === '/api/v1/correlation/graph') {
      return json(200, {
        total_nodes: 2,
        total_edges: 1,
        nodes: [
          { id: 'complaint-1', label: 'CMP-FIX-001', type: 'complaint' },
          { id: 'url-1', label: VALID_IND_VALUE, type: 'url' },
        ],
        edges: [{ source: 'complaint-1', target: 'url-1', relationship: 'contains' }],
      })
    }
    if (p === `/api/v1/investigations/${VALID_UID}`) return json(200, fx.investigation)
    if (p === `/api/v1/investigations/${QUEUED_UID}`) return json(200, fx.queuedInvestigation)
    if (p === `/api/v1/investigations/${VALID_UID}/agents`) return json(200, fx.executions)
    if (p === `/api/v1/investigations/${QUEUED_UID}/agents`) return json(200, [])
    if (p === `/api/v1/investigations/${VALID_UID}/results`) return json(200, fx.resultsPayload)
    if (p === `/api/v1/investigations/${QUEUED_UID}/results`) return json(409, { detail: 'Investigation incomplete' })
    if (p === `/api/v1/investigations/${VALID_UID}/evidence`) return json(200, [fx.evidenceItem])
    if (p === `/api/v1/investigations/${QUEUED_UID}/evidence`) return json(200, [])
    if (p === `/api/v1/investigations/${VALID_UID}/report`) return json(200, fx.reportPayload)
    if (p === `/api/v1/investigations/${QUEUED_UID}/report`) return json(409, { detail: 'Report unavailable until investigation completes' })
    if (p.startsWith('/api/v1/investigations/')) {
      return json(404, { detail: 'Investigation not found' })
    }
    if (p === `/api/v1/evidence/${VALID_EVIDENCE_ID}/verify`) return json(200, { intact: true })
    if (p === `/api/v1/evidence/${VALID_EVIDENCE_ID}/download`) {
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: SAMPLE_BYTES })
    }
    if (p === '/api/v1/auth/officers' && method === 'GET') {
      return json(200, {
        total: 1,
        active_admins: 1,
        items: [{ username: 'admin.fix', role: 'administrator', active: true, active_sessions: 1 }],
      })
    }
    if (p.startsWith('/api/v1/evidence/')) {
      return json(404, { detail: 'Evidence not found' })
    }
    return json(404, { detail: `Unhandled fixture endpoint: ${method} ${p}` })
  })
}

async function waitForSettled(page, timeoutMs = 6000) {
  await page.waitForFunction(
    () => !document.querySelector('[role="status"].loading, .spinner, .loading-spinner'),
    null,
    { timeout: timeoutMs },
  ).catch(() => {})
  await page.waitForTimeout(80)
}

async function spaNavigate(page, targetPath) {
  await page.evaluate((next) => {
    window.history.pushState({}, '', next)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, targetPath)
  await waitForSettled(page)
}

async function assertNoStorageLeak(page) {
  const check = await page.evaluate(() => ({
    mockDb: localStorage.getItem('tnci.mock.database'),
    local: JSON.stringify(localStorage),
    session: JSON.stringify(sessionStorage),
  }))
  assert.equal(check.mockDb, null, 'Mock DB must never be initialized in API mode')
  assert.equal(check.local.includes('phase58_fixture'), false, 'Bearer token must not leak to localStorage')
  assert.equal(check.session.includes('phase58_fixture'), false, 'Bearer token must not leak to sessionStorage')
}

async function main() {
  process.env.VITE_DATA_MODE = 'api'
  process.env.VITE_API_BASE_URL = '/api/v1'
  const vite = await createServer({
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, strictPort: true },
  })
  await vite.listen()
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`
  const browser = await chromium.launch({ channel: 'chrome' })

  const matrixResults = []
  const invalidResults = []
  const errors = []

  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await ctx.newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', (err) => errors.push(err.message))
    const force401Ref = { active: false }
    await installFixtures(page, { force401Ref })

    // --- 1. UNAUTHENTICATED DIRECT URL ENTRY (all 49 routes) ---
    for (const route of ROUTE_INVENTORY) {
      await page.goto(origin + route.path, { waitUntil: 'domcontentloaded' })
      await waitForSettled(page)
      let outcome = ''
      if (route.auth === 'public') {
        await page.getByRole('heading', { name: route.expectedHeading }).first().waitFor()
        outcome = 'public'
      } else if (route.auth === 'guest') {
        await page.getByRole('heading', { name: route.expectedHeading }).first().waitFor()
        outcome = 'guest-page'
      } else {
        await page.waitForURL('**/login')
        await page.getByRole('heading', { name: /officer sign-in/i }).waitFor()
        outcome = 'login-redirect'
      }
      matrixResults.push({ pattern: route.pattern, role: 'unauthenticated', outcome, ok: true })
    }
    await assertNoStorageLeak(page)
    console.log(`Unauthenticated pass: ${ROUTE_INVENTORY.length}/49 routes verified via direct URL entry.`)

    // --- 2. AUTHENTICATED ROLES (4 roles × 49 routes = 196 combinations) ---
    for (const role of ROLES) {
      await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' })
      await page.getByRole('textbox', { name: /username/i }).fill(`fixture.${role}`)
      await page.getByLabel('Password', { exact: true }).fill(FIXTURE_PASS)
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await page.waitForURL('**/dashboard')
      await page.getByRole('heading', { name: /^Dashboard$/i, level: 1 }).waitFor()

      for (const route of ROUTE_INVENTORY) {
        await spaNavigate(page, route.path)
        let outcome = ''

        if (route.auth === 'public') {
          await page.getByRole('heading', { name: route.expectedHeading }).first().waitFor()
          outcome = 'public'
        } else if (route.auth === 'guest') {
          await page.waitForURL('**/dashboard')
          await page.getByRole('heading', { name: /^Dashboard$/i, level: 1 }).waitFor()
          outcome = 'dashboard-redirect'
        } else if (route.permission === 'capability-gate') {
          await page.getByText(route.marker).first().waitFor()
          outcome = 'capability-gate'
        } else if (route.permission === 'access-denied') {
          await page.getByRole('heading', { name: /access denied/i }).first().waitFor()
          outcome = 'access-denied'
        } else if (route.permission === 'not-found') {
          await page.getByRole('heading', { name: /page not found/i }).first().waitFor()
          outcome = 'not-found'
        } else if (ROLE_PERMISSION[route.permission].includes(role)) {
          if (route.redirectTo) {
            await page.waitForURL(`**${route.redirectTo}`)
          }
          try {
            await page.getByRole('heading', { name: route.expectedHeading }).first().waitFor()
            if (route.marker) {
              await page.getByText(route.marker).first().waitFor(route.markerAttached ? { state: 'attached' } : undefined)
            }
          } catch (err) {
            const snippet = await page.locator('main').innerText().catch(() => '<no main>')
            throw new Error(`Role=${role} route=${route.pattern} (${route.path}) failed: ${err.message}\nMAIN:\n${snippet.slice(0, 600)}`, { cause: err })
          }
          outcome = route.redirectTo ? 'redirect-authorized' : 'authorized'
        } else {
          await page.getByRole('heading', { name: /access denied/i }).first().waitFor()
          outcome = 'access-denied'
        }

        matrixResults.push({ pattern: route.pattern, role, outcome, ok: true })
      }

      // Verify full browser refresh clears memory-only session and redirects to /login
      await spaNavigate(page, '/complaints/1')
      await page.getByRole('heading', { name: /CMP-FIX-001/i }).waitFor()
      await page.reload({ waitUntil: 'domcontentloaded' })
      await page.waitForURL('**/login')
      await page.getByRole('heading', { name: /officer sign-in/i }).waitFor()
      await assertNoStorageLeak(page)
      console.log(`Role pass (${role}): 49/49 routes + refresh-to-login verified.`)
    }

    // --- 3. P58-08 INVALID IDENTIFIER, QUERY PARAM & STALE-STATE VERIFICATION ---
    // Sign in as administrator so all 17 parameterized routes are reachable.
    await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' })
    await page.getByRole('textbox', { name: /username/i }).fill('fixture.administrator')
    await page.getByLabel('Password', { exact: true }).fill(FIXTURE_PASS)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL('**/dashboard')
    await page.getByRole('heading', { name: /^Dashboard$/i, level: 1 }).waitFor()

    const checkInvalid = async ({ name, primePath, staleText, path, expectText, expectLink }) => {
      if (primePath) {
        await spaNavigate(page, primePath)
        if (staleText) {
          await page.getByText(staleText).first().waitFor()
        }
      }
      await spaNavigate(page, path)
      await waitForSettled(page)
      if (expectText) {
        await page.getByText(expectText).first().waitFor()
      }
      if (staleText) {
        const leaked = await page.locator('main').getByText(staleText, { exact: false }).count()
        assert.equal(leaked, 0, `${name}: stale previous text leaked: ${staleText}`)
      }
      if (expectLink) {
        const linkCount = await page.locator(`a[href="${expectLink}"]`).count()
        assert.ok(linkCount > 0, `${name}: expected recovery link ${expectLink}`)
      }
      await assertNoStorageLeak(page)
      invalidResults.push({ name, path, ok: true })
    }

    // Complaints
    await checkInvalid({
      name: 'complaint malformed alpha',
      primePath: `/complaints/${VALID_COMPLAINT_ID}`,
      staleText: 'Synthetic narrative',
      path: '/complaints/abc',
      expectText: /not found|could not be found/i,
      expectLink: '/complaints',
    })
    await checkInvalid({
      name: 'complaint malformed negative',
      path: '/complaints/-1',
      expectText: /not found|could not be found/i,
      expectLink: '/complaints',
    })
    await checkInvalid({
      name: 'complaint malformed decimal',
      path: '/complaints/1.5',
      expectText: /not found|could not be found/i,
      expectLink: '/complaints',
    })
    await checkInvalid({
      name: 'complaint nonexistent id',
      primePath: `/complaints/${VALID_COMPLAINT_ID}`,
      staleText: 'Synthetic narrative',
      path: `/complaints/${MISSING_COMPLAINT_ID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/complaints',
    })
    await checkInvalid({
      name: 'complaint edit malformed',
      path: '/complaints/abc/edit',
      expectText: /read-only/i,
      expectLink: '/complaints',
    })
    await checkInvalid({
      name: 'complaint edit nonexistent',
      path: `/complaints/${MISSING_COMPLAINT_ID}/edit`,
      expectText: /read-only/i,
      expectLink: '/complaints',
    })

    // Indicators
    await checkInvalid({
      name: 'indicator malformed key',
      primePath: `/intelligence/indicators/${encodeURIComponent(VALID_IND_KEY)}`,
      staleText: 'fixture-phish[.]example',
      path: '/intelligence/indicators/not-base64!!!',
      expectText: /not found|could not be found/i,
      expectLink: '/intelligence/indicators',
    })
    await checkInvalid({
      name: 'indicator valid base64 wrong shape',
      path: `/intelligence/indicators/${encodeURIComponent(Buffer.from('{"bad":true}').toString('base64url'))}`,
      expectText: /not found|could not be found/i,
      expectLink: '/intelligence/indicators',
    })
    await checkInvalid({
      name: 'indicator nonexistent well-formed key',
      primePath: `/intelligence/indicators/${encodeURIComponent(VALID_IND_KEY)}`,
      staleText: 'fixture-phish[.]example',
      path: `/intelligence/indicators/${encodeURIComponent(MISSING_IND_KEY)}`,
      expectText: /no .*indicator|no .*found|empty/i,
      expectLink: '/intelligence/indicators',
    })

    // Correlation clusters
    await checkInvalid({
      name: 'cluster nonexistent id',
      primePath: `/intelligence/correlation/${VALID_CLUSTER_ID}`,
      staleText: 'fixture-phish[.]example',
      path: '/intelligence/correlation/CLUSTER-MISSING-999',
      expectText: /not found|could not be found/i,
      expectLink: '/intelligence/correlation',
    })
    await checkInvalid({
      name: 'cluster malformed id',
      path: '/intelligence/correlation/bad%20cluster!',
      expectText: /not found|could not be found/i,
      expectLink: '/intelligence/correlation',
    })

    // Investigations
    await checkInvalid({
      name: 'investigation malformed id',
      primePath: `/investigations/${VALID_UID}`,
      staleText: 'Fixture context summary',
      path: `/investigations/${MALFORMED_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/investigations',
    })
    await checkInvalid({
      name: 'investigation nonexistent uid',
      primePath: `/investigations/${VALID_UID}`,
      staleText: 'Fixture context summary',
      path: `/investigations/${MISSING_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/investigations',
    })
    await checkInvalid({
      name: 'investigation create invalid complaintId query',
      path: '/investigations/new?complaintId=invalid',
      expectText: /Select registered complaint/i,
      expectLink: '/investigations',
    })

    // Agent monitor
    await checkInvalid({
      name: 'agent monitor nonexistent id query',
      primePath: `/investigations/agents?id=${VALID_UID}`,
      staleText: '12 ms',
      path: `/investigations/agents?id=${MISSING_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/investigations',
    })
    await checkInvalid({
      name: 'agent monitor malformed id query',
      path: `/investigations/agents?id=${MALFORMED_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/investigations',
    })

    // Specialist intelligence
    await checkInvalid({
      name: 'specialists overview nonexistent uid',
      primePath: `/investigations/${VALID_UID}/intelligence`,
      staleText: '1 recorded item(s)',
      path: `/investigations/${MISSING_UID}/intelligence`,
      expectText: /not found|could not be found/i,
      expectLink: `/investigations/${encodeURIComponent(MISSING_UID)}`,
    })
    for (const kind of ['website', 'domain', 'payment', 'context']) {
      await checkInvalid({
        name: `specialist ${kind} nonexistent uid`,
        primePath: `/investigations/${VALID_UID}/intelligence/${kind}`,
        staleText: kind === 'payment' ? 'fixture@upi' : kind === 'context' ? 'Fixture context summary' : 'fixture-phish[.]example',
        path: `/investigations/${MISSING_UID}/intelligence/${kind}`,
        expectText: /not found|could not be found/i,
        expectLink: `/investigations/${encodeURIComponent(MISSING_UID)}/intelligence`,
      })
    }

    // Risk assessment
    await checkInvalid({
      name: 'risk detail nonexistent uid',
      primePath: `/investigations/${VALID_UID}/risk`,
      staleText: '42 / 100',
      path: `/investigations/${MISSING_UID}/risk`,
      expectText: /not found|could not be found/i,
      expectLink: '/investigations/risk',
    })
    await checkInvalid({
      name: 'risk detail malformed uid',
      path: `/investigations/${MALFORMED_UID}/risk`,
      expectText: /not found|could not be found/i,
      expectLink: '/investigations/risk',
    })

    // Evidence list, integrity, detail
    await checkInvalid({
      name: 'evidence list nonexistent caseId query',
      path: `/evidence?caseId=${MISSING_UID}`,
      expectText: /not found|could not be found/i,
    })
    await checkInvalid({
      name: 'evidence integrity nonexistent caseId query',
      path: `/evidence/integrity?caseId=${MISSING_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/evidence',
    })
    await checkInvalid({
      name: 'evidence detail missing caseId query',
      path: `/evidence/${VALID_EVIDENCE_ID}`,
      expectText: VALID_EVIDENCE_ID,
      expectLink: '/evidence',
    })
    assert.equal(await page.getByText(SAMPLE_SHA256).count(), 0, 'Evidence detail without caseId must not show digest')
    await checkInvalid({
      name: 'evidence detail invalid caseId association',
      path: `/evidence/${VALID_EVIDENCE_ID}?caseId=${MISSING_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: `/evidence?caseId=${encodeURIComponent(MISSING_UID)}`,
    })
    await checkInvalid({
      name: 'evidence detail malformed id',
      path: `/evidence/bad!ev?caseId=${VALID_UID}`,
      expectText: 'bad!ev',
      expectLink: `/evidence?caseId=${encodeURIComponent(VALID_UID)}`,
    })
    assert.equal(await page.getByText(SAMPLE_SHA256).count(), 0, 'Malformed evidence ID must not show valid digest')

    // Evidence client-side stale verify state check (record defect if found!)
    await spaNavigate(page, `/evidence/${VALID_EVIDENCE_ID}?caseId=${VALID_UID}`)
    await page.getByText(SAMPLE_SHA256).waitFor()
    await page.getByRole('button', { name: /verify on backend/i }).click()
    await page.getByText(/verification passed|intact/i).first().waitFor()
    await spaNavigate(page, `/evidence/${MISSING_EVIDENCE_ID}?caseId=${VALID_UID}`)
    await page.getByText(MISSING_EVIDENCE_ID).waitFor()
    const leakedVerifyCount = await page.getByText(/verification passed/i).count()
    invalidResults.push({
      name: 'evidence detail stale verify banner after client switch',
      path: `/evidence/${MISSING_EVIDENCE_ID}?caseId=${VALID_UID}`,
      ok: leakedVerifyCount === 0,
      note: leakedVerifyCount > 0 ? 'DEFECT: previous verification banner persisted across client-side evidenceId change' : 'Clean',
    })
    if (leakedVerifyCount > 0) {
      console.log('DETECTED DEFECT: ConnectedEvidenceDetailPage leaked previous verifyResult across evidenceId navigation.')
    }

    // Officer review
    await checkInvalid({
      name: 'review detail nonexistent uid',
      primePath: `/reviews/${VALID_UID}`,
      staleText: 'Fixture context summary',
      path: `/reviews/${MISSING_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/reviews',
    })
    await checkInvalid({
      name: 'review detail malformed uid',
      path: `/reviews/${MALFORMED_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/reviews',
    })

    // Reports
    await checkInvalid({
      name: 'report detail nonexistent uid',
      primePath: `/reports/${VALID_UID}`,
      staleText: 'Fixture report summary',
      path: `/reports/${MISSING_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/reports',
    })
    await checkInvalid({
      name: 'report detail malformed uid',
      path: `/reports/${MALFORMED_UID}`,
      expectText: /not found|could not be found/i,
      expectLink: '/reports',
    })
    await checkInvalid({
      name: 'report detail incomplete investigation 409',
      primePath: `/reports/${VALID_UID}`,
      staleText: 'Fixture report summary',
      path: `/reports/${QUEUED_UID}`,
      expectText: /cannot be exported|unavailable|conflict|not yet/i,
      expectLink: '/reports',
    })

    // Officer administration (unsupported detail/edit)
    await checkInvalid({
      name: 'officer detail nonexistent id',
      path: '/admin/officers/OFF-999999',
      expectText: /create officer/i,
      expectLink: '/admin/officers/new',
    })
    await checkInvalid({
      name: 'officer edit malformed id',
      path: '/admin/officers/bad!id/edit',
      expectText: /create officer/i,
      expectLink: '/admin/officers/new',
    })

    // Audit detail (direct URL, malformed, nonexistent)
    await checkInvalid({
      name: 'audit detail direct URL valid id',
      path: `/admin/audit/${VALID_AUDIT_ID}`,
      expectText: /direct links and refresh/i,
      expectLink: '/admin/audit',
    })
    await checkInvalid({
      name: 'audit detail malformed id',
      path: '/admin/audit/abc',
      expectText: /direct links and refresh/i,
      expectLink: '/admin/audit',
    })
    await checkInvalid({
      name: 'audit detail nonexistent id',
      path: '/admin/audit/999999',
      expectText: /direct links and refresh/i,
      expectLink: '/admin/audit',
    })

    // Capability gate & unknown routes
    await checkInvalid({
      name: 'unsupported capability route',
      path: '/notifications',
      expectText: /not available in the current connected deployment/i,
      expectLink: '/dashboard',
    })
    await checkInvalid({
      name: 'unknown deep route',
      path: '/complaints/1/nonexistent/deep',
      expectText: /page not found/i,
    })

    // Mid-session 401 expiry redirect check
    force401Ref.active = true
    await spaNavigate(page, '/complaints')
    await page.waitForURL('**/session-expired')
    await page.getByRole('heading', { name: /session expired/i }).waitFor()
    force401Ref.active = false

    assert.deepEqual(errors, [], `Uncaught JS page errors: ${errors.join('; ')}`)
    const failedInvalid = invalidResults.filter((r) => !r.ok)
    console.log(`ROUTE_MATRIX_SUMMARY: ${matrixResults.filter((r) => r.ok).length}/${matrixResults.length} passed`)
    console.log(`INVALID_ID_SUMMARY: ${invalidResults.filter((r) => r.ok).length}/${invalidResults.length} passed`)
    if (failedInvalid.length > 0) {
      console.log('FAILED_INVALID_SCENARIOS:', JSON.stringify(failedInvalid, null, 2))
      process.exitCode = 1
    } else {
      console.log('test:api-route-acceptance PASSED (controlled HTTP fixtures — real FastAPI tested in test:api-administration-live)')
    }
    await ctx.close()
  } finally {
    await browser.close()
    await vite.close()
  }
}

await main()
