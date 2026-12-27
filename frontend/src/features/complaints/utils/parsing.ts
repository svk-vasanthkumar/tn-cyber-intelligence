import Papa from 'papaparse'
import readXlsxFile, { type Cell } from 'read-excel-file/browser'
import { COMPLAINT_LIMITS } from '../../../services/mock/complaintValidation'
import type { RawSheetRow } from './validation'

export interface ParsedSheet {
  name: string
  headers: string[]
  duplicateHeaders: boolean
  rows: RawSheetRow[]
  blankRowsIgnored: number
  formulaCellCount: number
}

export interface ParsedImportFile {
  fileName: string
  fileSize: number
  extension: 'csv' | 'xlsx'
  sheets: ParsedSheet[]
}

export type ParseErrorCode =
  | 'unsupportedType'
  | 'tooLarge'
  | 'emptyFile'
  | 'tooManyRows'
  | 'parseFailed'
  | 'noRows'
  | 'expandedTooLarge'

export class ImportParseError extends Error {
  constructor(readonly code: ParseErrorCode) {
    super(code)
    this.name = 'ImportParseError'
  }
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

function disambiguateHeaders(raw: string[]): {
  headers: string[]
  duplicateHeaders: boolean
} {
  const seen = new Map<string, number>()
  let duplicateHeaders = false
  const headers = raw.map((value, idx) => {
    const clean = value.trim() || `Column ${idx + 1}`
    const key = clean.toLowerCase()
    const count = (seen.get(key) ?? 0) + 1
    seen.set(key, count)
    if (count > 1) {
      duplicateHeaders = true
      return `${clean} (${count})`
    }
    return clean
  })
  return { headers, duplicateHeaders }
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return ''
    const y = value.getUTCFullYear()
    const m = String(value.getUTCMonth() + 1).padStart(2, '0')
    const d = String(value.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  return String(value)
}

function isBlankRow(values: string[]): boolean {
  return values.every((cell) => cell.trim() === '')
}

function estimateZipUncompressedBytes(buffer: ArrayBuffer): number | null {
  const view = new DataView(buffer)
  const len = view.byteLength
  // Locate End of Central Directory (signature 0x06054b50) within last 65557 bytes
  const minOffset = Math.max(0, len - 65557)
  let eocdOffset = -1
  for (let i = len - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) return null
  const cdSize = view.getUint32(eocdOffset + 12, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)
  let cursor = cdOffset
  let total = 0
  const end = Math.min(len, cdOffset + cdSize)
  while (cursor + 46 <= end) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break
    const uncompressed = view.getUint32(cursor + 24, true)
    const nameLen = view.getUint16(cursor + 28, true)
    const extraLen = view.getUint16(cursor + 30, true)
    const commentLen = view.getUint16(cursor + 32, true)
    total += uncompressed
    if (total > COMPLAINT_LIMITS.maxExpandedXlsxBytes) return total
    cursor += 46 + nameLen + extraLen + commentLen
  }
  return total
}

function buildSheetFromRows(
  name: string,
  headerCells: string[],
  dataRows: { rowNumber: number; values: string[]; formulaColumns: number[] }[],
): ParsedSheet {
  const { headers, duplicateHeaders } = disambiguateHeaders(headerCells)
  let blankRowsIgnored = 0
  let formulaCellCount = 0
  const rows: RawSheetRow[] = []

  for (const row of dataRows) {
    if (isBlankRow(row.values) && row.formulaColumns.length === 0) {
      blankRowsIgnored++
      continue
    }
    formulaCellCount += row.formulaColumns.length
    rows.push({
      rowNumber: row.rowNumber,
      values: headers.map((_, idx) => row.values[idx] ?? ''),
      hasFormula: row.formulaColumns.length > 0,
      formulaColumns: row.formulaColumns,
    })
  }

  if (rows.length > COMPLAINT_LIMITS.maxImportRows) {
    throw new ImportParseError('tooManyRows')
  }
  if (rows.length === 0) {
    throw new ImportParseError('noRows')
  }

  return {
    name,
    headers,
    duplicateHeaders,
    rows,
    blankRowsIgnored,
    formulaCellCount,
  }
}

export async function parseComplaintFile(file: File): Promise<ParsedImportFile> {
  const nameLower = file.name.toLowerCase()
  const isCsv = nameLower.endsWith('.csv')
  const isXlsx = nameLower.endsWith('.xlsx')
  if (!isCsv && !isXlsx) {
    throw new ImportParseError('unsupportedType')
  }
  if (file.size === 0) {
    throw new ImportParseError('emptyFile')
  }
  if (file.size > COMPLAINT_LIMITS.maxImportFileBytes) {
    throw new ImportParseError('tooLarge')
  }

  if (isCsv) {
    let rawText: string
    try {
      rawText = stripBom(await file.text())
    } catch {
      throw new ImportParseError('parseFailed')
    }
    if (!rawText.trim()) throw new ImportParseError('emptyFile')

    const parsed = Papa.parse<string[]>(rawText, {
      skipEmptyLines: false,
      dynamicTyping: false,
    })
    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new ImportParseError('parseFailed')
    }
    const matrix = parsed.data
    if (!matrix.length || isBlankRow(matrix[0] ?? [])) {
      throw new ImportParseError('emptyFile')
    }
    const headerCells = (matrix[0] ?? []).map((cell) => String(cell ?? ''))
    const dataRows = matrix.slice(1).map((values, idx) => ({
      rowNumber: idx + 2,
      values: (values ?? []).map((cell) => String(cell ?? '')),
      formulaColumns: [] as number[],
    }))
    const sheet = buildSheetFromRows('CSV', headerCells, dataRows)
    return {
      fileName: file.name,
      fileSize: file.size,
      extension: 'csv',
      sheets: [sheet],
    }
  }

