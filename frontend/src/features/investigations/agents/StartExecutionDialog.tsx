import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ExecutionScenario } from '../../../types/domain/models'
import { EXECUTION_SCENARIOS } from '../../../services/mock/workflowDefinition'
import { usePermission } from '../../../hooks/usePermission'
import { Button, Select } from '../../../components/ui/Controls'
import { Alert } from '../../../components/ui/Display'
import { Modal } from '../../../components/ui/Overlays'

interface StartExecutionDialogProps {
  open: boolean
  investigationId: string
  sourceReference: string
  ownerName: string
  complaintCount: number
  indicatorCount: number
  agentCount: number
  defaultScenario: ExecutionScenario
  onClose: () => void
  onConfirm: (scenario?: ExecutionScenario) => Promise<void>
}

export function StartExecutionDialog({
  open,
  investigationId,
  sourceReference,
  ownerName,
  complaintCount,
  indicatorCount,
  agentCount,
  defaultScenario,
  onClose,
  onConfirm,
}: StartExecutionDialogProps) {
  const { t } = useTranslation()
  const isAdmin = usePermission('administer')
  const [selectedScenario, setSelectedScenario] =
    useState<ExecutionScenario>(defaultScenario)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeScenario = isAdmin ? selectedScenario : defaultScenario

  async function handleConfirm() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm(isAdmin ? selectedScenario : undefined)
      onClose()
    } catch (err) {
      setError(
        err instanceof Error && 'translationKey' in err
          ? String((err as { translationKey: string }).translationKey)
          : 'mock.errors.internal',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) {
          setError(null)
          onClose()
        }
      }}
      title={t('agents.dialog.title')}
    >
      <div className="stack">
        <Alert tone="warning">{t('agents.dialog.description')}</Alert>
        <dl className="agt-dialog-list">
          <div className="agt-dialog-row">
            <dt>{t('agents.dialog.reference')}</dt>
            <dd className="agt-mono">{investigationId}</dd>
          </div>
          <div className="agt-dialog-row">
            <dt>{t('agents.dialog.source')}</dt>
            <dd className="agt-mono">{sourceReference}</dd>
          </div>
          <div className="agt-dialog-row">
            <dt>{t('agents.dialog.complaints')}</dt>
            <dd>{complaintCount}</dd>
          </div>
          <div className="agt-dialog-row">
            <dt>{t('agents.dialog.indicators')}</dt>
            <dd>{indicatorCount}</dd>
          </div>
          <div className="agt-dialog-row">
            <dt>{t('agents.dialog.owner')}</dt>
            <dd>{ownerName}</dd>
          </div>
          <div className="agt-dialog-row">
            <dt>{t('agents.dialog.agentCount')}</dt>
            <dd>{agentCount}</dd>
          </div>
          <div className="agt-dialog-row">
            <dt>{t('agents.dialog.mode')}</dt>
            <dd>{t('agents.dialog.offlineMode')}</dd>
          </div>
          {!isAdmin && (
            <div className="agt-dialog-row">
              <dt>{t('agents.dialog.scenario')}</dt>
              <dd>{t('mock.scenarios.' + activeScenario)}</dd>
            </div>
          )}
        </dl>

        {isAdmin && (
          <div className="stack">
            <Select
              label={t('agents.dialog.scenario')}
              value={selectedScenario}
              onChange={(event) =>
                setSelectedScenario(event.target.value as ExecutionScenario)
              }
            >
              {EXECUTION_SCENARIOS.map((value) => (
                <option key={value} value={value}>
                  {t('mock.scenarios.' + value)}
                </option>
              ))}
            </Select>
            <small>{t('agents.dialog.adminScenarioNote')}</small>
          </div>
        )}

        {error && <Alert tone="error">{t(error)}</Alert>}

        <div className="row justify-end">
          <Button tone="outline" disabled={busy} onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button tone="primary" disabled={busy} onClick={handleConfirm}>
            {busy ? t('agents.dialog.starting') : t('agents.dialog.confirm')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
