import assert from 'node:assert/strict'
import http from 'node:http'
import { createServer } from 'vite'

const vite = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
})
const { createApiAgentsService } = await vite.ssrLoadModule('/src/services/http/adapter.ts')
const {
  WORKFLOW_AGENT_SPECS,
  mergeWorkflowWithExecutions,
  computeAgentProgress,
} = await vite.ssrLoadModule('/src/services/http/mappers/agents.ts')

const server = http.createServer((req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (req.url === '/api/v1/investigations/uid-ok/agents') {
    return send(200, [
      { name: 'complaint', status: 'completed', started_at: '2026-12-28T08:00:00Z', attempts: 1, elapsed_ms: 12 },
      { name: 'indicators', status: 'completed', started_at: '2026-12-28T08:00:01Z', attempts: 1, elapsed_ms: 25 },
      { name: 'context', status: 'timeout', started_at: '2026-12-28T08:00:02Z', attempts: 2, elapsed_ms: 4500 },
    ])
  }
  if (req.url === '/api/v1/investigations/uid-bad/agents') {
    return send(200, [{ name: 'complaint', status: 'invented_status' }])
  }
  return send(404, { detail: 'Unhandled route' })
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const addr = server.address()
const config = {
  dataMode: 'api',
  apiBaseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
  apiOrigin: `http://127.0.0.1:${addr.port}`,
  appEnv: 'test',
  requestTimeoutMs: 5000,
  healthTimeoutMs: 2000,
}
const tokenProvider = { getToken: () => 'fixture-agent-token', getEpoch: () => 1 }

try {
  assert.equal(WORKFLOW_AGENT_SPECS.length, 10)
  const agents = createApiAgentsService(config, tokenProvider)
  const rows = await agents.list('uid-ok')
  assert.equal(rows.length, 3)

  const merged = mergeWorkflowWithExecutions(rows)
  assert.equal(merged.length, 10)
  assert.equal(merged.find((s) => s.spec.id === 'website').state, 'not_reported')
  assert.equal(merged.find((s) => s.spec.id === 'context').state, 'timeout')

  const progress = computeAgentProgress(merged)
  assert.equal(progress.completedCount, 2)
  assert.equal(progress.timeoutCount, 1)
  assert.equal(progress.terminalCount, 3)
  assert.equal(progress.notReportedCount, 7)

  await assert.rejects(() => agents.list('uid-bad'), (e) => e.code === 'internal')

  console.log('test:api-agents-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
