import assert from 'node:assert/strict'
import http from 'node:http'
import { createServer } from 'vite'

const vite = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
})
const { createApiClient, buildApiUrl } = await vite.ssrLoadModule(
  '/src/services/http/client.ts',
)
const {
  ApiError,
  parseFastApiErrorBody,
  statusToServiceCode,
} = await vite.ssrLoadModule('/src/services/http/errors.ts')
const { validateBackendHealthDto } = await vite.ssrLoadModule(
  '/src/services/http/dto/health.ts',
)
const { parseRuntimeConfig, RuntimeConfigError } = await vite.ssrLoadModule(
  '/src/config/runtime.ts',
)

// Runtime config validation tests (pure unit checks)
assert.equal(parseRuntimeConfig({}).dataMode, 'mock')
assert.equal(parseRuntimeConfig({ VITE_DATA_MODE: 'api' }).dataMode, 'api')
assert.equal(
  parseRuntimeConfig({ VITE_API_BASE_URL: '/api/v1/' }).apiBaseUrl,
  '/api/v1',
)
assert.throws(
  () => parseRuntimeConfig({ VITE_DATA_MODE: 'live' }),
  RuntimeConfigError,
)
assert.throws(
  () => parseRuntimeConfig({ VITE_API_BASE_URL: '/api/v1/api/v1' }),
  RuntimeConfigError,
)
assert.throws(
  () => parseRuntimeConfig({ VITE_API_BASE_URL: 'ftp://example.com' }),
  RuntimeConfigError,
)
assert.throws(
  () => parseRuntimeConfig({ VITE_API_BASE_URL: 'https://user:pass@example.com/api/v1' }),
  RuntimeConfigError,
)
assert.throws(
  () => parseRuntimeConfig({ VITE_API_TIMEOUT_MS: '50' }),
  RuntimeConfigError,
)

// URL builder guards
assert.equal(
  buildApiUrl('/api/v1', '/health', { a: 1, b: undefined, c: 'x y' }),
  '/api/v1/health?a=1&c=x+y',
)
assert.throws(
  () => buildApiUrl('/api/v1', '/api/v1/health'),
  ApiError,
)
assert.throws(
  () => buildApiUrl('/api/v1', 'https://evil.example/steal'),
  ApiError,
)

// FastAPI error body parsing (custom backend 422 + standard 422 + traceback scrub)
const custom422 = parseFastApiErrorBody(422, {
  detail: 'Invalid request',
  fields: [['body', 'username'], ['query', 'limit']],
})
assert.deepEqual(custom422.fields, { username: 'invalid', limit: 'invalid' })

const std422 = parseFastApiErrorBody(422, {
  detail: [{ loc: ['body', 'password'], msg: 'String should have at least 14 characters' }],
})
assert.equal(std422.fields?.password, 'String should have at least 14 characters')

const scrubbed = parseFastApiErrorBody(500, {
  detail: 'Traceback (most recent call last): sqlite3.OperationalError',
})
assert.ok(!scrubbed.message.toLowerCase().includes('traceback'))
assert.equal(statusToServiceCode(429), 'rate_limited')
assert.equal(statusToServiceCode(501), 'not_integrated')
assert.equal(statusToServiceCode(504), 'timeout')

// Health DTO validation
const validDto = validateBackendHealthDto({
  status: 'healthy',
  project: 'TN Cyber Intelligence',
  version: '1.0.0',
  database: 'connected',
})
assert.equal(validDto.database, 'connected')
assert.throws(() => validateBackendHealthDto({ status: 'healthy' }), ApiError)
assert.throws(() => validateBackendHealthDto(null), ApiError)

