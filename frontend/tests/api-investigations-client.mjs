import assert from 'node:assert/strict'
import http from 'node:http'
import { createServer } from 'vite'

const vite = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
})
const {
  createApiInvestigationsService,
  createApiInvestigationResultsService,
} = await vite.ssrLoadModule('/src/services/http/adapter.ts')
const {
  generateInvestigationRequestKey,
  isTerminalInvestigationStatus,
  isCancellableInvestigationStatus,
} = await vite.ssrLoadModule('/src/services/http/mappers/investigations.ts')

const requests = []
const server = http.createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const rawBody = Buffer.concat(chunks).toString('utf8')
  requests.push({ method: req.method, url: req.url, body: rawBody })

  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  if (req.url?.startsWith('/api/v1/dashboard/investigations') && req.method === 'GET') {
    return send(200, {
      total: 1,
      items: [
        {
          id: 'uid-abc-123',
          complaint_id: 1,
          status: 'completed',
          review_status: 'pending',
          created_at: '2026-12-28T08:00:00Z',
          updated_at: '2026-12-28T08:01:00Z',
        },
      ],
    })
  }
  if (req.url === '/api/v1/investigations' && req.method === 'POST') {
    const parsed = JSON.parse(rawBody)
    if (Object.keys(parsed).some((k) => !['complaint_id', 'request_key'].includes(k))) {
      return send(422, { detail: 'Extra fields forbidden' })
    }
    if (parsed.complaint_id === 409) {
      return send(409, { detail: 'Request key conflict' })
    }
    if (parsed.complaint_id === 500) {
      return send(500, { detail: 'Server error' })
    }
    return send(202, {
      id: 'uid-new-999',
      complaint_id: parsed.complaint_id,
      status: 'queued',
      review_status: 'pending',
      created_at: '2026-12-28T08:02:00Z',
      updated_at: '2026-12-28T08:02:00Z',
    })
  }
  if (req.url === '/api/v1/investigations/uid-new-999' && req.method === 'GET') {
    return send(200, {
      id: 'uid-new-999',
      complaint_id: 1,
      status: 'running',
      review_status: 'pending',
      created_at: '2026-12-28T08:02:00Z',
      updated_at: '2026-12-28T08:02:05Z',
    })
  }
  if (req.url === '/api/v1/investigations/uid-new-999/cancel' && req.method === 'POST') {
    return send(200, {
      id: 'uid-new-999',
      complaint_id: 1,
      status: 'cancelled',
      review_status: 'pending',
      created_at: '2026-12-28T08:02:00Z',
      updated_at: '2026-12-28T08:02:10Z',
    })
  }
  if (req.url === '/api/v1/investigations/uid-ended/cancel' && req.method === 'POST') {
    return send(409, { detail: 'Already ended' })
  }
  if (req.url === '/api/v1/investigations/uid-bad' && req.method === 'GET') {
    return send(200, { id: 'uid-bad', status: 'bogus_status' })
  }
  if (req.url === '/api/v1/investigations/uid-401' && req.method === 'GET') {
    return send(401, { detail: 'Sign in required' })
  }
  if (req.url === '/api/v1/investigations/uid-403' && req.method === 'GET') {
    return send(403, { detail: 'Role not permitted' })
  }
  if (req.url === '/api/v1/investigations/uid-abc-123/results' && req.method === 'GET') {
    return send(200, {
      complaint: { complaint_ref: 'TN-001' },
      indicators: [{ id: 1 }],
      correlation: [],
      domain: [{ host: 'demo.example' }],
      context: {
        mode: 'fallback',
        model: 'tn-cyber-ai',
        language_hint: 'English/other',
        inference_ms: null,
        fallback_reason: 'disabled',
        input_truncated: false,
        json_valid: null,
        suggestion: {
          summary: 'Preliminary summary',
          category: 'phishing',
          indicators: ['demo.example'],
          flags: ['urgency'],
        },
      },
      risk: { score: 35, level: 'medium' },
      evidence: [{ id: 'ev1' }, { id: 'ev2' }],
      report: { summary: 'done' },
      failed_agents: [],
    })
  }
  return send(404, { detail: 'Unhandled fixture route' })
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const addr = server.address()
let unauthorized = 0
const config = {
  dataMode: 'api',
  apiBaseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
  apiOrigin: `http://127.0.0.1:${addr.port}`,
  appEnv: 'test',
  requestTimeoutMs: 5000,
  healthTimeoutMs: 2000,
}
const tokenProvider = {
  getToken: () => 'fixture-inv-token',
  getEpoch: () => 1,
  onUnauthorized: () => {
    unauthorized += 1
  },
}

try {
  assert.ok(generateInvestigationRequestKey().length >= 8)
  assert.equal(isTerminalInvestigationStatus('completed'), true)
  assert.equal(isTerminalInvestigationStatus('running'), false)
  assert.equal(isCancellableInvestigationStatus('queued'), true)
  assert.equal(isCancellableInvestigationStatus('partial'), false)

  const inv = createApiInvestigationsService(config, tokenProvider)
  const results = createApiInvestigationResultsService(config, tokenProvider)

  const page = await inv.list({ status: 'completed', order: 'desc', skip: 0, limit: 25 })
  assert.equal(page.total, 1)
  assert.equal(page.items[0].id, 'uid-abc-123')

  const created = await inv.create({ complaintId: 1, requestKey: 'inv-key-123456' })
  assert.equal(created.status, 'queued')
  assert.equal(created.id, 'uid-new-999')

  await assert.rejects(() => inv.create({ complaintId: 409 }), (e) => e.code === 'conflict')
  const before500 = requests.length
  await assert.rejects(() => inv.create({ complaintId: 500 }), (e) => e.status === 500)
  assert.equal(requests.length - before500, 1, 'POST /investigations must never auto-retry')

  const detail = await inv.get('uid-new-999')
  assert.equal(detail.status, 'running')
  const cancelled = await inv.cancel('uid-new-999')
  assert.equal(cancelled.status, 'cancelled')
  await assert.rejects(() => inv.cancel('uid-ended'), (e) => e.code === 'conflict')
  await assert.rejects(() => inv.get('uid-bad'), (e) => e.code === 'internal')

  await assert.rejects(() => inv.get('uid-401'), (e) => e.code === 'unauthorised')
  assert.equal(unauthorized, 1)
  await assert.rejects(() => inv.get('uid-403'), (e) => e.code === 'forbidden')
  assert.equal(unauthorized, 1, '403 must NOT trigger onUnauthorized')

  const res = await results.get('uid-abc-123')
  assert.equal(res.context.mode, 'fallback')
  assert.equal(res.context.fallbackReason, 'disabled')
  assert.equal(res.riskScore, 35)
  assert.equal(res.evidenceCount, 2)
  assert.equal(res.hasReport, true)

  console.log('test:api-investigations-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
