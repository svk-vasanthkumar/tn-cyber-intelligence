import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const origin = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  const requests = []
  const errors = []
  page.on('request', (req) => requests.push(req.url()))
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(origin + '/settings')
  await page.getByRole('button', { name: /admin_demo/ }).click()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('heading', { name: 'Prototype Data' }).waitFor()
  const results = await page.evaluate(async () => {
    const assert = (ok, label) => {
      if (!ok) throw Error(label)
    }
    const expectError = async (action, status) => {
      try {
        await action()
      } catch (error) {
        assert(
          error.status === status,
          'Unexpected error ' + error.status + ' wanted ' + status,
        )
        return
      }
      throw Error('Expected error ' + status)
    }
    const url = '/src/services/index.ts'
    const { services: s } = await import(url)
    const admin = { officerId: 'OFF-0' },
      investigator = { officerId: 'OFF-1' },
      reviewer = { officerId: 'OFF-2' }
    const key = 'tnci.mock.database'
    const snapshot = await s.prototype.info()
    const counts = snapshot.counts
    assert(
      counts.complaints === 40 &&
        counts.indicators === 112 &&
        counts.occurrences === 208 &&
        counts.clusters === 8 &&
        counts.investigations === 12,
      'Seed counts',
    )
    const seedUrl = '/src/services/mock/seed.ts'
    const { seed } = await import(seedUrl)
    const original = JSON.stringify({
      version: 1,
      data: await seed(),
      config: { latencyMs: 0, scenario: 'normal' },
    })
    const authUrl = '/src/store/auth.ts'
    const { useAuth } = await import(authUrl)
    const switchTo = async (username) => {
      useAuth.getState().logout(true)
      await useAuth.getState().login(username, 'Demo@123')
    }
    const schema = '/src/services/mock/validate.ts'
    const { validateDb } = await import(schema)
    validateDb(JSON.parse(original).data)
    const corrupted = JSON.parse(original).data
    corrupted.occurrences[0].complaintId = 'missing'
    await expectError(() => validateDb(corrupted), 422)
    const session = await s.authentication.verify(' ADMIN_DEMO ', 'Demo@123')
    assert(
      session.officer.role === 'administrator' &&
        !('password' in session.officer) &&
        !('token' in session),
      'Sanitized demo session',
    )
    await expectError(() => s.authentication.verify('admin_demo', 'bad'), 401)
    await s.officers.setActive('OFF-3', false, admin)
    await expectError(
      () => s.authentication.verify('analyst_demo', 'Demo@123'),
      403,
    )
    await expectError(
      () =>
        s.officers.create(
          {
            name: 'Sample',
            username: 'admin_demo',
            role: 'analyst',
            active: true,
          },
          admin,
        ),
      409,
    )
    await switchTo('investigator_demo')
    const input = {
      reference: 'TEST-LOCAL',
      description: 'This is a synthetic complaint',
      category: 'banking',
      source: 'manual',
      district: 'Salem',
      language: 'en',
    }
    const row = await s.complaints.create(input, investigator)
    assert(
      (await s.complaints.get(row.id)).description === input.description,
      'Complaint retrieval',
    )
    await s.complaints.update(
      row.id,
      { ...input, description: 'Synthetic update' },
      investigator,
    )
    assert(
      (await s.complaints.get(row.id)).description === 'Synthetic update',
      'Complaint update',
    )
    await expectError(
      () =>
        s.complaints.create(
          { ...input, reference: 'test-local' },
          investigator,
        ),
      409,
    )
    await expectError(
      () => s.complaints.create({ ...input, description: 'x' }, investigator),
      422,
    )
    await expectError(() => s.complaints.create(input, reviewer), 403)
    await expectError(() => s.complaints.get('missing'), 404)
    const list = await s.complaints.list({
      search: 'TN-DEMO',
      filter: { district: 'Chennai' },
      sort: { field: 'reference', direction: 'desc' },
      limit: 2,
      offset: 1,
    })
    assert(
      list.total === 5 &&
        list.items.length === 2 &&
        list.items[0].reference > list.items[1].reference,
      'Search/filter/sort/page',
    )
    const summary = await s.dashboard.summary()
    assert(
      summary.totalComplaints === 41 &&
        summary.totalIndicators === counts.indicators &&
        summary.pendingReviews === 0,
      'Dashboard aggregation',
    )
    const queued = await s.investigations.start(
      { kind: 'complaint', complaintId: row.id },
      investigator,
    )
    assert(
      (await s.investigations.cancel(queued.id, investigator)).status ===
        'cancelled',
      'Cancellation',
    )
    await expectError(
      () => s.investigations.cancel(queued.id, investigator),
      409,
    )
    await expectError(() => s.complaints.remove(row.id, investigator), 409)
    const disposable = await s.complaints.create(
      { ...input, reference: 'DISPOSABLE' },
      investigator,
    )
    await s.complaints.remove(disposable.id, investigator)
    await expectError(() => s.complaints.get(disposable.id), 404)
    await switchTo('reviewer_demo')
    await expectError(
      () => s.reviews.decide(queued.id, 'returned', 'Invalid state', reviewer),
      409,
    )
    const verdict = await s.reviews.decide(
      'INV-8',
      'approved',
      'Synthetic evidence accepted',
      reviewer,
    )
    assert(verdict.decision === 'approved', 'Review decision')
    await switchTo('investigator_demo')
    const evidence = await s.evidence.get('INV-0-E0')
    const good = await s.evidence.verify(evidence.id, investigator)
    assert(
      good.intact && good.computedSha256 === evidence.sha256,
      'Evidence digest',
    )
    const tampered = JSON.parse(localStorage.getItem(key))
    tampered.data.contents.find(
      (item) => item.id === evidence.contentReference,
    ).text += ' altered'
    localStorage.setItem(key, JSON.stringify(tampered))
    assert(
      !(await s.evidence.verify(evidence.id, investigator)).intact,
      'Tampered content detection',
    )
    await expectError(() => s.evidence.download(evidence.id), 409)
    await switchTo('admin_demo')
    const audit = await s.audit.list(
      { filter: { resourceType: 'complaint' } },
      admin,
    )
    assert(
      audit.items.some((row) => row.outcome === 'denied') &&
        audit.items.some((row) => row.action === 'update'),
      'Business auditing',
    )
    const raw = localStorage.getItem(key)
    assert(!raw.includes('Demo@123'), 'Credential absent from persistence')
    await s.notifications.mark('NOTICE-0')
    assert((await s.notifications.unread()) === 2, 'Notification state changed')
    await s.prototype.configure({ latencyMs: 300, scenario: 'normal' })
    const start = performance.now()
    await s.complaints.list()
    assert(performance.now() - start >= 290, 'Normal latency')
    for (const [scenario, status, action] of [
      ['unavailable', 503, () => s.complaints.list()],
      ['validation', 422, () => s.complaints.create(input, admin)],
      ['denied', 403, () => s.complaints.update(row.id, input, admin)],
      ['missing', 404, () => s.complaints.get(row.id)],
      ['duplicate', 409, () => s.complaints.create(input, admin)],
      ['internal', 500, () => s.complaints.list()],
    ]) {
      await s.prototype.configure({ latencyMs: 0, scenario })
      await expectError(action, status)
    }
    for (const [scenario, reason] of [
      ['ai-unavailable', 'model_unavailable'],
      ['ai-timeout', 'timeout'],
    ]) {
      await s.prototype.configure({ latencyMs: 0, scenario })
      assert(
        (await s.intelligence.context('INV-0')).fallbackReason === reason,
        'AI fallback',
      )
    }
    await s.prototype.configure({ latencyMs: 0, scenario: 'normal' })
    await expectError(() => s.prototype.reset('seed', false), 400)
    return { counts, hash: good.computedSha256, original }
  })
  await page.reload()
  await page.getByRole('heading', { name: 'Prototype Data' }).waitFor()
  await page.getByRole('button', { name: 'Dark', exact: true }).first().click()
  await page.locator('html[data-theme=dark]').waitFor()
  await page.evaluate(async () => {
    const url = '/src/services/index.ts'
    const { services } = await import(url)
    if ((await services.notifications.unread()) !== 2)
      throw Error('Notification state lost on reload')
    if ((await services.dashboard.summary()).totalComplaints !== 41)
      throw Error('Complaint state lost on reload')
  })
  await page
    .getByRole('button', { name: 'Reset demo data', exact: true })
    .click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cancel', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Reset demo data', exact: true })
    .click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirm replacement', exact: true })
    .click()
  await page.getByText('Demo business records cleared.').waitFor()
  await page.locator('html[data-theme=dark]').waitFor()
  const afterReset = await page.evaluate(async () => {
    const url = '/src/services/index.ts'
    return (await (await import(url)).services.dashboard.summary())
      .totalComplaints
  })
  assert.equal(afterReset, 0)
  await page
    .getByRole('button', { name: 'Reload sample dataset', exact: true })
    .click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirm replacement', exact: true })
    .click()
  await page.getByText('Sample dataset restored.').waitFor()
  assert.equal(
    await page.evaluate(() => localStorage.getItem('tnci.mock.database')),
    results.original,
  )
  await page.evaluate(() =>
    localStorage.setItem('tnci.mock.database', 'broken-json'),
  )
  await page.reload()
  await page.getByRole('heading', { name: 'Officer sign-in' }).waitFor()
  await page
    .getByText('The stored session could not be restored.', { exact: false })
    .waitFor()
  await page.getByRole('button', { name: /admin_demo/ }).click()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page
    .getByText('Stored demo data could not be opened.', { exact: false })
    .waitFor()
  assert.equal(
    await page.evaluate(() => localStorage.getItem('tnci.mock.database')),
    'broken-json',
  )
  // Restore the saved fixture in this isolated browser context after verifying fail-closed recovery.
  await page.evaluate(
    (raw) => localStorage.setItem('tnci.mock.database', raw),
    results.original,
  )
  assert.equal(
    await page.evaluate(() => localStorage.getItem('tnci.mock.database')),
    results.original,
  )
  assert.deepEqual(errors, [])
  assert.deepEqual(
    requests.filter(
      (url) => !url.startsWith(origin + '/') || url.includes('/api/'),
    ),
    [],
  )
  console.log(
    'PASS: mock services, SHA-256 and tamper detection, persistence, permissions, scenarios, confirmation, preference preservation, recovery and zero API requests',
  )
  console.log(
    JSON.stringify({ counts: results.counts, verifiedSha256: results.hash }),
  )
} finally {
  await browser.close()
}
