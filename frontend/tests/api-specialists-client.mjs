import assert from 'node:assert/strict'
import http from 'node:http'
import { createServer } from 'vite'

const vite = await createServer({ logLevel: 'silent', server: { middlewareMode: true } })
const { createApiInvestigationResultsService } = await vite.ssrLoadModule('/src/services/http/adapter.ts')

const server = http.createServer((req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (req.url === '/api/v1/investigations/uid-spec/results') {
    return send(200, {
      complaint: { complaint_ref: 'TN-SP-1', description: 'போலி KYC https://phish-demo.example' },
      website: [{ source: 'submitted URL', normalized_url: 'https://phish-demo.example/', host: 'phish-demo.example', https: true, keywords: ['kyc'], metadata: { title: 'Demo' }, forms: 1, flags: ['password_field'], unknown: ['TLS'], html_sha256: null }],
      domain: [{ source: 'submitted fixture', host: 'phish-demo.example', parent_estimate: 'phish-demo.example', age_days: 5, nameservers: ['ns1.example'], addresses: { '203.0.113.10': 'reserved' }, aliases: [], asn: 64500, hosting: 'DemoHost', flags: ['recent_registration'], unknown: [] }],
      payment: { source: 'submitted text/QR', identifiers: { 'demo@upi': 'upi' }, occurrences: { 'demo@upi': 2 }, wallet_checks: {}, keywords: ['upi'], uri_count: 1, shared: ['demo@upi'], flags: ['shared_payment'], unknown: ['account ownership'] },
      context: { mode: 'fallback', model: 'tn-cyber-ai', language_hint: 'Tamil/mixed', inference_ms: null, fallback_reason: 'disabled', input_truncated: false, json_valid: null, suggestion: { summary: 'Preliminary summary', category: 'phishing', indicators: ['https://phish-demo.example'], flags: ['urgency'] } },
      evidence: ['a'.repeat(32)],
      failed_agents: [],
    })
  }
  if (req.url === '/api/v1/investigations/uid-409/results') {
    return send(409, { detail: 'No completed result' })
  }
  return send(404, { detail: 'Not found' })
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const addr = server.address()
const svc = createApiInvestigationResultsService(
  { dataMode: 'api', apiBaseUrl: `http://127.0.0.1:${addr.port}/api/v1`, apiOrigin: `http://127.0.0.1:${addr.port}`, appEnv: 'test', requestTimeoutMs: 5000, healthTimeoutMs: 2000 },
  { getToken: () => 'fixture-specialist-token', getEpoch: () => 1 },
)

try {
  const b = await svc.getSpecialists('uid-spec')
  assert.equal(b.websites[0].host, 'phish-demo.example')
  assert.equal(b.domains[0].ageDays, 5)
  assert.equal(b.payment.accountVerified, null)
  assert.equal(b.context.mode, 'fallback')
  assert.equal(b.context.fallbackReason, 'disabled')
  assert.ok(b.complaintDescription.includes('போலி KYC'))
  await assert.rejects(() => svc.getSpecialists('uid-409'), (e) => e.code === 'conflict')
  console.log('test:api-specialists-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
