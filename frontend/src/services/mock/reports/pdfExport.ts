import type { ReportSnapshot } from '../../../types/domain/models'

const PAGE_WIDTH = 595
const PAGE_HEIGHT = 842
const MARGIN_X = 40
const MAX_CHARS = 86

const NON_ASCII = /[^\x20-\x7E]/g

/**
 * Escapes PDF literal strings and replaces non-ASCII characters (e.g. Tamil script)
 * with explicit notice tokens so unshaped corrupted glyphs are never emitted.
 * Full Tamil Unicode is preserved verbatim in JSON export and browser Print-to-PDF.
 */
function pdfSafeText(text: string): string {
  const normalized = text.replace(/\r?\n/g, ' ').replace(NON_ASCII, (ch) =>
    /[\u0b80-\u0bff]/.test(ch) ? '' : '?',
  )
  const trimmed = normalized.trim()
  const safe =
    /[\u0b80-\u0bff]/.test(text) && !trimmed
      ? '[Tamil Unicode text — view in JSON export or browser Print-to-PDF]'
      : /[\u0b80-\u0bff]/.test(text)
        ? `${trimmed} [Tamil text preserved in JSON/Print]`
        : trimmed
  return safe.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function wrapLine(text: string, maxLen = MAX_CHARS): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    if (word.length > maxLen) {
      if (current) {
        lines.push(current)
        current = ''
      }
      for (let i = 0; i < word.length; i += maxLen) {
        lines.push(word.slice(i, i + maxLen))
      }
      continue
    }
    if (!current) current = word
    else if (current.length + 1 + word.length <= maxLen) current += ' ' + word
    else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

function buildSectionLines(snapshot: ReportSnapshot): Array<{ kind: 'h' | 'b'; text: string }> {
  const out: Array<{ kind: 'h' | 'b'; text: string }> = []
  const pushHeading = (title: string) => out.push({ kind: 'h', text: title })
  const pushBody = (text: string) => {
    for (const line of wrapLine(text)) out.push({ kind: 'b', text: line })
  }

  pushHeading('1. Executive Summary')
  pushBody(snapshot.executiveSummary)

  pushHeading('2. Scope & References')
  pushBody(`Investigation: ${snapshot.investigationId} | Execution: ${snapshot.executionStatus} | Review: ${snapshot.reviewStatus}`)
  pushBody(`Source (${snapshot.scopeSummary.sourceKind}): ${snapshot.scopeSummary.sourceReference}`)
  pushBody(`Complaints: ${snapshot.scopeSummary.complaintReferences.join(', ') || 'None'}`)
  pushBody(`Indicators: ${snapshot.scopeSummary.indicatorCount} | Clusters: ${snapshot.scopeSummary.clusterIds.join(', ') || 'None'}`)

  pushHeading('3. Ten-Agent Execution Outcomes')
  if (snapshot.agentOutcomes.length === 0) pushBody('No agent executions recorded.')
  for (const ag of snapshot.agentOutcomes) {
    pushBody(`${ag.agent}: ${ag.status}${ag.executionMode ? ` (${ag.executionMode})` : ''}${ag.elapsedMs !== null ? ` ${ag.elapsedMs} ms` : ''}`)
  }

  pushHeading('4. Specialist Intelligence Summary')
  for (const sp of snapshot.specialistSummary) {
    pushBody(`${sp.agent}: ${sp.availability} | sources=${sp.sourceCount} | observations=${sp.observationCount}`)
  }

  pushHeading('5. Explainable Risk Assessment')
  if (snapshot.riskSummary.score === null) {
    pushBody('No risk assessment recorded.')
  } else {
    pushBody(`Score: ${snapshot.riskSummary.score}/100 | Level: ${snapshot.riskSummary.level} | Policy: ${snapshot.riskSummary.modelVersion ?? 'legacy-seeded'}`)
    for (const c of snapshot.riskSummary.contributions) {
      pushBody(`- [${c.dimension}] ${c.flagCode}: +${c.points}`)
    }
  }

  pushHeading('6. Evidence Manifest (SHA-256)')
  if (snapshot.evidenceManifest.length === 0) pushBody('No evidence records linked.')
  for (const ev of snapshot.evidenceManifest) {
    pushBody(`${ev.id} | ${ev.artifactType} | ${ev.bytes} bytes | ${ev.integrity}`)
    pushBody(`SHA256: ${ev.sha256}`)
  }

  pushHeading('7. Officer Review Status')
  if (!snapshot.officerReview) {
    pushBody('No officer review decision recorded yet (Preliminary / Unreviewed).')
  } else {
    pushBody(`Reviewer: ${snapshot.officerReview.reviewerName} | Decision: ${snapshot.officerReview.decision.toUpperCase()} | Rev ${snapshot.officerReview.revision}`)
    pushBody(`Timestamp: ${snapshot.officerReview.timestamp}`)
    pushBody(`Remarks: ${snapshot.officerReview.comment}`)
  }

  pushHeading('8. Limitations & Disclaimer')
  pushBody(`Recommendations: ${snapshot.recommendations}`)
  for (const lim of snapshot.limitations) pushBody(`- ${lim}`)
  pushBody(snapshot.disclaimer)

  return out
}

/**
 * Pure TypeScript, zero-dependency, multi-page A4 PDF 1.4 generator.
 * Produces valid binary PDF bytes (`%PDF-1.4`, xref table, startxref, `%%EOF`).
 */
export function generateReportPdfBytes(snapshot: ReportSnapshot): Uint8Array {
  const entries = buildSectionLines(snapshot)
  const pagesContent: string[] = []
  let cmds: string[] = []
  let y = 740
  let pageNum = 0

  const startPage = () => {
    pageNum++
    cmds = [
      // Navy government header bar
      '0.05 0.16 0.26 rg',
      `0 ${PAGE_HEIGHT - 82} ${PAGE_WIDTH} 82 re f`,
      '1 1 1 rg',
      `BT /F2 15 Tf ${MARGIN_X} ${PAGE_HEIGHT - 36} Td (TN Cyber Intelligence - Investigation Report) Tj ET`,
      `BT /F3 9 Tf ${MARGIN_X} ${PAGE_HEIGHT - 56} Td (${pdfSafeText(`${snapshot.reportId} | v${snapshot.version} | ${snapshot.reportType.toUpperCase()}`)}) Tj ET`,
      `BT /F1 8 Tf ${MARGIN_X} ${PAGE_HEIGHT - 70} Td (${pdfSafeText(`Generated: ${snapshot.generatedAt} | SYNTHETIC PROTOTYPE`)}) Tj ET`,
      // Footer line
      '0.25 0.32 0.42 rg',
      `BT /F1 7 Tf ${MARGIN_X} 24 Td (Synthetic prototype - Provisional priority does not establish liability. Tamil text preserved in JSON/Print.) Tj ET`,
      `BT /F1 8 Tf ${PAGE_WIDTH - 65} 24 Td (Page ${pageNum}) Tj ET`,
    ]
    y = PAGE_HEIGHT - 110
  }

  startPage()
  for (const entry of entries) {
    const needed = entry.kind === 'h' ? 26 : 13
    if (y - needed < 48) {
      pagesContent.push(cmds.join('\n'))
      startPage()
    }
    if (entry.kind === 'h') {
      y -= 8
      cmds.push('0.05 0.22 0.34 rg')
      cmds.push(`BT /F2 11 Tf ${MARGIN_X} ${y} Td (${pdfSafeText(entry.text)}) Tj ET`)
      y -= 16
    } else {
      cmds.push('0.10 0.14 0.20 rg')
      cmds.push(`BT /F3 8.5 Tf ${MARGIN_X} ${y} Td (${pdfSafeText(entry.text)}) Tj ET`)
      y -= 12.5
    }
  }
  pagesContent.push(cmds.join('\n'))

  // Assemble PDF objects:
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, 5: F3 Courier, then pairs (Page, Content)
  const objects: string[] = []
  const pageObjNums: number[] = []
  let nextObj = 6
  const pagePairs: Array<{ pageObj: number; contentObj: number; stream: string }> = []
  for (const stream of pagesContent) {
    const pageObj = nextObj++
    const contentObj = nextObj++
    pageObjNums.push(pageObj)
    pagePairs.push({ pageObj, contentObj, stream })
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`)
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n')
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n')
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n')

  for (const pair of pagePairs) {
    objects.push(
      `${pair.pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${pair.contentObj} 0 R >>\nendobj\n`,
    )
    objects.push(
      `${pair.contentObj} 0 obj\n<< /Length ${pair.stream.length} >>\nstream\n${pair.stream}\nendstream\nendobj\n`,
    )
  }

  const encoder = new TextEncoder()
  const header = '%PDF-1.4\n'
  const offsets: number[] = [0]
  let body = ''
  let pos = encoder.encode(header).byteLength
  for (const obj of objects) {
    offsets.push(pos)
    body += obj
    pos += encoder.encode(obj).byteLength
  }

  const xrefStart = pos
  let xref = `xref\n0 ${offsets.length}\n0000000000 65535 f \n`
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  const trailer = `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  return encoder.encode(header + body + xref + trailer)
}
