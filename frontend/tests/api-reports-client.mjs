import assert from 'node:assert/strict'
import http from 'node:http'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'

const vite = await createServer({ logLevel: 'silent', server: { middlewareMode: true } })
const { createApiReportsService } = await vite.ssrLoadModule('/src/services/http/adapter.ts')
const {
  isPdfMagicHeader,
  isReportEligibleStatus,
  sanitizeReportFileName,
} = await vite.ssrLoadModule('/src/services/http/mappers/reports.ts')

const sampleDigest = createHash('sha256').update('ev-payload').digest('hex')
const eid = 'd'.repeat(32)
const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'ascii')

function makeReport(classification, review) {
  return {
    id: 'uid-rep-1',
    classification,
    generated_utc: '2026-12-28T09:10:00Z',
    status: 'completed',
    summary: '2 indicators extracted. 1 shared indicator groups. Review priority: High.',
    observed_submission: { complaint_ref: 'TN-SYN-100', description: 'Synthetic test case' },
    extracted_indicators: [{ indicator_type: 'url', value: 'http://evil.example/pay' }],
    linked_groups: [],
    offline_analysis: {},
    automated_suggestions: { mode: 'fallback', summary: 'Deterministic fallback summary.' },
    priority: { level: 'High', score: 65 },
    unknown: [],
    evidence: [
      {
        id: eid,
        case_id: 'uid-rep-1',
        kind: 'results',
        source: 'investigation/uid-rep-1/results',
        size: 10,
        digest: sampleDigest,
        created_at: '2026-12-28T09:00:00Z',
      },
    ],
    executions: [
      {
        name: 'report',
        status: 'completed',
        started_at: '2026-12-28T09:00:00Z',
        attempts: 1,
        elapsed_ms: 12,
      },
    ],
    officer_review: review,
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/api/v1/investigations/uid-prelim/report') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify(makeReport('preliminary', null)))
  }
  if (req.url === '/api/v1/investigations/uid-reviewed/report') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(
      JSON.stringify(
        makeReport('officer-reviewed', {
          reviewer: 'reviewer.api',
          decision: 'approved',
          comment: 'All digests verified.',
          verified_findings: 'Confirmed synthetic UPI.',
          timestamp: '2026-12-28T09:05:00Z',
        }),
      ),
    )
  }
  if (req.url === '/api/v1/investigations/uid-bad-class/report') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify(makeReport('final-signed', null)))
  }
  if (req.url === '/api/v1/investigations/uid-conflict/report') {
    res.writeHead(409, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ detail: 'Report unavailable' }))
  }
  if (req.url === '/api/v1/investigations/uid-ok/report.pdf') {
    res.writeHead(200, {
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename="uid-ok.pdf"',
    })
    return res.end(pdfBytes)
  }
  if (req.url === '/api/v1/investigations/uid-html-pdf/report.pdf') {
    res.writeHead(200, { 'content-type': 'text/html' })
    return res.end('<html>not a pdf</html>')
  }
  if (req.url === '/api/v1/investigations/uid-corrupt-pdf/report.pdf') {
    res.writeHead(200, { 'content-type': 'application/pdf' })
    return res.end(Buffer.from('CORRUPT-BYTES', 'ascii'))
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ detail: 'Not found' }))
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const addr = server.address()
const svc = createApiReportsService(
  {
    dataMode: 'api',
    apiBaseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
    apiOrigin: `http://127.0.0.1:${addr.port}`,
    appEnv: 'test',
    requestTimeoutMs: 5000,
    healthTimeoutMs: 2000,
  },
  { getToken: () => 'fixture-report-token-1234', getEpoch: () => 1 },
)

try {
  assert.equal(sanitizeReportFileName('../evil/uid?1=2', 'pdf'), 'eviluid12.pdf')
  assert.equal(isReportEligibleStatus('completed'), true)
  assert.equal(isReportEligibleStatus('partial'), true)
  assert.equal(isReportEligibleStatus('queued'), false)
  assert.equal(isPdfMagicHeader(new Uint8Array(pdfBytes)), true)
  assert.equal(isPdfMagicHeader(new Uint8Array(Buffer.from('<html>'))), false)

  const prelim = await svc.getJson('uid-prelim')
  assert.equal(prelim.classification, 'preliminary')
  assert.equal(prelim.officerReview, null)
  assert.equal(prelim.evidence.length, 1)
  assert.equal(prelim.executions.length, 1)
  assert.equal(prelim.rawDto.classification, 'preliminary')

  const reviewed = await svc.getJson('uid-reviewed')
  assert.equal(reviewed.classification, 'officer-reviewed')
  assert.equal(reviewed.officerReview?.reviewer, 'reviewer.api')
  assert.equal(reviewed.officerReview?.verifiedFindings, 'Confirmed synthetic UPI.')

  const pdfBlob = await svc.downloadPdf('uid-ok')
  const head = new Uint8Array(await pdfBlob.slice(0, 5).arrayBuffer())
  assert.equal(isPdfMagicHeader(head), true)

  await assert.rejects(() => svc.getJson('uid-bad-class'), (e) => e.code === 'internal')
  await assert.rejects(() => svc.getJson('uid-conflict'), (e) => e.code === 'conflict')
  await assert.rejects(() => svc.downloadPdf('uid-html-pdf'), (e) => e.code === 'internal')
  await assert.rejects(() => svc.downloadPdf('uid-corrupt-pdf'), (e) => e.code === 'internal')
  await assert.rejects(() => svc.getJson(''), (e) => e.code === 'validation')

  console.log('test:api-reports-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
