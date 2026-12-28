import assert from 'node:assert/strict'
import http from 'node:http'
import { createServer } from 'vite'

const vite = await createServer({
  logLevel: 'silent',
  server: { middlewareMode: true },
})
const {
  createApiIndicatorsService,
  createApiCorrelationService,
} = await vite.ssrLoadModule('/src/services/http/adapter.ts')
const {
  defangApiIndicator,
  encodeApiIndicatorKey,
  decodeApiIndicatorKey,
  groupApiIndicatorOccurrences,
} = await vite.ssrLoadModule('/src/services/http/mappers/indicators.ts')

const requests = []
const server = http.createServer(async (req, res) => {
  requests.push({ method: req.method, url: req.url, auth: req.headers.authorization })
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  if (req.url === '/api/v1/indicators/extract/1' && req.method === 'POST') {
    return send(200, {
      complaint_id: 1,
      complaint_ref: 'TN-FIX-001',
      total_detected: 2,
      newly_saved: 1,
      duplicates: 1,
      indicators: [
        {
          id: 10,
          complaint_id: 1,
          indicator_type: 'domain',
          value: 'phish-demo.example',
          normalized_value: 'phish-demo.example',
          extraction_method: 'regex',
          created_at: '2026-12-28T08:00:00Z',
        },
      ],
    })
  }
  if (req.url === '/api/v1/indicators/extract/99' && req.method === 'POST') {
    return send(500, { detail: 'Boom' })
  }
  if (req.url?.startsWith('/api/v1/indicators/?skip=0&limit=50&indicator_type=domain&complaint_id=1')) {
    return send(200, {
      total: 1,
      items: [
        {
          id: 10,
          complaint_id: 1,
          indicator_type: 'domain',
          value: 'phish-demo.example',
          normalized_value: 'phish-demo.example',
          extraction_method: 'regex',
          created_at: '2026-12-28T08:00:00Z',
        },
      ],
    })
  }
  if (req.url === '/api/v1/correlation/extract-pending?limit=50' && req.method === 'POST') {
    return send(200, {
      processed_complaints: 2,
      total_detected: 4,
      newly_saved: 3,
      duplicates: 1,
      remaining_pending: 0,
    })
  }
  if (req.url === '/api/v1/correlation/shared-indicators?min_complaints=2&indicator_type=domain') {
    return send(200, {
      total_correlations: 1,
      items: [
        {
          indicator_type: 'domain',
          normalized_value: 'phish-demo.example',
          complaint_count: 2,
          complaints: [
            { complaint_id: 1, complaint_ref: 'TN-FIX-001' },
            { complaint_id: 2, complaint_ref: 'TN-FIX-002' },
          ],
          correlation_method: 'exact_normalized_match',
          review_status: 'unreviewed',
        },
      ],
    })
  }
  if (req.url === '/api/v1/correlation/clusters?min_complaints=2') {
    return send(200, {
      total_clusters: 1,
      items: [
        {
          cluster_id: 'CLUSTER-000001',
          complaint_count: 2,
          complaint_ids: [1, 2],
          shared_indicator_count: 1,
          shared_indicators: [
            {
              indicator_type: 'domain',
              normalized_value: 'phish-demo.example',
              complaint_count: 2,
              complaints: [
                { complaint_id: 1, complaint_ref: 'TN-FIX-001' },
                { complaint_id: 2, complaint_ref: 'TN-FIX-002' },
              ],
              correlation_method: 'exact_normalized_match',
              review_status: 'unreviewed',
            },
          ],
          review_status: 'unreviewed',
        },
      ],
    })
  }
  if (req.url === '/api/v1/correlation/graph?min_complaints=2&limit=100') {
    return send(200, {
      total_nodes: 3,
      total_edges: 2,
      nodes: [
        { id: 'complaint-1', label: 'TN-FIX-001', type: 'complaint' },
        { id: 'complaint-2', label: 'TN-FIX-002', type: 'complaint' },
        { id: 'indicator-abc', label: 'phish-demo.example', type: 'domain' },
      ],
      edges: [
        { source: 'complaint-1', target: 'indicator-abc', relationship: 'contains_indicator' },
        { source: 'complaint-2', target: 'indicator-abc', relationship: 'contains_indicator' },
      ],
    })
  }
  if (req.url === '/api/v1/correlation/clusters?min_complaints=3') {
    return send(200, { total_clusters: 'bad' })
  }
  return send(404, { detail: 'Unhandled fixture route' })
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const addr = server.address()
const config = {
  dataMode: 'api',
  apiBaseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
  apiOrigin: `http://127.0.0.1:${addr.port}`,
  appEnv: 'test',
  requestTimeoutMs: 5000,
  healthTimeoutMs: 2000,
}
const tokenProvider = {
  getToken: () => 'fixture-intel-token',
  getEpoch: () => 2,
  onUnauthorized: () => undefined,
}

try {
  // 1. Pure helpers: defang, encode/decode Unicode keys, occurrence grouping
  assert.equal(defangApiIndicator('https://phish-demo.example/a'), 'hxxps://phish-demo[.]example/a')
  const key = encodeApiIndicatorKey('domain', 'phish-demo.example')
  assert.deepEqual(decodeApiIndicatorKey(key), {
    indicatorType: 'domain',
    normalizedValue: 'phish-demo.example',
  })
  assert.equal(decodeApiIndicatorKey('%%%invalid%%%'), null)

  const grouped = groupApiIndicatorOccurrences([
    {
      id: 1,
      complaintId: 10,
      indicatorType: 'domain',
      value: 'example.test',
      normalizedValue: 'example.test',
      extractionMethod: 'regex',
      createdAt: '2026-12-27T00:00:00Z',
    },
    {
      id: 2,
      complaintId: 10,
      indicatorType: 'domain',
      value: 'EXAMPLE.TEST',
      normalizedValue: 'example.test',
      extractionMethod: 'regex',
      createdAt: '2026-12-28T00:00:00Z',
    },
    {
      id: 3,
      complaintId: 11,
      indicatorType: 'domain',
      value: 'example.test',
      normalizedValue: 'example.test',
      extractionMethod: 'regex',
      createdAt: '2026-12-28T01:00:00Z',
    },
    {
      id: 4,
      complaintId: 11,
      indicatorType: 'url',
      value: 'example.test',
      normalizedValue: 'example.test',
      extractionMethod: 'regex',
      createdAt: '2026-12-28T02:00:00Z',
    },
  ])
  assert.equal(grouped.length, 2, 'Different indicator types must never merge')
  const domainGroup = grouped.find((g) => g.indicatorType === 'domain')
  assert.equal(domainGroup.complaintCount, 2, 'Distinct complaints counted accurately')
  assert.equal(domainGroup.occurrenceCount, 3, 'Occurrences counted separately')

  // 2. Extraction & no-retry on 500
  const indicators = createApiIndicatorsService(config, tokenProvider)
  const correlation = createApiCorrelationService(config, tokenProvider)
  const ext = await indicators.extract(1)
  assert.equal(ext.newlySaved, 1)
  assert.equal(ext.duplicates, 1)
  const before500 = requests.length
  await assert.rejects(() => indicators.extract(99), (e) => e.status === 500)
  assert.equal(requests.length - before500, 1, 'Extract mutation must not auto-retry')

  // 3. Occurrence listing with filters
  const page = await indicators.list({ skip: 0, limit: 50, indicatorType: 'domain', complaintId: 1 })
  assert.equal(page.total, 1)
  assert.equal(page.items[0].indicatorType, 'domain')

  // 4. Bulk extract-pending
  const bulk = await correlation.extractPending(50)
  assert.equal(bulk.processedComplaints, 2)
  assert.equal(bulk.remainingPending, 0)

  // 5. Shared indicators, clusters, graph mapping & malformed rejection
  const shared = await correlation.sharedIndicators({ minComplaints: 2, indicatorType: 'domain' })
  assert.equal(shared.totalCorrelations, 1)
  assert.equal(shared.items[0].displayValue, 'phish-demo[.]example')

  const clusters = await correlation.clusters({ minComplaints: 2 })
  assert.equal(clusters.items[0].clusterId, 'CLUSTER-000001')

  const graph = await correlation.graph({ minComplaints: 2, limit: 100 })
  assert.equal(graph.totalNodes, 3)
  assert.equal(graph.totalEdges, 2)
  assert.equal(graph.nodes.find((n) => n.id === 'complaint-1').complaintId, 1)
  assert.equal(graph.nodes.find((n) => n.id === 'indicator-abc').displayLabel, 'phish-demo[.]example')

  await assert.rejects(() => correlation.clusters({ minComplaints: 3 }), (e) => e.code === 'internal')

  console.log('test:api-intelligence-client PASSED (controlled fixture HTTP server — not real FastAPI)')
} finally {
  server.close()
  await vite.close()
}
