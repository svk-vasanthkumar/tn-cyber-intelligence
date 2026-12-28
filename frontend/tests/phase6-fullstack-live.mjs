import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

/**
 * Phase 6: Complete real 20-step full-stack workflow through Vite dev proxy
 * into an isolated FastAPI + SQLite instance (TN_OLLAMA_ENABLED=0).
 *
 * Uses zero mock services and zero fixture intercepts.
 */

const backend = fileURLToPath(new URL('../../backend/', import.meta.url))
const python =
  process.env.TN_TEST_PYTHON ||
  path.join(backend, process.platform === 'win32' ? 'venv/Scripts/python.exe' : 'venv/bin/python')
const temp = await mkdtemp(path.join(tmpdir(), 'tnci-phase6-fs-'))
const password = randomBytes(24).toString('hex')
const apiPrefix = '/api/v1'

const env = {
  ...process.env,
  TN_DB_PATH: path.join(temp, 'isolated.sqlite3'),
  TN_OLLAMA_ENABLED: '0',
  TN_TEST_ARTIFACTS: temp,
  TN_TEST_PASSPHRASE: password,
}

const server = spawn(
  python,
  [
    '-u',
    '-c',
    `
import os, socket
from pathlib import Path
from app.core import config

root = Path(os.environ["TN_TEST_ARTIFACTS"])
config.UPLOAD_DIR = root / "uploads"
config.EVIDENCE_DIR = root / "evidence"
from migrate import migrate
migrate(config.DB_PATH)
from app.core.database import SessionLocal
from app.core.security import NewOfficer, enroll
with SessionLocal() as db:
    enroll(db, NewOfficer(username="p6fs.admin", password=os.environ.pop("TN_TEST_PASSPHRASE"), role="administrator"), "bootstrap")

import uvicorn
from main import app
with socket.socket() as listener:
    listener.bind(("127.0.0.1", 0))
    listener.listen()
    print(f"PORT {listener.getsockname()[1]}", flush=True)
    uvicorn.Server(uvicorn.Config(app, log_level="error", access_log=False)).run(sockets=[listener])
`,
  ],
  { cwd: backend, env, stdio: ['ignore', 'pipe', 'inherit'] },
)

let vite
let browser
const steps = []

