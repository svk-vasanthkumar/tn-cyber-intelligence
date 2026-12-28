import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const backend = fileURLToPath(new URL('../../backend/', import.meta.url))
const python = process.env.TN_TEST_PYTHON || path.join(backend, process.platform === 'win32' ? 'venv/Scripts/python.exe' : 'venv/bin/python')
const temp = await mkdtemp(path.join(tmpdir(), 'tnci-phase57-'))
const password = randomBytes(24).toString('hex')
const env = {
  ...process.env, TN_DB_PATH: path.join(temp, 'isolated.sqlite3'), TN_OLLAMA_ENABLED: '0',
  TN_TEST_ARTIFACTS: temp, TN_TEST_PASSPHRASE: password,
}
const server = spawn(python, ['-u', '-c', `
import os
import socket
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
    enroll(db, NewOfficer(username="phase57.admin", password=os.environ.pop("TN_TEST_PASSPHRASE"), role="administrator"), "bootstrap")

import uvicorn
from main import app
with socket.socket() as listener:
    listener.bind(("127.0.0.1", 0))
    listener.listen()
    print(f"PORT {listener.getsockname()[1]}", flush=True)
    uvicorn.Server(uvicorn.Config(app, log_level="error", access_log=False)).run(sockets=[listener])
`], { cwd: backend, env, stdio: ['ignore', 'pipe', 'inherit'] })

let vite
let browser
const apiPrefix = '/api/v1'
const adminUser = 'phase57.admin'
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

