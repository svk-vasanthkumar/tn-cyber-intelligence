import assert from 'node:assert/strict'
import http from 'node:http'
import { createServer } from 'vite'

const vite = await createServer({ logLevel: 'silent', server: { middlewareMode: true } })
const { createApiRiskService } = await vite.ssrLoadModule('/src/services/http/adapter.ts')

const server = http.createServer((req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (req.url === '/api/v1/complaints/1/risk-history') {
    return send(200, [
      {
        investigation_id: 'uid-r1',
        review_status: 'pending',
        created_at: '2026-12-28T08:00:00Z',
        priority: {
          version: 'mvp-1-abcdef123456',
          score: 100,
          level: 'Critical',
          dimensions: { website: 30, domain: 15, payment: 43, correlation: 0, context: 28 },
          contributions: [
            { dimension: 'payment', reason: 'shared payment', points: 25, reference: '/payment/flags' },
            { dimension: 'payment', reason: 'advance fee', points: 18, reference: '/payment/flags' },
            { dimension: 'website', reason: 'external action', points: 15, reference: '/website/0/flags' },
            { dimension: 'domain', reason: 'recent registration', points: 15, reference: '/domain/0/flags' },
            { dimension: 'context', reason: 'credential request', points: 20, reference: '/complaint/description' },
            { dimension: 'context', reason: 'urgency', points: 8, reference: '/complaint/description' },
            { dimension: 'website', reason: 'http only', points: 5, reference: '/website/0/flags' },
          ],
          coverage: ['website', 'domain', 'payment', 'correlation', 'context'],
          missing: [],
          interpretation: 'Provisional review priority only.',
        },
      },
    ])
  }
  if (req.url === '/api/v1/complaints/99/risk-history') {
    return send(200, [{ investigation_id: 'bad', priority: { score: 999 } }])
  }
  return send(404, { detail: 'Not found' })
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const addr = server.address()
const svc = createApiRiskService(
  { dataMode: 'api', apiBaseUrl: `http://127.0.0.1:${addr.port}/api/v1`, apiOrigin: `http://127.0.0.1:${addr.port}`, appEnv: 'test', requestTimeoutMs: 5000, healthTimeoutMs: 2000 },
  { getToken: () => 'fixture-risk-token', getEpoch: () => 1 },
)

try {
  const rows = await svc.history(1)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].priority.score, 100)
  assert.equal(rows[0].priority.rawTotal, 106)
  assert.equal(rows[0].priority.capped, true)
  await assert.rejects(() => svc.history(99), (e) => e.code === 'internal')
  await assert.rejects(() => svc.history(0), (e) => e.code === 'validation')
  console.log('test:api-risk-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
