import { useTranslation } from 'react-i18next'
import { Button, Select } from '../../../components/ui/Controls'
import { Alert, Card } from '../../../components/ui/Display'
import type { ParsedImportFile, ParsedSheet } from '../utils/parsing'
import {
  IMPORT_FIELDS,
  validateColumnMapping,
  type ColumnMapping,
  type ImportFieldKey,
} from '../utils/validation'

export function ColumnMappingStep({
  parsedFile,
  sheetIndex,
  sheet,
  mapping,
  onSheetChange,
  onMappingChange,
  onBack,
  onNext,
}: {
  parsedFile: ParsedImportFile
  sheetIndex: number
  sheet: ParsedSheet
  mapping: ColumnMapping
  onSheetChange: (index: number) => void
  onMappingChange: (next: ColumnMapping) => void
  onBack: () => void
  onNext: () => void
}) {
  const { t } = useTranslation()
  const { missing, duplicateColumns } = validateColumnMapping(mapping)
  const canProceed = missing.length === 0 && duplicateColumns.length === 0

  function setField(field: ImportFieldKey, value: string) {
    const next = { ...mapping }
    if (value === '') {
      delete next[field]
    } else {
      next[field] = Number(value)
    }
    onMappingChange(next)
  }

  return (
    <Card className="cmp-panel">
      <div className="cmp-panel-head">
        <h2>{t('complaints.import.mappingTitle')}</h2>
        <small className="cmp-mono">{parsedFile.fileName}</small>
      </div>

      <p>{t('complaints.import.mappingHelp')}</p>

      {parsedFile.sheets.length > 1 && (
        <Select
          label={t('complaints.import.worksheetLabel')}
          value={String(sheetIndex)}
          onChange={(e) => onSheetChange(Number(e.target.value))}
        >
          {parsedFile.sheets.map((item, idx) => (
            <option key={item.name} value={idx}>
              {item.name} ({item.rows.length})
            </option>
          ))}
        </Select>
      )}

      {sheet.duplicateHeaders && (
        <Alert tone="warning">
          {t('complaints.import.duplicateHeadersWarning')}
        </Alert>
      )}

      {sheet.formulaCellCount > 0 && (
        <Alert tone="warning">
          {t('complaints.import.formulaWarning', {
            count: sheet.formulaCellCount,
          })}
        </Alert>
      )}

      {duplicateColumns.length > 0 && (
        <Alert tone="error">
          {t('complaints.import.duplicateMappingError')}
        </Alert>
      )}

      {missing.length > 0 && (
        <Alert tone="warning">
          {t('complaints.import.missingMappingError', {
            fields: missing
              .map((key) => t('complaints.import.fields.' + key))
              .join(', '),
          })}
        </Alert>
      )}

      <div className="cmp-mapping-grid">
        {IMPORT_FIELDS.map((field) => {
          const selectedIdx = mapping[field.key]
          const sample =
            selectedIdx !== undefined && sheet.rows[0]
              ? sheet.rows[0].values[selectedIdx] ?? ''
              : ''
          return (
            <div key={field.key} className="cmp-map-row">
              <Select
                label={
                  t('complaints.import.fields.' + field.key) +
                  (field.required ? ' *' : '')
                }
                value={selectedIdx === undefined ? '' : String(selectedIdx)}
                onChange={(e) => setField(field.key, e.target.value)}
              >
                <option value="">{t('complaints.import.ignoreColumn')}</option>
                {sheet.headers.map((header, idx) => (
                  <option key={`${header}-${idx}`} value={idx}>
                    {header}
                  </option>
                ))}
              </Select>
              {sample && (
                <small>
                  {sample.length > 72 ? sample.slice(0, 72) + '…' : sample}
                </small>
              )}
            </div>
          )
        })}
      </div>

      <div className="cmp-step-actions">
        <Button tone="outline" onClick={onBack}>
          {t('complaints.import.back')}
        </Button>
        <Button tone="primary" disabled={!canProceed} onClick={onNext}>
          {t('complaints.import.nextToPreview')}
        </Button>
      </div>
    </Card>
  )
}
