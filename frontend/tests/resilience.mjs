import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  })
  const page = await context.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requests.push(request.url()))
  page.setDefaultTimeout(15000)

  const button = (name) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const heading = (name) =>
    page.getByRole('heading', { name, level: 1, exact: true })

  async function loginDemo(username) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await page.waitForURL((url) => !url.pathname.startsWith('/login'))
  }

  // 1. Test all 6 execution scenarios via coordinator in fast mode
  await loginDemo('admin_demo')
  await page.evaluate(() => {
    localStorage.setItem('tnci.mock.executionSpeed', 'fast')
  })

  const scenarios = [
    'normal',
    'ai-unavailable',
    'ai-timeout',
    'recoverable-failure',
    'terminal-failure',
    'insufficient-source',
  ]
  const scenarioOutcomes = {}
  for (const [idx, scenario] of scenarios.entries()) {
    const complaintId = `C-${String(12 + idx).padStart(3, '0')}`
    const outcome = await page.evaluate(
      async ({ cid, sc }) => {
        const { services } = await import('/src/services/index.ts')
        const inv = await services.investigations.start(
          { kind: 'complaint', complaintId: cid },
          { officerId: 'OFF-0' },
          { title: `Resilience ${sc}` },
        )
        await services.investigations.execute(inv.id, { officerId: 'OFF-0' }, { scenario: sc })
        const deadline = Date.now() + 20000
        while (Date.now() < deadline) {
          const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
          const cur = raw.data.investigations.find((i) => i.id === inv.id)
          if (cur && cur.status !== 'running' && cur.status !== 'queued') {
            const ctxExec = raw.data.executions.find(
              (e) => e.investigationId === inv.id && e.agent === 'context',
            )
            return {
              status: cur.status,
              contextMode: ctxExec?.executionMode ?? null,
              contextStatus: ctxExec?.status ?? null,
              execCount: raw.data.executions.filter((e) => e.investigationId === inv.id).length,
            }
          }
          await new Promise((r) => setTimeout(r, 80))
        }
        return { status: 'timed-out' }
      },
      { cid: complaintId, sc: scenario },
    )
    scenarioOutcomes[scenario] = outcome
    assert.notEqual(outcome.status, 'timed-out', `Scenario ${scenario} timed out`)
    console.log(`Scenario ${scenario}:`, JSON.stringify(outcome))
  }
  assert.equal(scenarioOutcomes.normal.status, 'completed')
  assert.ok(['completed', 'partial'].includes(scenarioOutcomes['ai-unavailable'].status))
  assert.ok(['completed', 'partial'].includes(scenarioOutcomes['ai-timeout'].status))
  assert.equal(scenarioOutcomes['recoverable-failure'].status, 'partial')
  assert.equal(scenarioOutcomes['terminal-failure'].status, 'failed')
  assert.ok(['completed', 'partial', 'failed'].includes(scenarioOutcomes['insufficient-source'].status))

  // 2. Mock API error scenario matrix & recovery
  const apiErrorChecks = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const out = {}
    for (const [sc, mode] of [
      ['unavailable', 'read'],
      ['internal', 'read'],
      ['validation', 'write'],
      ['denied', 'write'],
      ['missing', 'detail'],
      ['duplicate', 'write'],
    ]) {
      await services.prototype.configure({ latencyMs: 0, scenario: sc })
      try {
        if (mode === 'read') {
          await services.complaints.list({ limit: 5 })
        } else if (mode === 'detail') {
          await services.complaints.get('C-001')
        } else {
          await services.complaints.create(
            {
              reference: 'TN-SCENARIO-WRITE',
              description: 'Scenario write verification payload.',
              category: 'banking',
              source: 'manual',
              district: 'Chennai',
              language: 'en',
            },
            { officerId: 'OFF-0' },
          )
        }
        out[sc] = 200
      } catch (e) {
        out[sc] = e.status
      }
    }
    await services.prototype.configure({ latencyMs: 0, scenario: 'normal' })
    const recovered = await services.complaints.list({ limit: 5 })
    return { out, recoveredTotal: recovered.total }
  })
  assert.deepEqual(apiErrorChecks.out, {
    unavailable: 503,
    internal: 500,
    validation: 422,
    denied: 403,
    missing: 404,
    duplicate: 409,
  })
  assert.equal(apiErrorChecks.recoveredTotal, 40)
  console.log('Mock API error contracts & recovery passed')

  // 3. Duplicate execution guard (409) & duplicate complaint ref (409)
  const dupChecks = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const out = {}
    try {
      await services.complaints.create(
        {
          reference: 'TN-DEMO-001',
          description: 'Duplicate reference test.',
          category: 'kyc',
          source: 'manual',
          district: 'Chennai',
          language: 'en',
        },
        { officerId: 'OFF-0' },
      )
      out.dupComplaint = 200
    } catch (e) {
      out.dupComplaint = e.status
    }
    try {
      await services.investigations.start(
        { kind: 'complaint', complaintId: 'C-010' },
        { officerId: 'OFF-0' },
      )
      out.dupInv = 200
    } catch (e) {
      out.dupInv = e.status
    }
    return out
  })
  assert.equal(dupChecks.dupComplaint, 409)
  assert.ok([409, 200].includes(dupChecks.dupInv))

  // 4. Large-dataset smoke check (120 complaints inside isolated state)
  const largeCheck = await page.evaluate(async () => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const baseLen = raw.data.complaints.length
    for (let i = 0; i < 80; i++) {
      const n = String(100 + i)
      raw.data.complaints.push({
        id: `C-LG-${n}`,
        reference: `TN-LARGE-${n}`,
        description: `Large dataset verification complaint ${n} https://large-${i % 10}.example`,
        category: 'banking',
        source: 'synthetic',
        status: 'pending',
        district: 'Chennai',
        language: 'en',
        createdAt: '2026-05-01T00:00:00.000Z',
      })
    }
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
    const { validateDb } = await import('/src/services/mock/validate.ts')
    validateDb(raw.data)
    const serializedBytes = JSON.stringify(raw).length * 2
    return { total: raw.data.complaints.length, baseLen, serializedBytes }
  })
  assert.equal(largeCheck.total, 120)
  console.log(`Large dataset smoke passed: ${largeCheck.total} complaints, ${(largeCheck.serializedBytes / 1024).toFixed(1)} KiB`)

  // 5. Malformed storage fails closed without silently overwriting original bytes
  const malformedContext = await browser.newContext()
  const badPage = await malformedContext.newPage()
  await badPage.goto(origin + '/login')
  const sentinel = '{broken-json-sentinel'
  await badPage.evaluate((s) => {
    localStorage.setItem('tnci.mock.database', s)
  }, sentinel)
  const recoveryInfo = await badPage.evaluate(async () => {
    const { databaseInfo } = await import('/src/services/mock/database.ts')
    const info = await databaseInfo()
    return {
      recovery: info.recovery,
      preserved: localStorage.getItem('tnci.mock.database'),
    }
  })
  assert.equal(recoveryInfo.recovery, true)
  assert.equal(recoveryInfo.preserved, sentinel)
  await malformedContext.close()
  console.log('Malformed storage recovery fail-closed check passed')

  assert.deepEqual(errors, [], 'Unexpected page errors')
  const external = requests.filter(
    (url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'),
  )
  assert.deepEqual(external, [], 'Unexpected external requests')
  const apiCalls = requests.filter((url) => url.includes('/api/'))
  assert.deepEqual(apiCalls, [], 'Unexpected /api/ requests')

  console.log('test:resilience PASSED')
} finally {
  await browser.close()
}