// Controlled local fixture HTTP server (NOT real FastAPI backend verification)
let mutationHits = 0
let lastAuthHeader = null
let lastContentType = null
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  lastAuthHeader = req.headers.authorization ?? null
  lastContentType = req.headers['content-type'] ?? null

  if (url.pathname === '/api/v1/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        status: 'healthy',
        project: 'Fixture Server',
        version: '1.0.0',
        database: 'connected',
      }),
    )
    return
  }
  if (url.pathname === '/api/v1/echo') {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        method: req.method,
        query: Object.fromEntries(url.searchParams.entries()),
        body: Buffer.concat(chunks).toString('utf8'),
        hasAuth: Boolean(req.headers.authorization),
        contentType: req.headers['content-type'] ?? null,
      }),
    )
    return
  }
  if (url.pathname === '/api/v1/empty') {
    res.writeHead(204)
    res.end()
    return
  }
  if (url.pathname === '/api/v1/blob') {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
    res.end(Buffer.from('binary-evidence-fixture'))
    return
  }
  if (url.pathname === '/api/v1/mutate-fail') {
    mutationHits++
    res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ detail: 'Simulated internal error' }))
    return
  }
  if (url.pathname === '/api/v1/nonjson-err') {
    res.writeHead(502, { 'Content-Type': 'text/html' })
    res.end('<html>Bad Gateway</html>')
    return
  }
  if (url.pathname === '/api/v1/bad-json') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end('{not valid json')
    return
  }
  if (url.pathname === '/api/v1/wrong-ct') {
    res.writeHead(200, { 'Content-Type': 'text/plain' })
    res.end('plain text body')
    return
  }
  if (url.pathname === '/api/v1/slow') {
    await new Promise((r) => setTimeout(r, 800))
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true }))
    return
  }
  if (url.pathname === '/api/v1/unauth') {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ detail: 'Sign in required' }))
    return
  }
  res.writeHead(404, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ detail: 'Not found' }))
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const { port } = server.address()
const baseUrl = `http://127.0.0.1:${port}/api/v1`
let unauthorizedCalls = 0

try {
  const client = createApiClient(
    {
      dataMode: 'api',
      apiBaseUrl: baseUrl,
      apiOrigin: `http://127.0.0.1:${port}`,
      appEnv: 'test',
      requestTimeoutMs: 2500,
      healthTimeoutMs: 2000,
    },
    {
      getToken: () => 'fixture-bearer-token',
      onUnauthorized: () => {
        unauthorizedCalls++
      },
    },
  )

  // Public health (requireAuth: false must NOT send Authorization)
  const h = await client.get('/health', { requireAuth: false })
  assert.equal(h.status, 'healthy')
  assert.equal(lastAuthHeader, null)

  // GET / POST / PUT / PATCH / DELETE
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await client.request('/echo', {
      method,
      query: { q: 'test value', empty: undefined },
      body: method === 'GET' ? undefined : { hello: 'world' },
    })
    assert.equal(res.method, method)
    assert.equal(res.query.q, 'test value')
    assert.equal(res.hasAuth, true)
  }

  // FormData must let Fetch set multipart boundary (never manual Content-Type)
  const form = new FormData()
  form.append('note', 'fixture-upload')
  await client.post('/echo', form)
  assert.ok(lastContentType && lastContentType.startsWith('multipart/form-data; boundary='))

  // 204 Empty & Blob download
  const empty = await client.delete('/empty')
  assert.equal(empty, undefined)
  const blob = await client.get('/blob', { responseFormat: 'blob' })
  assert.equal(await blob.text(), 'binary-evidence-fixture')

  // No automatic mutation retry
  await assert.rejects(() => client.post('/mutate-fail', { x: 1 }), (e) => e instanceof ApiError && e.status === 500)
  assert.equal(mutationHits, 1)

  // Non-JSON error, malformed JSON, unexpected content-type
  await assert.rejects(() => client.get('/nonjson-err'), (e) => e instanceof ApiError && e.status === 502 && e.serviceCode === 'unavailable')
  await assert.rejects(() => client.get('/bad-json'), (e) => e instanceof ApiError && e.kind === 'invalid_response')
  await assert.rejects(() => client.get('/wrong-ct'), (e) => e instanceof ApiError && e.kind === 'unsupported_content_type')

  // Unauthorized callback propagation
  await assert.rejects(() => client.get('/unauth'), (e) => e instanceof ApiError && e.status === 401)
  assert.equal(unauthorizedCalls, 1)

  // Timeout & caller cancellation
  await assert.rejects(() => client.get('/slow', { timeoutMs: 120 }), (e) => e instanceof ApiError && e.kind === 'timeout')
  const ac = new AbortController()
  setTimeout(() => ac.abort(), 80)
  await assert.rejects(() => client.get('/slow', { signal: ac.signal }), (e) => e instanceof ApiError && e.kind === 'cancelled')

  // Network unreachable error
  const deadClient = createApiClient({
    dataMode: 'api',
    apiBaseUrl: 'http://127.0.0.1:1/api/v1',
    apiOrigin: 'http://127.0.0.1:1',
    appEnv: 'test',
    requestTimeoutMs: 1000,
    healthTimeoutMs: 1000,
  })
  await assert.rejects(() => deadClient.get('/health', { requireAuth: false }), (e) => e instanceof ApiError && e.kind === 'network_error')

  console.log('test:api-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
