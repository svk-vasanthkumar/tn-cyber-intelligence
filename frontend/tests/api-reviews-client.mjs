import assert from 'node:assert/strict'
import http from 'node:http'
import { createServer } from 'vite'

const vite = await createServer({ logLevel: 'silent', server: { middlewareMode: true } })
const { createApiReviewsService } = await vite.ssrLoadModule('/src/services/http/adapter.ts')
const {
  buildBackendReviewDecisionRequest,
  canDecideApiReview,
  isReviewableInvestigation,
} = await vite.ssrLoadModule('/src/services/http/mappers/reviews.ts')

let lastPayload = null
const server = http.createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const rawBody = Buffer.concat(chunks).toString('utf8')
  if (rawBody) lastPayload = JSON.parse(rawBody)

  if (req.method === 'POST' && req.url === '/api/v1/investigations/uid-ok/review') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(
      JSON.stringify({
        actor: 'reviewer.api',
        case_id: 'uid-ok',
        decision: lastPayload.decision,
        comment: lastPayload.comment,
        findings: lastPayload.findings ?? null,
        created_at: '2026-12-28T09:00:00Z',
      }),
    )
  }
  if (req.method === 'POST' && req.url === '/api/v1/investigations/uid-conflict/review') {
    res.writeHead(409, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ detail: 'Complete and intact evidence required' }))
  }
  if (req.method === 'POST' && req.url === '/api/v1/investigations/uid-forbidden/review') {
    res.writeHead(403, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ detail: 'Forbidden' }))
  }
  if (req.method === 'POST' && req.url === '/api/v1/investigations/uid-bad-dto/review') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(
      JSON.stringify({
        actor: 'reviewer.api',
        case_id: 'uid-bad-dto',
        decision: 'rejected',
        comment: 'Unsupported backend decision',
        findings: null,
        created_at: '2026-12-28T09:00:00Z',
      }),
    )
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ detail: 'Not found' }))
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const addr = server.address()
const svc = createApiReviewsService(
  {
    dataMode: 'api',
    apiBaseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
    apiOrigin: `http://127.0.0.1:${addr.port}`,
    appEnv: 'test',
    requestTimeoutMs: 5000,
    healthTimeoutMs: 2000,
  },
  { getToken: () => 'fixture-review-token-1234', getEpoch: () => 1 },
)

try {
  // Role helpers match backend @access("reviewer")
  assert.equal(canDecideApiReview('administrator'), true)
  assert.equal(canDecideApiReview('reviewer'), true)
  assert.equal(canDecideApiReview('investigator'), false)
  assert.equal(canDecideApiReview('analyst'), false)
  assert.equal(canDecideApiReview(undefined), false)

  // Eligibility matches SQL update predicate
  assert.equal(isReviewableInvestigation({ status: 'completed', reviewStatus: 'pending' }), true)
  assert.equal(isReviewableInvestigation({ status: 'partial', reviewStatus: 'pending' }), true)
  assert.equal(isReviewableInvestigation({ status: 'running', reviewStatus: 'pending' }), false)
  assert.equal(isReviewableInvestigation({ status: 'completed', reviewStatus: 'approved' }), false)

  // Request builder validation
  assert.equal(buildBackendReviewDecisionRequest({ decision: 'rejected', comment: 'nope' }), null)
  assert.equal(buildBackendReviewDecisionRequest({ decision: 'approved', comment: 'ab' }), null)
  assert.equal(
    buildBackendReviewDecisionRequest({
      decision: 'approved',
      comment: 'Valid comment',
      findings: 'x'.repeat(4001),
    }),
    null,
  )

  // Valid approved verdict
  const approved = await svc.decide('uid-ok', {
    decision: 'approved',
    comment: '  Verified all indicators and digests.  ',
    findings: '  Matches synthetic case record.  ',
  })
  assert.equal(lastPayload.decision, 'approved')
  assert.equal(lastPayload.comment, 'Verified all indicators and digests.')
  assert.equal(lastPayload.findings, 'Matches synthetic case record.')
  assert.equal(approved.actor, 'reviewer.api')
  assert.equal(approved.caseId, 'uid-ok')
  assert.equal(approved.decision, 'approved')

  // Valid returned verdict with empty findings mapped to null
  const returned = await svc.decide('uid-ok', {
    decision: 'returned',
    comment: 'Need additional supporting screenshots.',
    findings: '   ',
  })
  assert.equal(lastPayload.findings, null)
  assert.equal(returned.decision, 'returned')
  assert.equal(returned.findings, null)

  // Error mappings
  await assert.rejects(() => svc.decide('uid-conflict', { decision: 'approved', comment: 'Check conflict' }), (e) => e.code === 'conflict')
  await assert.rejects(() => svc.decide('uid-forbidden', { decision: 'approved', comment: 'Check forbidden' }), (e) => e.code === 'forbidden')
  await assert.rejects(() => svc.decide('uid-bad-dto', { decision: 'approved', comment: 'Check malformed dto' }), (e) => e.code === 'internal')
  await assert.rejects(() => svc.decide('', { decision: 'approved', comment: 'Empty uid' }), (e) => e.code === 'validation')
  await assert.rejects(() => svc.decide('uid-ok', { decision: 'approved', comment: 'no' }), (e) => e.code === 'validation')

  console.log('test:api-reviews-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
