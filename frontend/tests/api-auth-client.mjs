import assert from 'node:assert/strict'
import http from 'node:http'
import { createServer } from 'vite'

const vite = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
})
const { ApiSessionManager } = await vite.ssrLoadModule(
  '/src/services/http/apiSession.ts',
)
const { createApiAuthService } = await vite.ssrLoadModule(
  '/src/services/http/adapter.ts',
)
const { createApiClient } = await vite.ssrLoadModule(
  '/src/services/http/client.ts',
)
const { validateBackendSessionInfoDto } = await vite.ssrLoadModule(
  '/src/services/http/dto/auth.ts',
)

// DTO validation unit checks
const futureIso = new Date(Date.now() + 60 * 60_000).toISOString()
const pastIso = new Date(Date.now() - 60_000).toISOString()
assert.equal(
  validateBackendSessionInfoDto({
    access_token: 'tok_valid_fixture_value_123456',
    token_type: 'bearer',
    expires_at: futureIso,
    role: 'investigator',
  }).role,
  'investigator',
)
assert.throws(() =>
  validateBackendSessionInfoDto({
    access_token: 'tok_valid_fixture_value_123456',
    token_type: 'basic',
    expires_at: futureIso,
    role: 'investigator',
  }),
)
assert.throws(() =>
  validateBackendSessionInfoDto({
    access_token: 'tok_valid_fixture_value_123456',
    token_type: 'bearer',
    expires_at: futureIso,
    role: 'superadmin',
  }),
)
assert.throws(() =>
  validateBackendSessionInfoDto({
    access_token: '',
    token_type: 'bearer',
    expires_at: futureIso,
    role: 'analyst',
  }),
)

let loginHits = 0
let lastLoginAuthHeader = null
let logoutAuthHeader = null
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const rawBody = Buffer.concat(chunks).toString('utf8')

  if (url.pathname === '/api/v1/auth/login') {
    loginHits++
    lastLoginAuthHeader = req.headers.authorization ?? null
    const data = JSON.parse(rawBody || '{}')
    if (data.username === 'slow_officer') {
      await new Promise((r) => setTimeout(r, 400))
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          access_token: 'tok_slow_fixture_value_12345678',
          token_type: 'bearer',
          expires_at: futureIso,
          role: 'analyst',
        }),
      )
      return
    }
    if (data.username === 'expired_officer') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          access_token: 'tok_expired_fixture_1234567890',
          token_type: 'bearer',
          expires_at: pastIso,
          role: 'analyst',
        }),
      )
      return
    }
    if (data.username === 'ratelimited') {
      res.writeHead(429, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ detail: 'Try again later' }))
      return
    }
    if (data.username === 'valid_officer' && data.password === 'FixturePassphrase#2026') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          access_token: 'tok_valid_fixture_value_123456',
          token_type: 'bearer',
          expires_at: futureIso,
          role: 'reviewer',
        }),
      )
      return
    }
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ detail: 'Invalid credentials' }))
    return
  }

  if (url.pathname === '/api/v1/auth/logout') {
    logoutAuthHeader = req.headers.authorization ?? null
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ revoked: true }))
    return
  }

  if (url.pathname === '/api/v1/protected-401') {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ detail: 'Sign in required' }))
    return
  }
  if (url.pathname === '/api/v1/protected-403') {
    res.writeHead(403, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ detail: 'Role not permitted' }))
    return
  }
  res.writeHead(404)
  res.end()
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const { port } = server.address()
const config = {
  dataMode: 'api',
  apiBaseUrl: `http://127.0.0.1:${port}/api/v1`,
  apiOrigin: `http://127.0.0.1:${port}`,
  appEnv: 'test',
  requestTimeoutMs: 2500,
  healthTimeoutMs: 2000,
}

try {
  const mgr = new ApiSessionManager()
  let unauthorizedEvents = 0
  mgr.setUnauthorizedHandler(() => unauthorizedEvents++)
  const auth = createApiAuthService(config, mgr)
  const client = createApiClient(config, mgr)

  // Invalid credentials (401) must NOT trigger unauthorized callback or retry
  const hitsBefore = loginHits
  await assert.rejects(() => auth.login('bad', 'wrong'), (e) => e.status === 401)
  assert.equal(loginHits, hitsBefore + 1)
  assert.equal(unauthorizedEvents, 0)

  // Rate limit (429)
  await assert.rejects(() => auth.login('ratelimited', 'pw'), (e) => e.status === 429)

  // Already expired token rejected
  await assert.rejects(() => auth.login('expired_officer', 'pw'), (e) => e.status === 401)
  assert.equal(mgr.getToken(), null)

  // Valid login (never sends old Authorization header)
  const session = await auth.login('valid_officer', 'FixturePassphrase#2026')
  assert.equal(lastLoginAuthHeader, null)
  assert.equal(session.officer.username, 'valid_officer')
  assert.equal(session.officer.role, 'reviewer')
  assert.equal(mgr.getToken(), 'tok_valid_fixture_value_123456')

  // 403 preserves session
  await assert.rejects(() => client.get('/protected-403'), (e) => e.status === 403)
  assert.equal(mgr.getToken(), 'tok_valid_fixture_value_123456')
  assert.equal(unauthorizedEvents, 0)

  // Stale 401 belonging to an older epoch MUST NOT clear newer session
  const staleEpoch = mgr.getEpoch()
  mgr.setSession({
    ...session,
    accessToken: 'tok_newer_session_123456789012',
  })
  mgr.onUnauthorized(401, staleEpoch)
  assert.equal(mgr.getToken(), 'tok_newer_session_123456789012')
  assert.equal(unauthorizedEvents, 0)

  // Real 401 clears current session and invokes handler
  await assert.rejects(() => client.get('/protected-401'), (e) => e.status === 401)
  assert.equal(mgr.getToken(), null)
  assert.equal(unauthorizedEvents, 1)

  // Logout revokes with Bearer token & clears memory
  await auth.login('valid_officer', 'FixturePassphrase#2026')
  const revoked = await auth.logout()
  assert.equal(revoked, true)
  assert.equal(logoutAuthHeader, 'Bearer tok_valid_fixture_value_123456')
  assert.equal(mgr.getToken(), null)

  // Duplicate concurrent login blocked (409) & stale login after logout discarded
  const p1 = auth.login('slow_officer', 'pw')
  await assert.rejects(() => auth.login('valid_officer', 'FixturePassphrase#2026'), (e) => e.status === 409)
  mgr.clearSession() // simulate user cancelling/logging out while login in flight
  await assert.rejects(() => p1, (e) => e.code === 'cancelled')
  assert.equal(mgr.getToken(), null)

  console.log('test:api-auth-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
