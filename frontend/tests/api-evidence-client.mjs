import assert from 'node:assert/strict'
import http from 'node:http'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'

const vite = await createServer({ logLevel: 'silent', server: { middlewareMode: true } })
const { createApiEvidenceService } = await vite.ssrLoadModule('/src/services/http/adapter.ts')
const { sanitizeEvidenceFileName } = await vite.ssrLoadModule('/src/services/http/mappers/evidence.ts')

const sampleBytes = Buffer.from('{"synthetic":true}\n', 'utf8')
const sampleSha = createHash('sha256').update(sampleBytes).digest('hex')
const eidOk = 'a'.repeat(32)
const eidBad = 'b'.repeat(32)

const server = http.createServer((req, res) => {
  if (req.url === '/api/v1/investigations/uid-ev/evidence') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify([{ id: eidOk, case_id: 'uid-ev', kind: 'results', source: 'investigation/uid-ev/results', size: sampleBytes.length, digest: sampleSha, created_at: '2026-12-28T08:00:00Z' }]))
  }
  if (req.url === `/api/v1/evidence/${eidOk}/verify`) {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ intact: true }))
  }
  if (req.url === `/api/v1/evidence/${eidBad}/verify`) {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ intact: false }))
  }
  if (req.url === `/api/v1/evidence/${eidOk}/download`) {
    res.writeHead(200, { 'content-type': 'application/octet-stream' })
    return res.end(sampleBytes)
  }
  if (req.url === `/api/v1/evidence/${eidBad}/download`) {
    res.writeHead(409, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ detail: 'Integrity check failed' }))
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ detail: 'Not found' }))
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const addr = server.address()
const svc = createApiEvidenceService(
  { dataMode: 'api', apiBaseUrl: `http://127.0.0.1:${addr.port}/api/v1`, apiOrigin: `http://127.0.0.1:${addr.port}`, appEnv: 'test', requestTimeoutMs: 5000, healthTimeoutMs: 2000 },
  { getToken: () => 'fixture-evidence-token', getEpoch: () => 1 },
)

try {
  assert.equal(sanitizeEvidenceFileName('../evil/id'), 'ed.bin')
  const list = await svc.list('uid-ev')
  assert.equal(list.length, 1)
  assert.equal(list[0].digest, sampleSha)
  assert.equal((await svc.verify(eidOk)).intact, true)
  assert.equal((await svc.verify(eidBad)).intact, false)
  const blob = await svc.download(eidOk)
  const buf = Buffer.from(await blob.arrayBuffer())
  assert.equal(createHash('sha256').update(buf).digest('hex'), sampleSha)
  await assert.rejects(() => svc.download(eidBad), (e) => e.code === 'conflict')
  await assert.rejects(() => svc.verify('not-32-hex'), (e) => e.code === 'not_found')
  console.log('test:api-evidence-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
