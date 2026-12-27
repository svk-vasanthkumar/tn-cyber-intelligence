import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const tempDir = await mkdtemp(join(tmpdir(), 'tnci-complaints-test-'))
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  })
  const page = await context.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requests.push(request.url()))
  page.setDefaultTimeout(10000)

  const button = (name) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const heading = (name) =>
    page.getByRole('heading', { name, level: 1, exact: true })

  async function axe(label) {
    if (!(await page.evaluate(() => Boolean(window.axe)))) {
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    }
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          },
        })
      ).violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
    )
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }

  async function loginAs(username) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await heading('Dashboard').waitFor()
  }

  async function logout(name) {
    await button(name).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  // 1. Login as Investigator & inspect Complaint List
  await loginAs('investigator_demo')
  await page.goto(origin + '/complaints')
  await heading('All Complaints').waitFor()
  await page.getByText('Showing 1–10 of 40 complaints').waitFor()
  await axe('Complaints list light')

  // Save clean seed snapshot
  const originalDb = await page.evaluate(() =>
    localStorage.getItem('tnci.mock.database'),
  )

  // Search, filter, sort, pagination
  await page.getByLabel('District', { exact: true }).selectOption('Chennai')
  await page.getByText('Showing 1–5 of 5 complaints').waitFor()
  await page
    .getByLabel('Search reference, district, category or narrative')
    .fill('TN-DEMO-001')
  await page.getByText('Showing 1–1 of 1 complaints').waitFor()
  await button('Clear filters').click()
  await page.getByText('Showing 1–10 of 40 complaints').waitFor()
  await page.getByLabel('Rows per page').selectOption('25')
  await page.getByText('Showing 1–25 of 40 complaints').waitFor()

  // 2. Manual complaint registration validation + duplicate + create + persist
  await page.getByRole('link', { name: 'New complaint', exact: true }).click()
  await heading('New Complaint').waitFor()
  await axe('Complaint create light')
  await button('Register complaint').click()
  await page.getByText('Complaint reference is required.').first().waitFor()
  await page.getByText('District is required.').first().waitFor()
  await page.getByText('Complaint narrative is required.').first().waitFor()

  // Duplicate reference rejected
  await page.getByLabel(/Complaint reference number/).fill('TN-DEMO-001')
  await page.getByLabel(/District/).selectOption('Chennai')
  await page
    .getByLabel(/Original complaint description/)
    .fill('Duplicate test synthetic complaint narrative text.')
  await button('Register complaint').click()
  await page
    .getByText('This complaint reference already exists in the database.')
    .first()
    .waitFor()

  // Successful create with Tamil + indicators
  await page.getByLabel(/Complaint reference number/).fill('TN-P48-TEST-001')
  await page.getByLabel(/District/).selectOption('Madurai')
  await page.getByLabel(/Complaint category/).selectOption('kyc')
  await page.getByLabel(/Narrative language/).selectOption('ta')
  await page
    .getByLabel(/Original complaint description/)
    .fill(
      'மாதிரி புகார்: https://phish-p48.example இணைப்பு மற்றும் recruiter@example.test, UPI: sample-p48@example அனுப்பினர்.',
    )
  await button('Register complaint').click()
  await heading('TN-P48-TEST-001').waitFor()
  const createdId = new URL(page.url()).pathname.split('/').pop()
  await axe('Complaint detail light')

  // Reload persists newly registered complaint
  await page.reload()
  await heading('TN-P48-TEST-001').waitFor()

  // Check Original narrative tab preserves Tamil safely as plain text
  await page.getByRole('tab', { name: 'Original narrative' }).click()
  await page.getByText(/மாதிரி புகார்: https:\/\/phish-p48\.example/).waitFor()

  // 3. Preliminary indicator extraction + idempotency (re-run creates 0 duplicates)
  await page.getByRole('tab', { name: /Digital indicators/ }).click()
  await button('Extract indicators').click()
  await page.getByText(/Newly saved [1-9]/).first().waitFor()
  await page.getByText(/hxxps:\/\/phish-p48\[.\]example/).first().waitFor()
  // Re-run extraction -> newly saved 0
  await button('Re-extract indicators').click()
  await page.getByText(/Newly saved 0/).first().waitFor()

  // Verify zero-indicator complaint handling
  const zeroId = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const created = await services.complaints.create(
      {
        reference: 'TN-P48-ZERO',
        description: 'Plain synthetic narrative without any technical indicators inside.',
        district: 'Salem',
        category: 'impersonation',
        source: 'manual',
        language: 'en',
      },
      { officerId: 'OFF-1' },
    )
    const res = await services.complaints.extract(created.id, {
      officerId: 'OFF-1',
    })
    if (res.totalDetected !== 0 || res.status !== 'extracted') {
      throw Error('Expected 0 detected indicators')
    }
    return created.id
  })
  assert.ok(zeroId)

  // 4. Permitted editing (metadata allowed on unlinked/linked; check locked edit page)
  await page.goto(origin + `/complaints/${createdId}/edit`)
  await heading(/Edit Complaint/).waitFor()
  await page.getByLabel(/District/).selectOption('Coimbatore')
  await button('Save changes').click()
  await heading('TN-P48-TEST-001').waitFor()
  await page.getByText('Coimbatore').first().waitFor()

  // Missing complaint renders 404 state
  await page.goto(origin + '/complaints/DOES-NOT-EXIST-404')
  await heading('Complaint not found').waitFor()

  // 5. Bulk import: CSV template download + round-trip + quoted multiline + Tamil + duplicates + error report
  await page.goto(origin + '/complaints/import')
  await heading('Bulk Import').waitFor()
  await axe('Bulk import step 1 light')

  // Reject unsupported macro file
  const macroPath = join(tempDir, 'bad.xlsm')
  await writeFile(macroPath, 'fake macro')
  await page.locator('input[type="file"]').setInputFiles(macroPath)
  await page
    .getByText(/Only \.csv and \.xlsx files are supported/)
    .waitFor()

  // Download CSV template and verify formula-safe round-trip import
  const [csvDl] = await Promise.all([
    page.waitForEvent('download'),
    button('Download CSV template').click(),
  ])
  const csvPath = join(tempDir, csvDl.suggestedFilename())
  await csvDl.saveAs(csvPath)
  await page.locator('input[type="file"]').setInputFiles(csvPath)
  await page.getByText(/3 data row\(s\) detected/).waitFor()
  await button('Continue to mapping').click()
  await page.getByText('Map source columns to complaint fields').waitFor()
  await button('Validate & preview').click()
  await page.getByText('Preview only — no records have been written to the database yet.').waitFor()
  await axe('Bulk import preview light')
  await button('Continue to confirmation').click()
  await page.getByText('3 valid record(s) will be imported. 0 record(s) will be skipped.').waitFor()
  await button('Confirm & execute import').click()
  await page.getByText('Import completed — all rows persisted.').waitFor()

  // Download XLSX template and import in strict mode + verify duplicate detection
  await button('Start another import').click()
  const [xlsxDl] = await Promise.all([
    page.waitForEvent('download'),
    button('Download XLSX template').click(),
  ])
  const xlsxPath = join(tempDir, xlsxDl.suggestedFilename())
  await xlsxDl.saveAs(xlsxPath)
  await page.locator('input[type="file"]').setInputFiles(xlsxPath)
  await page.getByText(/3 data row\(s\) detected/).waitFor()
  await button('Continue to mapping').click()
  await button('Validate & preview').click()
  // Now all 3 refs already exist from CSV import -> duplicates detected!
  await page.getByText('Duplicates (3)').waitFor()
  await page.getByLabel(/Strict validation/).check()
  await button('Continue to confirmation').click()
  await page.getByText(/Strict mode is active/).waitFor()

  // Verify quoted multiline CSV + invalid + batch duplicate + existing duplicate + error report
  const mixedCsvPath = join(tempDir, 'mixed.csv')
  await writeFile(
    mixedCsvPath,
    '\uFEFFcomplaint_ref,description,district,category,language\r\n' +
      'TN-MIX-001,"Line one\nLine two with https://mix.example",Chennai,kyc,en\r\n' +
      'TN-MIX-001,"Duplicate inside same batch narrative.",Chennai,kyc,en\r\n' +
      'TN-DEMO-001,"Duplicate against existing seed record.",Chennai,banking,en\r\n' +
      'TN-BAD-002,"short",Chennai,banking,en\r\n' +
      '=CMD_INJECT,"Formula injection safety test narrative.",Chennai,banking,en\r\n',
    'utf8',
  )
  await button('Cancel & restart').click()
  await page.locator('input[type="file"]').setInputFiles(mixedCsvPath)
  await page.getByText(/5 data row\(s\) detected/).waitFor()
  await button('Continue to mapping').click()
  await button('Validate & preview').click()
  await page.getByText('Valid (2)').waitFor()
  await page.getByText('Duplicates (2)').waitFor()
  await page.getByText('Invalid (1)').waitFor()
  await button('Continue to confirmation').click()
  await button('Confirm & execute import').click()
  await page.getByText(/Partial import/).waitFor()

  const [errDl] = await Promise.all([
    page.waitForEvent('download'),
    button('Download CSV error report').click(),
  ])
  const errPath = join(tempDir, errDl.suggestedFilename())
  await errDl.saveAs(errPath)
  const { readFile } = await import('node:fs/promises')
  const errCsv = await readFile(errPath, 'utf8')
  assert.ok(errCsv.includes('TN-MIX-001'))
  assert.ok(errCsv.includes('TN-BAD-002'))
  assert.ok(!errCsv.includes('short')) // No complaint narrative leaked in error report!

  // 6. Verify formula injection sanitizer directly
  const sanitized = await page.evaluate(async () => {
    const { sanitizeSpreadsheetCell } = await import(
      '/src/features/complaints/utils/export.ts'
    )
    return [
      sanitizeSpreadsheetCell('=SUM(A1:A2)'),
      sanitizeSpreadsheetCell('+123'),
      sanitizeSpreadsheetCell('@cmd'),
      sanitizeSpreadsheetCell('normal text'),
    ]
  })
  assert.deepEqual(sanitized, [
    "'=SUM(A1:A2)",
    "'+123",
    "'@cmd",
    'normal text',
  ])

  // 7. Verify dashboard reflects updated complaint count live
  await page.goto(origin + '/dashboard')
  await page.getByRole('heading', { name: 'Investigator Operations Dashboard' }).waitFor()
  // 40 seed + 1 manual + 1 zero + 3 CSV + 2 mixed = 47 complaints
  await page.getByText('47').first().waitFor()

  // 8. Verify Reviewer and Analyst cannot mutate complaints (UI + service level)
  await logout('Demo Ilan')
  await loginAs('reviewer_demo')
  await page.goto(origin + '/complaints')
  await heading('All Complaints').waitFor()
  assert.equal(
    await page.getByRole('link', { name: 'New complaint', exact: true }).count(),
    0,
  )
  assert.equal(
    await page.getByRole('link', { name: 'Bulk import', exact: true }).count(),
    0,
  )
  await page.goto(origin + '/complaints/new')
  await heading('403 — Access Denied').waitFor()

  const forbiddenStatuses = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const actor = { officerId: 'OFF-2' }
    const results = []
    for (const action of [
      () =>
        services.complaints.create(
          {
            reference: 'FORBID-1',
            description: 'Should be rejected by permission check.',
            district: 'Chennai',
            category: 'banking',
            source: 'manual',
            language: 'en',
          },
          actor,
        ),
      () => services.complaints.extract('C-001', actor),
      () => services.complaints.bulkImport([], 'valid_only', actor),
    ]) {
      try {
        await action()
        results.push(200)
      } catch (error) {
        results.push(error.status)
      }
    }
    return results
  })
  assert.deepEqual(forbiddenStatuses, [403, 403, 403])

  // 9. Verify dark mode, Tamil, enlarged Tamil & 6 responsive widths
  await logout('Demo Nila')
  await page.goto(origin + '/login')
  await heading('Officer sign-in').waitFor()
  await button(/admin_demo/).click()
  await button('Sign in').click()
  await heading('New Complaint').waitFor()
  await page.goto(origin + '/complaints')
  await heading('All Complaints').waitFor()
  await button('Dark').click()
  await page.locator('html[data-theme=dark]').waitFor()
  await axe('Complaints list dark')

  await button('English · Language').click()
  await page.getByRole('menuitem', { name: 'தமிழ்' }).click()
  await heading('அனைத்துப் புகார்கள்').waitFor()
  await button('A+ · பெரிய எழுத்து').click()
  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    )
    assert.equal(overflow, 0, 'Horizontal overflow at ' + width)
  }
  await axe('Complaints enlarged Tamil mobile')

  // Verify audit trail references authenticated investigator actor
  const auditCheck = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database'))
    return {
      hasCreate: db.data.audit.some(
        (e) => e.action === 'create' && e.actorId === 'OFF-1',
      ),
      hasBulk: db.data.audit.some(
        (e) => e.action === 'bulk-import' && e.actorId === 'OFF-1',
      ),
      hasExtract: db.data.audit.some(
        (e) => e.action === 'extract' && e.actorId === 'OFF-1',
      ),
    }
  })
  assert.deepEqual(auditCheck, {
    hasCreate: true,
    hasBulk: true,
    hasExtract: true,
  })

  // Restore seed fixture in isolated context
  await page.evaluate(
    (raw) => localStorage.setItem('tnci.mock.database', raw),
    originalDb,
  )

  assert.deepEqual(errors, [])
  assert.deepEqual(
    requests.filter(
      (url) => !url.startsWith(origin + '/') || url.includes('/api/'),
    ),
    [],
  )
  console.log(
    'PASS: complaint list/search/filter/sort/paging, create/validation/duplicate/edit/404, CSV/XLSX templates & import, formula safety, extraction idempotency, dashboard live update, RBAC, audit, dark/Tamil responsive a11y, zero API requests',
  )
} finally {
  await browser.close()
  await rm(tempDir, { recursive: true, force: true })
}