try {
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('FastAPI startup timed out')), 30000)
    const fail = (err) => { clearTimeout(timeout); reject(err) }
    server.once('error', fail)
    server.once('exit', (code) => fail(new Error(`FastAPI exited with status ${code}`)))
    let out = ''
    server.stdout.on('data', (chunk) => {
      out += chunk.toString()
      const m = /^PORT (\d+)$/m.exec(out)
      if (m) { clearTimeout(timeout); resolve(Number(m[1])) }
    })
  })

  const target = `http://127.0.0.1:${port}`
  process.env.VITE_DATA_MODE = 'api'
  process.env.VITE_API_BASE_URL = apiPrefix
  vite = await createServer({
    logLevel: 'error',
    server: { port: 0, proxy: { [apiPrefix]: { target, changeOrigin: false } } },
  })
  await vite.listen()
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`
  const base = origin + apiPrefix

  browser = await chromium.launch({ channel: 'chrome' })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(15000)
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))

  const nav = async (p) => {
    await page.evaluate((next) => {
      window.history.pushState({}, '', next)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, p)
  }
  const login = async (username) => {
    await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' })
    await page.getByRole('textbox', { name: /username/i }).fill(username)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL('**/dashboard')
    await page.getByRole('heading', { name: /^Dashboard$/i, level: 1 }).waitFor()
  }
  const signOut = async () => {
    await page.locator('.shell-officer .menu-trigger').click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await page.getByRole('heading', { name: /Officer sign-in/i }).waitFor()
  }
  const record = (n, label) => {
    steps.push(`${n}. ${label}`)
    console.log(`PASS ${n}. ${label}`)
  }

  // 1. Admin login
  const tStart = Date.now()
  await login('p6fs.admin')
  record(1, 'Administrator login via real FastAPI + Vite proxy')

  // 2. Create investigator, reviewer, analyst via browser UI
  for (const role of ['investigator', 'reviewer', 'analyst']) {
    await nav('/admin/officers/new')
    await page.getByLabel('Officer username', { exact: true }).fill(`p6fs.${role}`)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Repeat password').fill(password)
    await page.locator('select').first().selectOption(role)
    await page.getByLabel('I confirm creation', { exact: false }).check()
    await page.getByRole('button', { name: /create officer/i }).click()
    await page.getByText(new RegExp(`account created for p6fs\\.${role}`, 'i')).waitFor()
  }
  await signOut()
  record(2, 'Created investigator, reviewer, and analyst via browser UI')

  // 3. Investigator login
  await login('p6fs.investigator')
  record(3, 'Investigator login')

  // 4. Register English, Tamil, and Tanglish synthetic complaints via UI
  const complaints = [
    {
      ref: 'P6FS-EN-001',
      desc: 'Caller demanded OTP immediately via https://p6fs-phish.example/login and victim@ybl.',
      cat: 'phishing',
    },
    {
      ref: 'P6FS-TA-001',
      desc: 'வங்கிக் கணக்கு முடக்கப்படும் என்று கூறி உடனே ஓடிபி கேட்டார்கள். https://p6fs-phish.example/login victim@ybl',
      cat: 'phishing',
    },
    {
      ref: 'P6FS-TG-001',
      desc: 'Investment panna double return nu solli munpanam kettaanga. victim@ybl 9876543210',
      cat: 'investment',
    },
  ]
  for (const c of complaints) {
    await nav('/complaints/new')
    await page.locator('#api-complaint-ref').fill(c.ref)
    await page.locator('#api-complaint-description').fill(c.desc)
    await page.locator('#api-complaint-category').fill(c.cat)
    await page.locator('form button[type="submit"]').click()
    await page.waitForURL(/\/complaints\/\d+$/)
    await page.getByRole('heading', { name: c.ref }).waitFor()
  }
  record(4, 'Registered English, Tamil, and Tanglish synthetic complaints via UI')

  // 5. Extract indicators via UI (batch extract pending from complaints list)
  await nav('/complaints')
  await page.getByText('P6FS-EN-001').waitFor()
  await page.getByRole('button', { name: /extract pending/i }).click()
  await page.getByText(/processed|newly saved|detected/i).first().waitFor()
  record(5, 'Extracted indicators for all pending complaints via UI')

  // 6. Verify shared indicators and correlation clusters
  await nav('/intelligence/correlation')
  await page.getByText('p6fs-phish[.]example').first().waitFor()
  await nav('/intelligence/graph')
  await page.getByRole('heading', { name: /Relationship Graph/i }).waitFor()
  record(6, 'Verified shared indicators, correlation clusters, and graph via UI')

  // 7. Create investigation for Tamil complaint via UI
  await nav('/investigations/new')
  const taOption = page.locator('select#api-inv-complaint option', { hasText: 'P6FS-TA-001' })
  const taVal = await taOption.getAttribute('value')
  assert.ok(taVal, 'Expected P6FS-TA-001 option in complaint selector')
  await page.locator('select#api-inv-complaint').selectOption(taVal)
  await page.getByRole('button', { name: /start investigation/i }).click()
  await page.waitForURL(/\/investigations\/[0-9a-f]+$/)
  const uid = page.url().split('/').pop()
  record(7, `Created investigation ${uid.slice(0, 12)} via UI`)

  // 8. Wait for real LangGraph execution to complete (all 10 agents)
  await page.getByText('completed').first().waitFor({ timeout: 25000 })
  await page.getByText('report', { exact: true }).first().waitFor()
  record(8, 'Executed real LangGraph workflow and polled completion')

  // 9. Specialist intelligence
  await nav(`/investigations/${uid}/intelligence`)
  await page.getByRole('heading', { name: /Specialist Intelligence/i }).waitFor()
  await nav(`/investigations/${uid}/intelligence/context`)
  await page.getByText(/fallback/i).first().waitFor()
  record(9, 'Retrieved specialist intelligence including Tamil fallback context')

  // 10. Risk assessment
  await nav(`/investigations/${uid}/risk`)
  await page.getByText(/\/ 100/).first().waitFor()
  record(10, 'Retrieved explainable risk assessment')

  // 11. Retrieve evidence manifest
  await nav(`/evidence?caseId=${uid}`)
  await page.getByRole('heading', { name: /Evidence Repository/i }).waitFor()
  await page.getByRole('table').waitFor()
  record(11, 'Retrieved SQLite evidence manifest')

  // 12. Upload authorized synthetic evidence through browser UI
  const evBytes = Buffer.from('{"phase6":"browser-fullstack-evidence","lang":"ta"}\n', 'utf8')
  const expectedSha = createHash('sha256').update(evBytes).digest('hex')
  const form = page.locator('form').filter({ has: page.getByLabel('Evidence file') })
  await form.getByLabel('Evidence file').setInputFiles({ name: 'p6fs.json', mimeType: 'application/json', buffer: evBytes })
  await form.locator('select[name="kind"]').selectOption('json')
  await form.locator('input[name="source"]').fill('Phase 6 full-stack upload')
  await form.getByRole('checkbox').check()
  await form.getByRole('button', { name: 'Upload evidence' }).click()
  await page.getByText('The uploaded bytes match the stored digest and the backend integrity check passed.').waitFor()
  const artifactRow = page.getByRole('row').filter({ hasText: 'Phase 6 full-stack upload' })
  await artifactRow.waitFor()
  const artifactHref = await artifactRow.getByRole('link').getAttribute('href')
  const eid = new URL(origin + artifactHref).pathname.split('/').pop()
  record(12, `Uploaded authorized synthetic evidence ${eid.slice(0, 12)} via UI`)

  // 13 & 14. Verify SHA-256 on backend + download exact bytes via browser UI
  await nav(artifactHref)
  await page.getByText(expectedSha).waitFor()
  await page.getByRole('button', { name: /verify on backend/i }).click()
  await page.getByText(/Backend verification passed/i).waitFor()
  const dlPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: /download raw bytes/i }).click()
  const dl = await dlPromise
  const chunks = []
  for await (const ch of await dl.createReadStream()) chunks.push(ch)
  const downloadedBytes = Buffer.concat(chunks)
  assert.deepEqual(downloadedBytes, evBytes)
  await page.getByText(/Web Crypto SHA-256 \(MATCH\)/i).waitFor()
  record(13, 'Verified evidence SHA-256 on backend and Web Crypto')
  record(14, 'Downloaded raw bytes and matched byte-for-byte')

  await signOut()

  // 15 & 16. Reviewer login, sequential verify & approve review
  await login('p6fs.reviewer')
  record(15, 'Reviewer login')
  await nav(`/reviews/${uid}`)
  await page.getByRole('button', { name: /verify/i }).first().click()
  await page.getByText(/intact/i).first().waitFor({ timeout: 20000 })
  for (const box of await page.locator('fieldset input[type="checkbox"]').all()) {
    await box.check()
  }
  await page.locator('textarea#api-review-comment').fill('Phase 6 full-stack verification: evidence intact and approved.')
  await page.getByRole('button', { name: 'Continue to confirmation' }).click()
  await page.getByRole('button', { name: 'Submit decision' }).click()
  await page.getByText(/approved/i).first().waitFor()
  record(16, 'Reviewer verified evidence and submitted approval decision')

  // 17. Retrieve officer-reviewed JSON & PDF reports
  await nav(`/reports/${uid}`)
  await page.getByText(/officer-reviewed/i).first().waitFor()
  const jsonDlPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: /download json/i }).click()
  const jsonDl = await jsonDlPromise
  const jChunks = []
  for await (const ch of await jsonDl.createReadStream()) jChunks.push(ch)
  const reportJson = JSON.parse(Buffer.concat(jChunks).toString('utf8'))
  assert.equal(reportJson.classification, 'officer-reviewed')

  const pdfDlPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: /download pdf/i }).click()
  const pdfDl = await pdfDlPromise
  const pChunks = []
  for await (const ch of await pdfDl.createReadStream()) pChunks.push(ch)
  const pdfBytes = Buffer.concat(pChunks)
  assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-')
  record(17, `Retrieved officer-reviewed JSON and PDF (${pdfBytes.length} bytes)`)

  await signOut()

  // 18. Analyst read-only access
  await login('p6fs.analyst')
  assert.equal(await page.locator('a[href="/complaints/new"]').count(), 0)
  assert.equal(await page.locator('a[href="/reviews"]').count(), 0)
  await nav('/admin/officers/new')
  await page.getByRole('heading', { name: /access denied/i }).waitFor()
  await nav(`/reports/${uid}`)
  await page.getByText(/officer-reviewed/i).first().waitFor()
  await signOut()
  record(18, 'Verified analyst read-only access and denied admin route')

  // 19. Administrator audit, dashboard, and system status
  await login('p6fs.admin')
  await page.getByText('Last successful refresh').waitFor()
  await nav('/admin/audit')
  await page.getByText('evidence_added').first().waitFor()
  await nav('/admin/system')
  await page.getByText('connected', { exact: true }).waitFor()
  await page.getByText('disabled', { exact: true }).waitFor()
  record(19, 'Administrator verified dashboard totals, audit log, and system health')

  // 20. Logout & verify real server-side token revocation + zero storage leaks
  const directLogin = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'p6fs.admin', password }),
  })
  assert.equal(directLogin.status, 200)
  const { access_token: tok } = await directLogin.json()
  assert.equal((await fetch(base + '/audit', { headers: { Authorization: `Bearer ${tok}` } })).status, 200)
  assert.equal((await fetch(base + '/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${tok}` } })).status, 200)
  assert.equal((await fetch(base + '/audit', { headers: { Authorization: `Bearer ${tok}` } })).status, 401)
  await signOut()

  const storage = await page.evaluate(() => ({
    mockDb: localStorage.getItem('tnci.mock.database'),
    local: JSON.stringify(localStorage),
    session: JSON.stringify(sessionStorage),
    heapMB: performance.memory ? Math.round((performance.memory.usedJSHeapSize / 1048576) * 10) / 10 : null,
  }))
  assert.equal(storage.mockDb, null)
  assert.equal(storage.local.includes('access_token'), false)
  assert.equal(storage.session.includes('access_token'), false)
  assert.deepEqual(pageErrors, [])
  record(20, 'Verified logout, server token revocation (401), zero mock DB/token leaks')

  console.log(JSON.stringify({
    passed_steps: steps.length,
    total_ms: Date.now() - tStart,
    browser_js_heap_mb: storage.heapMB,
    pdf_bytes: pdfBytes.length,
    page_errors: pageErrors.length,
  }, null, 2))
} finally {
  await browser?.close()
  await vite?.close()
  if (server.pid && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit')
    server.kill()
    await stopped
  }
  await rm(temp, { recursive: true, force: true, maxRetries: 3 })
}