try {
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('FastAPI startup timed out')), 30000)
    function fail(error) {
      clearTimeout(timeout)
      reject(error)
    }
    server.once('error', fail)
    server.once('exit', (code) => fail(new Error(`FastAPI exited with status ${code}`)))
    let output = ''
    server.stdout.on('data', (chunk) => {
      output += chunk.toString()
      const match = /^PORT (\d+)$/m.exec(output)
      if (match) {
        clearTimeout(timeout)
        resolve(Number(match[1]))
      }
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

  async function api(endpoint, expected, { data, token, method = data ? 'POST' : 'GET' } = {}) {
    const response = await fetch(base + endpoint, {
      method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(data && { 'Content-Type': 'application/json' }) },
      body: data ? JSON.stringify(data) : undefined,
    })
    assert.equal(response.status, expected, endpoint)
    return response.json()
  }

  const login = (username) => api('/auth/login', 200, { data: { username, password } })
  const schema = await (await fetch(target + '/openapi.json')).json()
  const methods = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'])
  assert.equal(Object.values(schema.paths).flatMap((entry) => Object.keys(entry).filter((key) => methods.has(key))).length, 37)
  await api('/health', 200)
  const admin = (await login(adminUser)).access_token
  for (const role of ['investigator', 'reviewer', 'analyst']) {
    const username = 'phase57.' + role
    assert.deepEqual(await api('/auth/officers', 201, { token: admin, data: { username, password, role } }), { username, role })
  }
  await api('/auth/officers', 409, { token: admin, data: { username: 'phase57.analyst', password, role: 'analyst' } })
  const investigator = (await login('phase57.investigator')).access_token
  const reviewer = (await login('phase57.reviewer')).access_token
  const analyst = (await login('phase57.analyst')).access_token
  for (const token of [investigator, reviewer, analyst]) {
    await api('/auth/officers', 403, { token, data: { username: 'phase57.denied', password, role: 'analyst' } })
    await api('/audit', 403, { token })
    await api('/dashboard', 200, { token })
  }
  const complaint = await api('/complaints/', 201, {
    token: investigator, data: {
      complaint_ref: 'PHASE57-001', description: 'Synthetic report mentions https://example.test/fixture and demo@example.test.',
      category: 'Synthetic',
    },
  })
  await api('/indicators/extract/' + complaint.id, 200, { token: investigator, method: 'POST' })
  const investigation = await api('/investigations', 202, { token: investigator, data: { complaint_id: complaint.id } })
  for (let i = 0; i < 60; i++) {
    const current = await api('/investigations/' + investigation.id, 200, { token: reviewer })
    if (['completed', 'partial', 'failed'].includes(current.status)) break
    await wait(250)
  }
  const uploadPath = `/investigations/${investigation.id}/evidence`
  const original = Buffer.from('{"fixture":"Phase 5.8"}\n')
  const data = { kind: 'json', source: 'Phase 5.8 integration fixture', content_base64: original.toString('base64') }
  await api(uploadPath, 403, { token: analyst, data })
  await api(uploadPath, 403, { token: reviewer, data })
  await api(uploadPath, 401, { data })
  await api('/investigations/missing/evidence', 404, { token: investigator, data })
  for (const invalid of [{ kind: 'unknown' }, { source: '' }, { source: undefined }, { content_base64: '!!!!' }]) {
    await api(uploadPath, 422, { token: investigator, data: { ...data, ...invalid } })
  }
  for (const size of [4_194_304, 4_194_305]) {
    const boundary = await api(uploadPath, size === 4_194_304 ? 201 : 422, {
      token: investigator,
      data: { kind: 'synthetic_html', source: 'Size boundary', content_base64: Buffer.alloc(size, 'x').toString('base64') },
    })
    if (size === 4_194_304) assert.equal(boundary.size, size)
  }
  await api(uploadPath, 422, { token: investigator, data: { ...data, content_base64: '' } })
  const uploaded = await api(uploadPath, 201, { token: investigator, data })
  assert.equal(uploaded.size, original.length)
  assert.equal(uploaded.case_id, investigation.id)
  assert.equal(uploaded.source, data.source)
  assert.deepEqual(await api(`/evidence/${uploaded.id}/verify`, 200, { token: investigator }), { intact: true })
  const downloaded = await fetch(`${base}/evidence/${uploaded.id}/download`, {
    headers: { Authorization: `Bearer ${investigator}` },
  })
  assert.equal(downloaded.status, 200)
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), original)
  browser = await chromium.launch({ channel: 'chrome' })
  const uploadPage = await browser.newPage()
  await uploadPage.goto(origin + '/login')
  await uploadPage.getByRole('textbox', { name: /username/i }).fill('phase57.investigator')
  await uploadPage.getByLabel('Password', { exact: true }).fill(password)
  await uploadPage.getByRole('button', { name: 'Sign in', exact: true }).click()
  await uploadPage.waitForURL('**/dashboard')
  await uploadPage.evaluate((uid) => {
    window.history.pushState({}, '', '/evidence?caseId=' + encodeURIComponent(uid))
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, investigation.id)
  await uploadPage.getByLabel('Evidence file').setInputFiles({
    name: 'synthetic.json', mimeType: 'application/json', buffer: original,
  })
  const uploadForm = uploadPage.locator('form').filter({ has: uploadPage.getByLabel('Evidence file') })
  await uploadForm.locator('select[name="kind"]').selectOption('json')
  await uploadForm.locator('input[name="source"]').fill('Browser fixture')
  await uploadForm.getByRole('checkbox').check()
  let releaseUpload
  const uploadGate = new Promise((resolve) => { releaseUpload = resolve })
  let dispatched = 0
  const uploadUrl = '**/api/v1' + uploadPath
  await uploadPage.route(uploadUrl, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    dispatched++
    await uploadGate
    await route.continue()
  })
  await uploadForm.getByRole('button', { name: 'Upload evidence' }).click()
  await uploadPage.waitForFunction(() => document.querySelector('form fieldset:disabled'))
  await uploadForm.evaluate((form) => {
    form.requestSubmit()
    form.requestSubmit()
  })
  await uploadPage.keyboard.press('Enter')
  assert.equal(await uploadForm.getByRole('button', { name: 'Upload evidence' }).isDisabled(), true)
  assert.equal(await uploadForm.getByRole('checkbox').isDisabled(), true)
  releaseUpload()
  await uploadPage.getByText('The uploaded bytes match the stored digest and the backend integrity check passed.').waitFor()
  assert.equal(dispatched, 1)
  await uploadPage.unroute(uploadUrl)

  for (const persist of [false, true]) {
    const source = persist ? 'Committed before response loss' : 'Timed out before dispatch'
    let requests = 0
    let manifestReads = 0
    let resolveStarted
    const started = new Promise((resolve) => { resolveStarted = resolve })
    let releaseTimeout
    const timeoutGate = new Promise((resolve) => { releaseTimeout = resolve })
    await uploadPage.clock.install()
    await uploadPage.route(uploadUrl, async (route) => {
      if (route.request().method() === 'GET') {
        manifestReads++
        return route.continue()
      }
      requests++
      if (persist) {
        const response = await route.fetch()
        assert.equal(response.status(), 201)
        resolveStarted()
      } else {
        resolveStarted()
        await timeoutGate
      }
      await route.abort().catch(() => {})
    })
    await uploadForm.locator('input[type=file]').setInputFiles({ name: 'timeout.json', mimeType: 'application/json', buffer: original })
    await uploadForm.locator('input[name=source]').fill(source)
    await uploadForm.locator('select[name=kind]').selectOption('json')
    await uploadForm.getByRole('checkbox').check()
    await uploadForm.getByRole('button', { name: 'Upload evidence' }).click()
    await started
    if (!persist) await uploadPage.clock.fastForward(61_000)
    await uploadPage.getByText(/Upload was not confirmed/).waitFor()
    releaseTimeout()
    const manifest = await api(uploadPath, 200, { token: investigator })
    assert.equal(manifest.filter((item) => item.source === source).length, Number(persist))
    if (persist) await uploadPage.getByRole('cell', { name: source }).waitFor()
    else assert.equal(await uploadPage.getByRole('cell', { name: source }).count(), 0)
    assert.equal(await uploadForm.getByRole('checkbox').isChecked(), false)
    assert.equal(await uploadForm.getByRole('button', { name: 'Upload evidence' }).isEnabled(), true)
    await uploadForm.getByRole('button', { name: 'Upload evidence' }).click()
    assert.equal(requests, 1)
    assert.ok(manifestReads > 0)
    await uploadPage.unroute(uploadUrl)
  }
  console.log('Upload dispatch and uncertainty passed: delayed real POST, fixture timeout before dispatch, real persistence with intercepted response loss.')
  let expiredPosts = 0
  await uploadPage.route(uploadUrl, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    expiredPosts++
    await route.fulfill({ status: 401, json: { detail: 'Sign in required' } })
  })
  await uploadForm.getByRole('checkbox').check()
  await uploadForm.getByRole('button', { name: 'Upload evidence' }).click()
  await uploadPage.waitForURL('**/session-expired')
  assert.equal(await uploadPage.locator('input[type=file]').count(), 0)
  assert.equal(await uploadPage.getByText(/backend integrity check passed/).count(), 0)
  assert.equal(expiredPosts, 1)
  assert.equal(await uploadPage.evaluate(() => [localStorage, sessionStorage].some((storage) =>
    Object.values(storage).some((value) => value.includes('fixture":"Phase 5.8') || value.includes('eyJmaXh0dXJlIjoiUGhhc2UgNS44')))), false)
  await uploadPage.unroute(uploadUrl)
  await uploadPage.goto(origin + '/login')
  await uploadPage.locator('input[autocomplete="username"]').fill('phase57.investigator')
  await uploadPage.locator('input[type=password]').fill(password)
  await uploadPage.locator('form button[type=submit]').click()
  await uploadPage.waitForURL('**/dashboard')
  await uploadPage.evaluate((uid) => {
    window.history.pushState({}, '', '/evidence?caseId=' + encodeURIComponent(uid))
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, investigation.id)
  async function scanUpload(page) {
    const form = page.locator('form').filter({ has: page.locator('input[type=file]') })
    await form.waitFor()
    await form.locator('input[type=file]').setInputFiles({
      name: 'long-filename-'.repeat(12) + '.json', mimeType: 'application/json', buffer: original,
    })
    await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Upload overflow at ${width}px`)
      const violations = await page.evaluate(async () => (await window.axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })).violations.map(({ id, nodes }) => [id, nodes.map(({ target }) => target)]))
      assert.deepEqual(violations, [], `Upload axe at ${width}px`)
    }
    await form.locator('input[type=file]').focus()
    await page.keyboard.press('Tab')
    assert.equal(await page.locator(':focus').getAttribute('name'), 'kind')
  }
  await scanUpload(uploadPage)
  let switchIntercepted
  const switchStarted = new Promise((resolve) => { switchIntercepted = resolve })
  let completeSwitch
  const switchGate = new Promise((resolve) => { completeSwitch = resolve })
  let switchPosts = 0
  await uploadPage.route(uploadUrl, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    switchPosts++
    switchIntercepted()
    await switchGate
    await route.fulfill({ status: 401, json: { detail: 'Previous session' } }).catch(() => {})
  })
  await uploadForm.locator('input[name=source]').fill('Previous account fixture')
  await uploadForm.getByRole('checkbox').check()
  await uploadForm.getByRole('button', { name: 'Upload evidence' }).click()
  await switchStarted
  await uploadPage.locator('.shell-officer .menu-trigger').click()
  await uploadPage.getByRole('menuitem', { name: 'Sign out' }).click()
  await uploadPage.getByRole('heading', { name: 'Officer sign-in' }).waitFor()
  await uploadPage.locator('input[autocomplete="username"]').fill('phase57.analyst')
  await uploadPage.locator('input[type=password]').fill(password)
  await uploadPage.locator('form button[type=submit]').click()
  await uploadPage.waitForURL(/\/(dashboard|evidence)$/)
  completeSwitch()
  await uploadPage.unroute(uploadUrl, undefined)
  await uploadPage.evaluate((uid) => {
    window.history.pushState({}, '', '/evidence?caseId=' + encodeURIComponent(uid))
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, investigation.id)
  await uploadPage.getByRole('table').waitFor()
  assert.equal(await uploadPage.locator('input[type=file], input[name=source]').count(), 0)
  assert.equal(await uploadPage.getByText(/Upload was not confirmed|backend integrity check passed/).count(), 0)
  assert.equal(switchPosts, 1)
  console.log('Account switching fixture: old upload response released after investigator logout and analyst login; analyst evidence view remained available without upload state.')
  await uploadPage.evaluate(() => localStorage.setItem('tnci.preferences',
    JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: true, sidebarCollapsed: false })))
  await uploadPage.goto(origin + '/login')
  await uploadPage.locator('input[autocomplete="username"]').fill('phase57.investigator')
  await uploadPage.locator('input[type=password]').fill(password)
  await uploadPage.locator('form button[type=submit]').click()
  await uploadPage.waitForURL('**/dashboard')
  await uploadPage.evaluate((uid) => {
    window.history.pushState({}, '', '/evidence?caseId=' + encodeURIComponent(uid))
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, investigation.id)
  assert.equal(await uploadPage.locator('html').getAttribute('lang'), 'ta')
  await scanUpload(uploadPage)
  console.log('Upload accessibility: 12 axe scans, zero violations across six widths in English and Tamil.')
  await uploadPage.close()
  await api(`/investigations/${investigation.id}/review`, 200, {
    token: reviewer, data: { decision: 'approved', comment: 'Synthetic review approved.' },
  })
  await api(uploadPath, 409, { token: investigator, data })
  await api(`/investigations/${investigation.id}/report`, 200, { token: analyst })
  const pdf = await fetch(`${base}/investigations/${investigation.id}/report.pdf`, {
    headers: { Authorization: `Bearer ${analyst}` },
  })
  assert.equal(pdf.status, 200)
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-')
  const stats = await api('/dashboard', 200, { token: admin })
  const evidence = await api(`/investigations/${investigation.id}/evidence`, 200, { token: admin })
  assert.ok(evidence.some((item) => item.id === uploaded.id && item.digest === uploaded.digest))
  const audit = await api('/audit?skip=0&limit=200', 200, { token: admin })
  assert.ok(audit.some((event) => event.action === 'evidence_added' && event.target === uploaded.id))
  assert.deepEqual(await api('/audit?skip=1&limit=1', 200, { token: admin }), audit.slice(1, 2))
  await api('/audit?limit=201', 422, { token: admin })
  for (const action of ['create_investigator', 'create_reviewer', 'create_analyst', 'denied', 'approved']) {
    assert.ok(audit.some((event) => event.action === action), action)
  }
  const persisted = spawnSync(python, ['-c', `
import os, sqlite3, json
with sqlite3.connect(os.environ["TN_DB_PATH"]) as db:
    counts = {table: db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
              for table in ("complaints", "indicators", "cases", "artifacts", "audit_events")}
    print(json.dumps(counts))
`], { cwd: backend, env, encoding: 'utf8' })
  assert.equal(persisted.status, 0, persisted.stderr)
  const counts = JSON.parse(persisted.stdout)
  assert.equal(stats.total_complaints, counts.complaints)
  assert.equal(stats.total_indicators, counts.indicators)
  assert.equal(Object.values(stats.investigations).reduce((total, n) => total + n, 0), counts.cases)
  assert.equal(evidence.length, counts.artifacts)
  assert.equal(audit.length, counts.audit_events)
  assert.equal(stats.ollama.available, false)
  assert.equal(stats.ollama.reason, 'disabled')
  await api('/auth/logout', 200, { token: admin, method: 'POST' })
  await api('/audit', 401, { token: admin })
  console.log('Real FastAPI workflow, dashboard totals, audit persistence, RBAC, health and logout passed.')

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(origin + '/evidence?caseId=' + investigation.id)
  await page.waitForURL('**/login')
  await page.goto(origin + '/login')
  async function browserLogin(username) {
    await page.getByRole('textbox', { name: /username/i }).fill(username)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL((url) => url.pathname !== '/login')
    await navigate('/dashboard')
    await page.getByRole('heading', { name: 'Dashboard', level: 1 }).waitFor()
  }
  async function navigate(endpoint) {
    await page.evaluate((url) => {
      window.history.pushState({}, '', url)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, endpoint)
  }
  async function signOut() {
    await page.locator('.shell-officer .menu-trigger').click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await page.getByRole('heading', { name: 'Officer sign-in' }).waitFor()
  }
  async function axe() {
    if (!(await page.evaluate(() => Boolean(window.axe)))) {
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    }
    const violations = await page.evaluate(async () => (await window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })).violations.map(({ id, nodes }) => [id, nodes.map(({ target }) => target)]))
    assert.deepEqual(violations, [])
  }

  await browserLogin(adminUser)
  const complaints = page.locator('.dash-stat-card').filter({ hasText: 'Total complaints' })
  await complaints.getByText(String(counts.complaints), { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Refresh' }).click()
  await page.getByText('Last successful refresh').waitFor()
  await axe()
  await navigate('/admin/officers')
  await page.getByRole('link', { name: /create officer/i }).first().click()
  await axe()
  for (const duplicate of [false, true]) {
    await page.getByLabel('Officer username', { exact: true }).fill('phase57.browser')
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Repeat password').fill(password)
    await page.getByLabel('I confirm creation', { exact: false }).check()
    await page.getByRole('button', { name: /create officer/i }).click()
    await page.getByText(duplicate ? /already exists/i : /account created for phase57.browser/i).waitFor()
    assert.equal(await page.getByLabel('Password', { exact: true }).inputValue(), '')
  }
  await navigate('/admin/audit')
  const event = page.getByRole('row').filter({ hasText: 'create_investigator' }).filter({ hasText: 'phase57.browser' })
  await event.waitFor()
  await page.getByLabel(/filter loaded records/i).fill('phase57.browser')
  await axe()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: /export .* loaded records as JSON/i }).click()
  const download = await downloadPromise
  assert.equal(download.suggestedFilename(), 'audit-loaded-records.json')
  const exported = []
  for await (const chunk of await download.createReadStream()) exported.push(chunk)
  const records = JSON.parse(Buffer.concat(exported).toString('utf8'))
  assert.ok(records.some(({ action, target }) => action === 'create_investigator' && target === 'phase57.browser'))
  assert.ok(records.every((record) => Object.keys(record).sort().join(',') === 'action,actor,createdAt,id,target'))
  await event.getByRole('link').click()
  await page.getByText('phase57.browser', { exact: true }).waitFor()
  await navigate('/admin/audit/999999')
  await page.getByText(/direct links and refresh/i).waitFor()
  assert.equal(await page.getByText('phase57.browser', { exact: true }).count(), 0)
  await navigate('/admin/system')
  await page.getByText('connected', { exact: true }).waitFor()
  await page.getByText('disabled', { exact: true }).waitFor()
  await axe()
  await signOut()

  for (const role of ['investigator', 'reviewer', 'analyst']) {
    await browserLogin('phase57.' + role)
    if (role === 'investigator') await page.getByRole('link', { name: /new complaint/i }).first().waitFor()
    if (role === 'reviewer') await page.getByText('Recent cases awaiting review').waitFor()
    if (role === 'analyst') {
      await page.getByText('Total indicators', { exact: true }).waitFor()
      assert.equal(await page.locator('a[href="/complaints/new"]').count(), 0)
      for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
        await page.setViewportSize({ width, height: 900 })
        await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth + 1, null, { timeout: 3000 })
      }
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    await navigate('/admin/officers/new')
    await page.getByRole('heading', { name: 'Access denied', exact: false }).waitFor()
    await navigate('/evidence/' + uploaded.id + '?caseId=' + investigation.id)
    await page.getByText(data.source, { exact: true }).waitFor()
    await navigate('/evidence/missing?caseId=' + investigation.id)
    await page.getByText('missing', { exact: true }).waitFor()
    assert.equal(await page.getByText(data.source, { exact: true }).count(), 0)
    await navigate('/evidence/' + uploaded.id)
    await page.getByText(uploaded.id, { exact: true }).waitFor()
    assert.equal(await page.getByText(data.source, { exact: true }).count(), 0)
    await navigate('/unknown-phase58-route')
    await page.getByRole('heading', { name: 'Page not found' }).waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('tnci.mock.database')), null)
    await signOut()
  }
  await page.evaluate(() => localStorage.setItem('tnci.preferences',
    JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: true, sidebarCollapsed: false })))
  await page.reload()
  await page.waitForURL('**/login')
  await page.locator('input[autocomplete="username"]').fill(adminUser)
  await page.locator('input[type="password"]').fill(password)
  await page.locator('form button[type="submit"]').click()
  await page.waitForURL('**/dashboard')
  await page.locator('.dash-stat-card').first().waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'ta')
  await axe()
  await navigate('/admin/officers/new')
  await page.getByRole('main').locator('form').waitFor()
  await axe()
  await page.setViewportSize({ width: 390, height: 900 })
  await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth + 1, null, { timeout: 3000 })
  const returnedCase = await api('/investigations', 202, {
    token: investigator, data: { complaint_id: complaint.id },
  })
  const returnedPath = `/investigations/${returnedCase.id}`
  for (let attempt = 0; attempt < 60; attempt++) {
    const current = await api(returnedPath, 200, { token: investigator })
    if (['completed', 'partial', 'failed'].includes(current.status)) break
    await wait(250)
  }
  const awaiting = await api(returnedPath, 200, { token: investigator })
  assert.equal(awaiting.review_status, 'pending')
  assert.ok(['completed', 'partial'].includes(awaiting.status))
  await api(returnedPath + '/evidence', 201, { token: investigator, data })
  await api(returnedPath + '/review', 200, {
    token: reviewer, data: { decision: 'returned', comment: 'Synthetic case returned for clarification.' },
  })
  assert.equal((await api(returnedPath, 200, { token: investigator })).review_status, 'returned')
  const auditAdmin = (await login(adminUser)).access_token
  const manifestBefore = await api(returnedPath + '/evidence', 200, { token: investigator })
  const auditBefore = await api('/audit?limit=200', 200, { token: auditAdmin })
  await api(returnedPath + '/evidence', 409, { token: investigator, data })
  assert.deepEqual(await api(returnedPath + '/evidence', 200, { token: investigator }), manifestBefore)
  const auditAfter = await api('/audit?limit=200', 200, { token: auditAdmin })
  assert.deepEqual(auditAfter.filter(({ action }) => action === 'evidence_added'), auditBefore.filter(({ action }) => action === 'evidence_added'))
  await navigate('/evidence?caseId=' + returnedCase.id)
  await page.getByText(/returned/).first().waitFor()
  assert.equal(await page.locator('input[type=file]').count(), 0)
  console.log('Returned case: real upload before review, 409 after return, unchanged artifact and evidence_added lists, no connected upload control.')
  console.log('Real browser-through-Vite-proxy dashboard, officer creation, audit, health and role journeys passed.')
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