  // XLSX parsing with zip decompression size guard & formula detection
  const buffer = await file.arrayBuffer()
  const expanded = estimateZipUncompressedBytes(buffer)
  if (expanded === null) {
    throw new ImportParseError('parseFailed')
  }
  if (expanded > COMPLAINT_LIMITS.maxExpandedXlsxBytes) {
    throw new ImportParseError('expandedTooLarge')
  }

  let detailedSheets: { sheet: string; cells: Cell[][] }[]
  try {
    detailedSheets = await readXlsxFile(file, {
      detailed: true,
      trim: false,
      worker: false,
    })
  } catch {
    throw new ImportParseError('parseFailed')
  }

  if (!detailedSheets.length) {
    throw new ImportParseError('emptyFile')
  }

  const sheets: ParsedSheet[] = []
  let firstError: ImportParseError | null = null

  for (const sheet of detailedSheets) {
    const matrix = sheet.cells
    if (!matrix || matrix.length === 0) continue
    const headerCells = matrix[0].map((cell) => formatCellValue(cell?.value))
    if (isBlankRow(headerCells)) continue

    const dataRows = matrix.slice(1).map((rowCells, idx) => {
      const values: string[] = []
      const formulaColumns: number[] = []
      rowCells.forEach((cell, colIdx) => {
        values[colIdx] = formatCellValue(cell?.value)
        if (cell?.formula) formulaColumns.push(colIdx)
      })
      return { rowNumber: idx + 2, values, formulaColumns }
    })

    try {
      sheets.push(buildSheetFromRows(sheet.sheet, headerCells, dataRows))
    } catch (error) {
      if (error instanceof ImportParseError) {
        if (error.code === 'tooManyRows') throw error
        firstError ??= error
      }
    }
  }

  if (!sheets.length) {
    throw firstError ?? new ImportParseError('noRows')
  }

  return {
    fileName: file.name,
    fileSize: file.size,
    extension: 'xlsx',
    sheets,
  }
}
