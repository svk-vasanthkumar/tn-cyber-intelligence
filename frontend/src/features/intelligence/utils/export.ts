import type {
  ComplaintPairRelationship,
  IndicatorOverviewItem,
} from '../../../types/domain/models'
import { defangIndicator } from '../../../services/mock/complaintValidation'
import { sanitizeSpreadsheetCell } from '../../complaints/utils/export'

function csvCell(raw: string): string {
  const safe = sanitizeSpreadsheetCell(raw)
  if (/[",\r\n]/.test(safe)) {
    return '"' + safe.replace(/"/g, '""') + '"'
  }
  return safe
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function buildIndicatorsCsv(items: IndicatorOverviewItem[]): string {
  const header = [
    'indicator_id',
    'type',
    'defanged_value',
    'distinct_complaints',
    'stored_occurrences',
    'shared',
    'high_frequency',
    'clusters',
    'first_seen_utc',
    'last_seen_utc',
    'data_classification',
  ]
  const lines = [
    header.map(csvCell).join(','),
    ...items.map((item) =>
      [
        item.indicator.id,
        item.indicator.type,
        defangIndicator(item.indicator.normalized),
        String(item.complaintCount),
        String(item.occurrenceCount),
        item.isShared ? 'yes' : 'no',
        item.isHighFrequency ? 'yes' : 'no',
        item.clusterIds.join('; '),
        item.firstSeenAt ?? '',
        item.lastSeenAt ?? '',
        'synthetic_preliminary',
      ]
        .map(csvCell)
        .join(','),
    ),
  ]
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function downloadIndicatorsCsv(items: IndicatorOverviewItem[]) {
  const blob = new Blob([buildIndicatorsCsv(items)], {
    type: 'text/csv;charset=utf-8',
  })
  triggerDownload(blob, 'tn-cyber-digital-indicators-synthetic.csv')
}

export function buildRelationshipsCsv(
  clusterId: string,
  direct: ComplaintPairRelationship[],
  indirect: ComplaintPairRelationship[],
  indicatorLabelById: Map<string, string>,
): string {
  const header = [
    'cluster_id',
    'relationship_kind',
    'source_complaint',
    'target_complaint',
    'supporting_indicators_defanged',
    'via_complaints',
    'data_classification',
  ]
  const all = [...direct, ...indirect]
  const lines = [
    header.map(csvCell).join(','),
    ...all.map((rel) =>
      [
        clusterId,
        rel.kind,
        rel.sourceReference,
        rel.targetReference,
        rel.supportingIndicatorIds
          .map((id) => defangIndicator(indicatorLabelById.get(id) ?? id))
          .join('; '),
        rel.viaComplaintIds.join('; '),
        'synthetic_preliminary',
      ]
        .map(csvCell)
        .join(','),
    ),
  ]
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function downloadRelationshipsCsv(
  clusterId: string,
  direct: ComplaintPairRelationship[],
  indirect: ComplaintPairRelationship[],
  indicatorLabelById: Map<string, string>,
) {
  const blob = new Blob(
    [buildRelationshipsCsv(clusterId, direct, indirect, indicatorLabelById)],
    { type: 'text/csv;charset=utf-8' },
  )
  triggerDownload(blob, `tn-cyber-relationships-${clusterId}.csv`)
}

export function downloadGraphJson(payload: {
  scope: string
  truncated: boolean
  limits: { maxNodes: number; maxEdges: number }
  nodes: { id: string; kind: string; ref: string; displayValue: string }[]
  edges: {
    id: string
    source: string
    target: string
    kind: string
    explanation: string
  }[]
}) {
  const doc = {
    source: 'tn-cyber-intelligence-prototype-mock',
    classification: 'synthetic_preliminary_not_certified_evidence',
    exportedAt: new Date().toISOString(),
    ...payload,
  }
  const blob = new Blob([JSON.stringify(doc, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  triggerDownload(blob, 'tn-cyber-relationship-graph-synthetic.json')
}
