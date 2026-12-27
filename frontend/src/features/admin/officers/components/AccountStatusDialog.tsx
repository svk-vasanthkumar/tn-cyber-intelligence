import { useTranslation } from 'react-i18next'
import type { Officer } from '../../../../types/domain/models'
import { Alert } from '../../../../components/ui/Display'
import { Button } from '../../../../components/ui/Controls'
import { Modal } from '../../../../components/ui/Overlays'

export function AccountStatusDialog({
  open,
  officer,
  nextActive,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean
  officer: Officer | null
  nextActive: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useTranslation()
  if (!officer) return null
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(
        nextActive
          ? 'admin.officers.activateTitle'
          : 'admin.officers.deactivateTitle',
      )}
    >
      <div className="stack">
        <dl className="adm-kv">
          <div>
            <dt>{t('admin.officers.officer')}</dt>
            <dd>
              {officer.name} (<span className="adm-mono">{officer.username}</span>)
            </dd>
          </div>
          <div>
            <dt>{t('admin.officers.currentStatus')}</dt>
            <dd>
              {t(
                officer.active
                  ? 'admin.officers.active'
                  : 'admin.officers.inactive',
              )}
            </dd>
          </div>
          <div>
            <dt>{t('admin.officers.proposedStatus')}</dt>
            <dd>
              {t(
                nextActive
                  ? 'admin.officers.active'
                  : 'admin.officers.inactive',
              )}
            </dd>
          </div>
        </dl>
        <Alert tone={nextActive ? 'info' : 'warning'}>
          {t(
            nextActive
              ? 'admin.officers.activateConsequence'
              : 'admin.officers.deactivateConsequence',
          )}
        </Alert>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="row justify-end">
          <Button tone="outline" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button
            tone={nextActive ? 'primary' : 'danger'}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy
              ? t('admin.officers.saving')
              : t(
                  nextActive
                    ? 'admin.officers.confirmActivate'
                    : 'admin.officers.confirmDeactivate',
                )}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
