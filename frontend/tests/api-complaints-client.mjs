import assert from 'node:assert/strict'
import http from 'node:http'
import { createServer } from 'vite'

const vite = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
})
const {
  createApiComplaintsService,
  createApiUploadsService,
} = await vite.ssrLoadModule('/src/services/http/adapter.ts')

const requests = []
const server = http.createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const rawBody = Buffer.concat(chunks)
  requests.push({
    method: req.method,
    url: req.url,
    auth: req.headers.authorization,
    contentType: req.headers['content-type'] ?? '',
    body: rawBody.toString('utf8'),
  })

  const send = (status, body, ct = 'application/json') => {
    res.writeHead(status, { 'content-type': ct })
    res.end(typeof body === 'string' ? body : JSON.stringify(body))
  }

  if (req.url?.startsWith('/api/v1/complaints/?skip=0&limit=25') && req.method === 'GET') {
    return send(200, {
      total: 2,
      items: [
        {
          id: 2,
          complaint_ref: 'TN-FIX-002',
          description: 'போலி KYC இணைப்பு https://phish-demo.example வந்தது.',
          source: 'manual',
          category: 'kyc',
          status: 'pending',
          created_at: '2026-12-28T08:00:00Z',
        },
        {
          id: 1,
          complaint_ref: 'TN-FIX-001',
          description: 'Fraudulent UPI payment demo@upi requested online.',
          source: 'manual',
          category: null,
          status: 'extracted',
          created_at: '2026-12-27T08:00:00Z',
        },
      ],
    })
  }
  if (req.url === '/api/v1/complaints/' && req.method === 'POST') {
    const parsed = JSON.parse(rawBody.toString('utf8'))
    if (parsed.complaint_ref === 'DUP-001') {
      return send(409, { detail: 'Complaint reference already exists' })
    }
    if (parsed.complaint_ref === 'ERR-500') {
      return send(500, { detail: 'Internal error' })
    }
    if (parsed.complaint_ref === 'BAD-422') {
      return send(422, { detail: 'Invalid request', fields: [['body', 'description']] })
    }
    return send(201, {
      id: 3,
      complaint_ref: parsed.complaint_ref,
      description: parsed.description,
      source: parsed.source ?? 'manual',
      category: parsed.category ?? null,
      status: 'pending',
      created_at: '2026-12-28T08:05:00Z',
    })
  }
  if (req.url === '/api/v1/complaints/2' && req.method === 'GET') {
    return send(200, {
      id: 2,
      complaint_ref: 'TN-FIX-002',
      description: 'போலி KYC இணைப்பு https://phish-demo.example வந்தது.',
      source: 'manual',
      category: 'kyc',
      status: 'pending',
      created_at: '2026-12-28T08:00:00Z',
    })
  }
  if (req.url === '/api/v1/complaints/999' && req.method === 'GET') {
    return send(404, { detail: 'Complaint not found' })
  }
  if (req.url === '/api/v1/complaints/888' && req.method === 'GET') {
    return send(200, { id: 'not-a-number', complaint_ref: 'BAD' })
  }
  if (req.url === '/api/v1/complaints/401' && req.method === 'GET') {
    return send(401, { detail: 'Sign in required' })
  }
  if (req.url === '/api/v1/complaints/403' && req.method === 'GET') {
    return send(403, { detail: 'Role not permitted' })
  }
  if (req.url === '/api/v1/uploads/complaints' && req.method === 'POST') {
    const ct = req.headers['content-type'] ?? ''
    if (!ct.includes('multipart/form-data; boundary=')) {
      return send(400, { detail: 'Missing multipart boundary' })
    }
    const text = rawBody.toString('utf8')
    if (!text.includes('name="file"')) {
      return send(400, { detail: 'Missing file field' })
    }
    if (text.includes('BADFILE')) {
      return send(400, { detail: 'Missing required columns: description' })
    }
    return send(200, {
      filename: 'sample.csv',
      total_records: 3,
      imported: 1,
      duplicates: 1,
      invalid: 1,
      errors: [
        { row: 3, complaint_ref: 'DUP-1', reason: 'Duplicate complaint reference' },
        { row: 4, complaint_ref: null, reason: 'Invalid complaint data' },
      ],
    })
  }
  if (req.url === '/api/v1/complaints/slow' && req.method === 'GET') {
    await new Promise((r) => setTimeout(r, 300))
    return send(200, { total: 0, items: [] })
  }
  return send(404, { detail: 'Unhandled fixture route' })
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const addr = server.address()
const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`

let unauthorizedCalls = 0
const config = {
  dataMode: 'api',
  apiBaseUrl: baseUrl,
  apiOrigin: `http://127.0.0.1:${addr.port}`,
  appEnv: 'test',
  requestTimeoutMs: 5000,
  healthTimeoutMs: 2000,
}
const tokenProvider = {
  getToken: () => 'fixture-token-value',
  getEpoch: () => 1,
  onUnauthorized: () => {
    unauthorizedCalls += 1
  },
}

