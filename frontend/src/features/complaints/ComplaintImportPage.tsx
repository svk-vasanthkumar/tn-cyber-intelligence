import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { services } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type {
  BulkImportMode,
  BulkImportResult,
  BulkImportRowInput,
} from '../../../types/domain/models'
import { useAuth } from '../../../store/auth'
import { Button } from '../../../components/ui/Controls'
import { Alert } from '../../../components/ui/Display'
import { PageHeader } from '../../../components/ui/Navigation'
import {
  ImportParseError,
  parseComplaintFile,
  type ParsedImportFile,
} from '../utils/parsing'
import {
  suggestColumnMapping,
  validateImportRows,
  type ColumnMapping,
} from '../utils/validation'
import { FileSelectionStep } from './import/FileSelectionStep'
import { ColumnMappingStep } from './import/ColumnMappingStep'
import { ImportPreviewStep } from './import/ImportPreviewStep'
import { ImportResultsStep } from './import/ImportResultsStep'
import '../../styles/complaints.css'

type ImportStep = 'file' | 'mapping' | 'validation' | 'execute' | 'results'
const stepOrder: ImportStep[] = [
  'file',
  'mapping',
  'validation',
  'execute',
  'results',
]

export function ComplaintImportPage() {
  const { t } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const officerId = officer?.id ?? ''
  const [trackedOfficer, setTrackedOfficer] = useState(officerId)

  const [step, setStep] = useState<ImportStep>('file')
  const [parsedFile, setParsedFile] = useState<ParsedImportFile | null>(null)
  const [sheetIndex, setSheetIndex] = useState(0)
  const [mapping, setMapping] = useState<ColumnMapping>({})
  const [existingRefs, setExistingRefs] = useState<Set<string>>(new Set())
  const [mode, setMode] = useState<BulkImportMode>('valid_only')
  const [parsing, setParsing] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [executing, setExecuting] = useState(false)
  const [executeError, setExecuteError] = useState<string | null>(null)
  const [result, setResult] = useState<BulkImportResult | null>(null)
  const stepHeadingRef = useRef<HTMLDivElement>(null)
  const submitLock = useRef(false)

  // Clear preview state immediately if authenticated officer changes
  if (trackedOfficer !== officerId) {
    setTrackedOfficer(officerId)
    setStep('file')
    setParsedFile(null)
    setSheetIndex(0)
    setMapping({})
    setExistingRefs(new Set())
    setParseError(null)
    setExecuteError(null)
    setResult(null)
  }

  useEffect(() => {
    stepHeadingRef.current?.focus({ preventScroll: true })
  }, [step])

  const activeSheet = parsedFile?.sheets[sheetIndex] ?? null

  const validatedRows = useMemo(() => {
    if (!activeSheet) return []
    return validateImportRows(activeSheet.rows, mapping, existingRefs, t)
  }, [activeSheet, mapping, existingRefs, t])

  async function handleFileSelected(file: File) {
    setParsing(true)
    setParseError(null)
    try {
      const parsed = await parseComplaintFile(file)
      setParsedFile(parsed)
      setSheetIndex(0)
      setMapping(suggestColumnMapping(parsed.sheets[0].headers))
      setResult(null)
      setExecuteError(null)
    } catch (error) {
      setParsedFile(null)
      if (error instanceof ImportParseError) {
        setParseError(t('complaints.import.errors.' + error.code))
      } else {
        setParseError(t('complaints.import.errors.parseFailed'))
      }
    } finally {
      setParsing(false)
    }
  }

  function handleSheetChange(nextIndex: number) {
    setSheetIndex(nextIndex)
    if (parsedFile?.sheets[nextIndex]) {
      setMapping(suggestColumnMapping(parsedFile.sheets[nextIndex].headers))
    }
  }

  async function goToValidation() {
    setExecuteError(null)
    try {
      const rows = await services.complaints.overview()
      setExistingRefs(
        new Set(rows.map((item) => item.complaint.reference.toLowerCase())),
      )
      setStep('validation')
    } catch (error) {
      setExecuteError(
        error instanceof ServiceError
          ? t(error.translationKey)
          : t('mock.errors.internal'),
      )
    }
  }

  async function handleExecuteImport() {
    if (!officer || !activeSheet || submitLock.current) return
    submitLock.current = true
    setExecuting(true)
    setExecuteError(null)

    const payload: BulkImportRowInput[] = validatedRows.map((row) =>
      row.input
        ? row.input
        : {
            rowNumber: row.rowNumber,
            reference: row.reference,
            description:
              activeSheet.rows.find((r) => r.rowNumber === row.rowNumber)
                ?.values[mapping.description ?? -1] ?? '',
            district: row.district,
            category: null,
            source: 'import',
            language: 'en',
          },
    )

    try {
      const importResult = await services.complaints.bulkImport(
        payload,
        mode,
        { officerId: officer.id },
      )
      setResult(importResult)
      setStep('results')
    } catch (error) {
      setExecuteError(
        error instanceof ServiceError
          ? `${t(error.translationKey)} ${t('complaints.import.outcomeFailed')}`
          : t('complaints.import.outcomeFailed'),
      )
    } finally {
      submitLock.current = false
      setExecuting(false)
    }
  }

  function restart() {
    setStep('file')
    setParsedFile(null)
    setSheetIndex(0)
    setMapping({})
    setExistingRefs(new Set())
    setMode('valid_only')
    setParseError(null)
    setExecuteError(null)
    setResult(null)
  }

  const currentIdx = stepOrder.indexOf(step)

  if (!officer) return null

  return (
    <div className="cmp-root">
      <div className="cmp-header">
        <div className="cmp-header-text">
          <PageHeader
            title={t('complaints.import.title')}
            description={t('complaints.import.subtitle')}
          />
        </div>
        {step !== 'file' && (
          <Button tone="outline" onClick={restart} disabled={executing}>
            {t('complaints.import.cancelRestart')}
          </Button>
        )}
      </div>

      <Alert tone="info">{t('complaints.prototypeBanner')}</Alert>

      <ol className="cmp-stepper" aria-label={t('complaints.import.title')}>
        {stepOrder.map((stepKey, idx) => (
          <li
            key={stepKey}
            className="cmp-step"
            data-state={
              idx < currentIdx
                ? 'done'
                : idx === currentIdx
                  ? 'current'
                  : 'pending'
            }
            aria-current={idx === currentIdx ? 'step' : undefined}
          >
            <span className="cmp-step-num" aria-hidden="true">
              {idx + 1}
            </span>
            <span>{t('complaints.import.steps.' + stepKey)}</span>
          </li>
        ))}
      </ol>

      <div ref={stepHeadingRef} tabIndex={-1}>
        {step === 'file' && (
          <FileSelectionStep
            parsedFile={parsedFile}
            parsing={parsing}
            errorMessage={parseError}
            onFileSelected={(file) => void handleFileSelected(file)}
            onNext={() => setStep('mapping')}
          />
        )}

        {step === 'mapping' && parsedFile && activeSheet && (
          <ColumnMappingStep
            parsedFile={parsedFile}
            sheetIndex={sheetIndex}
            sheet={activeSheet}
            mapping={mapping}
            onSheetChange={handleSheetChange}
            onMappingChange={setMapping}
            onBack={() => setStep('file')}
            onNext={() => void goToValidation()}
          />
        )}

        {(step === 'validation' || step === 'execute') && activeSheet && (
          <ImportPreviewStep
            rows={validatedRows}
            blankRowsIgnored={activeSheet.blankRowsIgnored}
            mode={mode}
            confirmStage={step === 'execute'}
            executing={executing}
            executeError={executeError}
            onModeChange={setMode}
            onBack={() =>
              setStep(step === 'execute' ? 'validation' : 'mapping')
            }
            onProceedToConfirm={() => setStep('execute')}
            onExecute={() => void handleExecuteImport()}
          />
        )}

        {step === 'results' && result && (
          <ImportResultsStep result={result} onRestart={restart} />
        )}
      </div>
    </div>
  )
}
