import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({ logLevel: 'silent', server: { middlewareMode: true } })
const originalFetch = globalThis.fetch

try {
  const {
    createApiAuditService, createApiDashboardService, createApiOfficersService,
  } = await vite.ssrLoadModule('/src/services/http/adapter.ts')
  const config = {
    dataMode: 'api',
    apiBaseUrl: 'http://127.0.0.1:8100/api/v1',
    apiOrigin: 'http://127.0.0.1:8100',
    requestTimeoutMs: 5000,
  }
  let epoch = 1
  let invalidated = 0
  const tokens = {
    getToken: () => 'synthetic-bearer',
    getEpoch: () => epoch,
    onUnauthorized: () => { invalidated++ },
  }
  const officers = createApiOfficersService(config, tokens)
  const audit = createApiAuditService(config, tokens)
  const dashboard = createApiDashboardService(config, tokens)
  const input = { username: 'test.officer', password: 'synthetic passphrase', role: 'reviewer' }
  const event = { id: 2, actor: 'administrator', action: 'create_reviewer', target: input.username, created_at: '2026-12-28T12:00:00' }
  const aggregate = {
    total_complaints: 2, pending: 1, processed: 1, total_indicators: 4, indicator_types: { url: 4 },
    investigations: { partial: 1, completed: 1 }, active: 0, completed: 1, failed: 0, review_queue: 1,
    risk_levels: { High: 1 }, agents: { completed: 1 }, evidence_types: { results: 1 }, evidence_bytes: 5,
    categories: { Synthetic: 2 }, complaint_trend: { '2026-12-28': 2 }, investigation_trend: { '2026-12-28': 2 },
    database: 'connected', ollama: { model: 'local-model', available: false, mode: 'fallback', reason: null },
  }
  const response = (body, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json' },
  })

  globalThis.fetch = async (url, request) => {
    assert.equal(url, config.apiBaseUrl + '/auth/officers')
    assert.equal(request.method, 'POST')
    assert.equal(request.headers.get('Authorization'), 'Bearer synthetic-bearer')
    assert.deepEqual(JSON.parse(request.body), input)
    return response({ username: input.username, role: input.role }, 201)
  }
  assert.deepEqual(await officers.create({ ...input, rank: 'ignored' }), { username: input.username, role: input.role })
  globalThis.fetch = async () => response({ username: input.username, role: 'unknown' }, 201)
  await assert.rejects(officers.create(input), { kind: 'invalid_response' })
  for (const status of [401, 403, 404, 409, 422]) {
    let calls = 0
    globalThis.fetch = async () => {
      calls++
      return response({ detail: 'fixture error' }, status)
    }
    await assert.rejects(officers.create(input), { status })
    assert.equal(calls, 1)
  }
  assert.equal(invalidated, 1)

  globalThis.fetch = async (url, request) => {
    assert.equal(url, config.apiBaseUrl + '/audit?skip=50&limit=20')
    assert.equal(request.method, 'GET')
    return response([{ ...event, password_hash: 'must be discarded' }])
  }
  assert.deepEqual(await audit.list(50, 20), [{
    id: event.id, actor: event.actor, action: event.action, target: event.target, createdAt: event.created_at,
  }])
  globalThis.fetch = async () => response([{ ...event, created_at: 'invalid' }])
  await assert.rejects(audit.list(), { kind: 'invalid_response' })

  globalThis.fetch = async (url) => {
    assert.equal(url, config.apiBaseUrl + '/dashboard?since=2026-12-28')
    return response(aggregate)
  }
  const snapshot = await dashboard.summary('2026-12-28')
  assert.equal(snapshot.totalComplaints, 2)
  assert.equal(snapshot.totalInvestigations, 2)
  assert.equal(snapshot.reviewQueue, 1)
  assert.equal(snapshot.ollama.reason, null)
  globalThis.fetch = async () => response({ ...aggregate, total_indicators: undefined })
  await assert.rejects(dashboard.summary(), { kind: 'invalid_response' })
  globalThis.fetch = async () => {
    epoch++
    return response([event])
  }
  await assert.rejects(audit.list(), { kind: 'cancelled' })
  const abort = new AbortController()
  globalThis.fetch = async (_url, request) => {
    abort.abort()
    assert.equal(request.signal.aborted, true)
    throw new DOMException('Aborted', 'AbortError')
  }
  await assert.rejects(audit.list(0, 50, abort.signal), { kind: 'cancelled' })
  console.log('Officer, audit and dashboard client contracts passed.')
} finally {
  globalThis.fetch = originalFetch
  await vite.close()
}