try {
  const complaints = createApiComplaintsService(config, tokenProvider)
  const uploads = createApiUploadsService(config, tokenProvider)

  // 1. List with pagination & Tamil narrative preservation
  const list = await complaints.list({ skip: 0, limit: 25 })
  assert.equal(list.total, 2)
  assert.equal(list.items.length, 2)
  assert.equal(list.items[0].complaintRef, 'TN-FIX-002')
  assert.ok(list.items[0].description.includes('போலி KYC'))
  assert.equal(requests.at(-1).auth, 'Bearer fixture-token-value')

  // 2. Create complaint
  const created = await complaints.create({
    complaintRef: 'TN-FIX-003',
    description: 'Tanglish complaint link vandhuchu https://demo.example',
    source: 'manual',
    category: 'kyc',
  })
  assert.equal(created.id, 3)
  assert.equal(created.status, 'pending')

  // 3. Duplicate 409, Validation 422, No retry on 500
  await assert.rejects(
    () => complaints.create({ complaintRef: 'DUP-001', description: 'Duplicate narrative test here' }),
    (e) => e.code === 'conflict' && e.status === 409,
  )
  await assert.rejects(
    () => complaints.create({ complaintRef: 'BAD-422', description: 'Validation error test narrative' }),
    (e) => e.code === 'validation' && e.status === 422,
  )
  const before500 = requests.length
  await assert.rejects(
    () => complaints.create({ complaintRef: 'ERR-500', description: 'Server error must not retry' }),
    (e) => e.status === 500,
  )
  assert.equal(requests.length - before500, 1, 'POST mutation must never auto-retry')

  // 4. Client validation before request
  await assert.rejects(
    () => complaints.create({ complaintRef: 'SHORT', description: 'short' }),
    (e) => e.code === 'validation',
  )

  // 5. Detail & 404 & malformed response
  const detail = await complaints.get(2)
  assert.equal(detail.id, 2)
  await assert.rejects(() => complaints.get(999), (e) => e.code === 'not_found')
  await assert.rejects(() => complaints.get(888), (e) => e.code === 'internal')

  // 6. 401 vs 403
  await assert.rejects(() => complaints.get(401), (e) => e.code === 'unauthorised')
  assert.equal(unauthorizedCalls, 1)
  await assert.rejects(() => complaints.get(403), (e) => e.code === 'forbidden')
  assert.equal(unauthorizedCalls, 1, '403 must NOT trigger onUnauthorized')

  // 7. Multipart bulk upload with auto boundary & partial result mapping
  const goodFile = new File(
    ['complaint_ref,description\nUP-1,Valid uploaded narrative example\n'],
    'sample.csv',
    { type: 'text/csv' },
  )
  const upRes = await uploads.uploadComplaints(goodFile)
  assert.equal(upRes.totalRecords, 3)
  assert.equal(upRes.imported, 1)
  assert.equal(upRes.duplicates, 1)
  assert.equal(upRes.invalid, 1)
  assert.equal(upRes.errors.length, 2)

  // 8. Upload 400 and client-side unsupported file rejection
  const badColsFile = new File(['BADFILE'], 'bad.csv', { type: 'text/csv' })
  await assert.rejects(() => uploads.uploadComplaints(badColsFile), (e) => e.status === 400)
  const txtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })
  await assert.rejects(() => uploads.uploadComplaints(txtFile), (e) => e.code === 'validation')

  // 9. AbortSignal cancellation
  const ac = new AbortController()
  ac.abort()
  await assert.rejects(() => complaints.list({ signal: ac.signal }), (e) => e.code === 'cancelled')

  console.log('test:api-complaints-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
