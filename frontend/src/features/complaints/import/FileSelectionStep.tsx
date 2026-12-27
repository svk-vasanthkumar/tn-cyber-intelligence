import { useRef, useState, type DragEvent } from 'react'
import { Download, FileSpreadsheet, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../components/ui/Controls'
import { Alert, Card } from '../../../components/ui/Display'
import {
  downloadCsvTemplate,
  downloadXlsxTemplate,
} from '../utils/export'
import type { ParsedImportFile } from '../utils/parsing'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
}

export function FileSelectionStep({
  parsedFile,
  parsing,
  errorMessage,
  onFileSelected,
  onNext,
}: {
  parsedFile: ParsedImportFile | null
  parsing: boolean
  errorMessage: string | null
  onFileSelected: (file: File) => void
  onNext: () => void
}) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) onFileSelected(file)
  }

  return (
    <Card className="cmp-panel">
      <div className="cmp-panel-head">
        <h2>{t('complaints.import.steps.file')}</h2>
      </div>

      <Alert tone="info">{t('complaints.import.limitsNote')}</Alert>

      {errorMessage && <Alert tone="error">{errorMessage}</Alert>}

      <div
        className="cmp-dropzone"
        data-dragging={dragging}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <Upload aria-hidden="true" />
        <strong>{t('complaints.import.dropTitle')}</strong>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.xlsx"
          aria-label={t('complaints.import.selectFile')}
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onFileSelected(file)
            e.target.value = ''
          }}
        />
        <Button
          tone={parsedFile ? 'outline' : 'primary'}
          loading={parsing}
          onClick={() => inputRef.current?.click()}
        >
          <FileSpreadsheet aria-hidden="true" />
          {parsedFile
            ? t('complaints.import.replaceFile')
            : t('complaints.import.selectFile')}
        </Button>

        {parsedFile && (
          <div role="status" className="row">
            <span className="cmp-mono">{parsedFile.fileName}</span>
            <span>· {formatBytes(parsedFile.fileSize)}</span>
            <span>
              ·{' '}
              {t('complaints.import.rowsDetected', {
                count: parsedFile.sheets[0].rows.length,
                blank: parsedFile.sheets[0].blankRowsIgnored,
              })}
            </span>
          </div>
        )}
      </div>

      <Card className="cmp-panel">
        <div className="cmp-panel-head">
          <h3>{t('complaints.import.templatesTitle')}</h3>
        </div>
        <p>{t('complaints.import.templatesHelp')}</p>
        <div className="row">
          <Button tone="outline" onClick={() => downloadCsvTemplate()}>
            <Download aria-hidden="true" />
            {t('complaints.import.downloadCsvTemplate')}
          </Button>
          <Button tone="outline" onClick={() => void downloadXlsxTemplate()}>
            <Download aria-hidden="true" />
            {t('complaints.import.downloadXlsxTemplate')}
          </Button>
        </div>
      </Card>

      <div className="cmp-step-actions">
        <span />
        <Button tone="primary" disabled={!parsedFile || parsing} onClick={onNext}>
          {t('complaints.import.nextToMapping')}
        </Button>
      </div>
    </Card>
  )
}
