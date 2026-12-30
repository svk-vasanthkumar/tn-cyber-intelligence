import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const apiPort = 5176
const apiOrigin = `http://127.0.0.1:${apiPort}`
const widths = [1920, 1440, 1366, 1024, 768, 390]

process.env.VITE_DATA_MODE = 'api'
process.env.VITE_API_BASE_URL = '/api/v1'
const vite = await createServer({
  logLevel: 'silent',
  server: { host: '127.0.0.1', port: apiPort, strictPort: true },
})
await vite.listen()

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  async function axe(label) {
    if (!(await page.evaluate(() => Boolean(window.axe)))) {
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    }
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        })
      ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    )
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }

  let currentRole = 'investigator'
  const complaintsDb = [
    {
      id: 2,
      complaint_ref: 'TN-API-002',
      description: 'போலி KYC இணைப்பு https://phish-demo.example வந்தது.',
      source: 'manual',
      category: 'kyc',
      status: 'pending',
      created_at: '2026-12-28T08:00:00Z',
    },
    {
      id: 1,
      complaint_ref: 'TN-API-001',
      description: 'Fraud link https://phish-demo.example requested UPI demo@upi.',
      source: 'manual',
      category: 'banking',
      status: 'extracted',
      created_at: '2026-12-27T08:00:00Z',
    },
  ]

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const method = req.method()
    const json = (status, body) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
      })

    if (path === '/api/v1/auth/login' && method === 'POST') {
      const body = JSON.parse(req.postData() || '{}')
      currentRole = body.username === 'analyst.api' ? 'analyst' : 'investigator'
      return json(200, {
        access_token: 'fixture-token-' + currentRole,
        token_type: 'bearer',
        expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        role: currentRole,
      })
    }
    if (path === '/api/v1/auth/logout' && method === 'POST') {
      return json(200, { revoked: true })
    }
    if (path === '/api/v1/complaints/' && method === 'GET') {
      return json(200, { total: complaintsDb.length, items: complaintsDb })
    }
    if (path === '/api/v1/complaints/' && method === 'POST') {
      const body = JSON.parse(req.postData() || '{}')
      if (body.complaint_ref === 'DUP-REF') {
        return json(409, { detail: 'Complaint reference already exists' })
      }
      const created = {
        id: 3,
        complaint_ref: body.complaint_ref,
        description: body.description,
        source: body.source || 'manual',
        category: body.category || null,
        status: 'pending',
        created_at: '2026-12-28T08:10:00Z',
      }
      complaintsDb.unshift(created)
      return json(201, created)
    }
    const detailMatch = path.match(/^\/api\/v1\/complaints\/(\d+)$/)
    if (detailMatch && method === 'GET') {
      const found = complaintsDb.find((c) => c.id === Number(detailMatch[1]))
      return found ? json(200, found) : json(404, { detail: 'Not found' })
    }
    if (path === '/api/v1/indicators/' && method === 'GET') {
      return json(200, {
        total: 1,
        items: [
          {
            id: 11,
            complaint_id: 2,
            indicator_type: 'domain',
            value: 'phish-demo.example',
            normalized_value: 'phish-demo.example',
            extraction_method: 'regex',
            created_at: '2026-12-28T08:02:00Z',
          },
        ],
      })
    }
    if (path.startsWith('/api/v1/indicators/extract/') && method === 'POST') {
      return json(200, {
        complaint_id: 3,
        complaint_ref: 'TN-API-003',
        total_detected: 2,
        newly_saved: 1,
        duplicates: 1,
        indicators: [],
      })
    }
    if (path === '/api/v1/uploads/complaints/preview' && method === 'POST') {
      return json(200, {
        filename: 'batch.csv',
        file_size: 120,
        total_records: 2,
        valid_count: 1,
        invalid_count: 0,
        duplicate_count: 1,
        duplicate_existing: 1,
        duplicate_in_file: 0,
        detected_columns: ['complaint_ref', 'description'],
        column_mapping: [
          { source_column: 'complaint_ref', target_field: 'complaint_ref', status: 'mapped' },
          { source_column: 'description', target_field: 'description', status: 'mapped' },
        ],
        rows: [
          {
            row: 2,
            complaint_ref: 'UP-1',
            description_preview: 'Uploaded synthetic narrative text',
            description_length: 33,
            source: 'bulk_upload',
            category: null,
            status: 'valid',
            duplicate_source: null,
            errors: [],
          },
          {
            row: 3,
            complaint_ref: 'TN-API-001',
            description_preview: 'Duplicate synthetic narrative text',
            description_length: 34,
            source: 'bulk_upload',
            category: null,
            status: 'duplicate',
            duplicate_source: 'database',
            errors: ['Duplicate complaint reference (already exists in database)'],
          },
        ],
        errors: [{ row: 3, complaint_ref: 'TN-API-001', reason: 'Duplicate complaint reference (already exists in database)' }],
      })
    }
    if (path === '/api/v1/uploads/complaints' && method === 'POST') {
      return json(200, {
        filename: 'batch.csv',
        total_records: 2,
        imported: 1,
        duplicates: 1,
        invalid: 0,
        skipped: 1,
        duplicate_existing: 1,
        duplicate_in_file: 0,
        errors: [{ row: 3, complaint_ref: 'TN-API-001', reason: 'Duplicate complaint reference (already exists in database)' }],
      })
    }
    return json(404, { detail: 'Unhandled fixture route: ' + path })
  })

  // Login as investigator
  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('inv.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.getByRole('heading', { name: 'Dashboard', level: 1 }).waitFor()

  // Navigate to complaints list
  await page.locator('a[href="/complaints"]').first().click()
  await page.getByRole('heading', { name: 'All Complaints', level: 1 }).waitFor()
  await page.getByText('TN-API-002').waitFor()
  await page.getByText('Server total: 2').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('tnci.mock.database')), null)
  await axe('api complaints list light')

  // Create form: duplicate 409 then success
  await page.getByRole('link', { name: 'New Complaint' }).first().click()
  await page.getByLabel(/Complaint reference/).fill('DUP-REF')
  await page.getByLabel(/Complaint description/).fill('Synthetic duplicate complaint narrative for testing.')
  await page.getByRole('button', { name: 'Register complaint' }).click()
  await page.getByText(/same complaint reference already exists/i).waitFor()
  await page.getByLabel(/Complaint reference/).fill('TN-API-003')
  await page.getByRole('button', { name: 'Register complaint' }).click()
  await page.getByRole('heading', { name: 'TN-API-003', level: 1 }).waitFor()

  // Single extraction on detail page
  await page.getByRole('button', { name: 'Extract indicators' }).click()
  await page.getByText(/Extraction completed: 2 detected/i).waitFor()

  // Edit route must be blocked cleanly (SPA navigation keeps memory-only token)
  await page.evaluate(() => {
    window.history.pushState({}, '', '/complaints/2/edit')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.getByText(/read-only to preserve intake integrity/i).waitFor()

  // Bulk import 4-stage flow (SPA navigation keeps memory-only token)
  await page.evaluate(() => {
    window.history.pushState({}, '', '/complaints/import')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.locator('#api-upload-file').setInputFiles({
    name: 'batch.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('complaint_ref,description\nUP-1,Uploaded synthetic narrative text\nTN-API-001,Duplicate synthetic narrative text\n'),
  })
  await page.getByText(/Read-only validation preview/i).waitFor()
  await page.getByRole('button', { name: 'Continue to confirm' }).click()
  await page.getByRole('button', { name: /Import 1 complaint/i }).click()
  await page.getByText('Import complete').waitFor()
  await page.getByText(/batch\.csv/).waitFor()

  // Dark Tamil 115% + responsive widths
  await page.evaluate(() => {
    localStorage.setItem(
      'tnci.preferences',
      JSON.stringify({ language: 'ta', size: 115, theme: 'dark', reduced: false, sidebarCollapsed: false }),
    )
  })
  await page.goto(apiOrigin + '/login')
  await page.locator('input[autocomplete="username"]').fill('analyst.api')
  await page.locator('input[type="password"]').fill('SyntheticPass1234!')
  await page.locator('form button[type="submit"]').click()
  await page.getByRole('heading', { name: 'முகப்புப் பலகை', level: 1 }).waitFor()
  await page.locator('a[href="/complaints"]').first().click()
  await page.getByText('TN-API-002').waitFor()
  assert.equal(await page.getByRole('link', { name: /புதிய புகார்/ }).count(), 0)
  await axe('api complaints analyst dark tamil 115')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    )
    assert.equal(overflow, false, `API complaints overflow at ${width}px`)
  }

  assert.deepEqual(errors, [], 'Unexpected page errors')
  await ctx.close()
  console.log('test:api-complaints PASSED (fixture HTTP intercepts — real FastAPI tested separately)')
} finally {
  await browser.close()
  await vite.close()
}
