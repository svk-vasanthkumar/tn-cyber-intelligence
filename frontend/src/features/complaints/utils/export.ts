import writeXlsxFile, { type Row } from 'write-excel-file/browser'
import type { BulkImportRowResult } from '../../../types/domain/models'

const TEMPLATE_HEADERS = [
  'complaint_ref',
  'description',
  'district',
  'category',
  'source',
  'language',
  'created_at',
] as const

const TEMPLATE_SAMPLE_ROWS: string[][] = [
  [
    'TN-SAMPLE-CSV-001',
    'Caller claimed to be from a bank and shared https://phish-demo.example asking for account update. Contact: +91-XXXXXX-901.',
    'Chennai',
    'kyc',
    'import',
    'en',
    '2026-02-01',
  ],
  [
    'TN-SAMPLE-CSV-002',
    'போலி முதலீட்டுத் திட்டம் https://invest-demo.example மூலம் பணம் செலுத்தக் கூறினர். UPI: demo-sample@example.',
    'Madurai',
    'investment',
    'import',
    'ta',
    '2026-02-02',
  ],
  [
    'TN-SAMPLE-CSV-003',
    'Job registration fee kettaanga; email recruiter@example.test la irundhu link vandhuchu.',
    'Coimbatore',
    'jobs',
    'import',
    'tanglish',
    '2026-02-03',
  ],
]

/** Protect exported CSV/XLSX cells against spreadsheet formula injection. */
export function sanitizeSpreadsheetCell(raw: string): string {
  const value = String(raw ?? '')
  if (/^[=+\-@\t\r]/.test(value)) {
    return "'" + value
  }
  return value
}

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

export function buildCsvTemplateContent(): string {
  const lines = [
    TEMPLATE_HEADERS.map(csvCell).join(','),
    ...TEMPLATE_SAMPLE_ROWS.map((row) => row.map(csvCell).join(',')),
  ]
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function downloadCsvTemplate() {
  const blob = new Blob([buildCsvTemplateContent()], {
    type: 'text/csv;charset=utf-8',
  })
  triggerDownload(blob, 'tn-cyber-complaints-sample-template.csv')
}

export async function downloadXlsxTemplate() {
  const headerRow: Row = TEMPLATE_HEADERS.map((header) => ({
    value: header,
    fontWeight: 'bold',
    type: String,
  }))
  const dataRows: Row[] = TEMPLATE_SAMPLE_ROWS.map((row) =>
    row.map((cell) => ({
      value: sanitizeSpreadsheetCell(cell),
      type: String,
    })),
  )
  await writeXlsxFile([headerRow, ...dataRows], {
    sheet: 'Complaints',
  }).toFile('tn-cyber-complaints-sample-template.xlsx')
}

export function buildErrorReportCsv(rows: BulkImportRowResult[]): string {
  const failed = rows.filter((row) => row.outcome !== 'imported')
  const header = ['source_row', 'complaint_ref', 'error_category', 'validation_message']
  const lines = [
    header.map(csvCell).join(','),
    ...failed.map((row) =>
      [
        String(row.rowNumber),
        row.reference,
        row.outcome,
        row.reason ?? '',
      ]
        .map(csvCell)
        .join(','),
    ),
  ]
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function downloadErrorReport(rows: BulkImportRowResult[]) {
  const blob = new Blob([buildErrorReportCsv(rows)], {
    type: 'text/csv;charset=utf-8',
  })
  triggerDownload(blob, 'tn-cyber-import-error-report.csv')
}
