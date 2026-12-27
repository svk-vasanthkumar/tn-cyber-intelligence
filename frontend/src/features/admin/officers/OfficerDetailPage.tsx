import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { KeyRound, Pencil, ShieldAlert, UserCheck, UserX } from 'lucide-react'
import { services } from '../../../services'
import { ServiceError } from '../../../services/contracts/service'
import type { OfficerRole } from '../../../types/domain/models'
import { useAuth } from '../../../store/auth'
import { useMockQuery } from '../../../hooks/useMockQuery'
import { Alert, Card, EmptyState, ErrorState, Skeleton } from '../../../components/ui/Display'
import { Button } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import { formatIstDateTime, statusLabel, statusTone } from '../../dashboard/utils/format'
import { AccountStatusDialog } from './components/AccountStatusDialog'
import { RoleChangeDialog } from './components/RoleChangeDialog'
import { PasswordResetDialog } from './components/PasswordResetDialog'
import '../../../styles/administration.css'

function mapOfficerError(error: unknown): string {
  if (error instanceof ServiceError) {
    if (error.fields?.self === 'deactivation')
      return 'admin.officers.errors.selfDeactivation'
    if (error.fields?.active === 'lastAdmin')
      return 'admin.officers.errors.lastAdminDeactivate'
    if (error.fields?.role === 'selfDemotion')
      return 'admin.officers.errors.selfDemotion'
    if (error.fields?.role === 'lastAdmin')
      return 'admin.officers.errors.lastAdminDemote'
    return error.translationKey
  }
  return 'mock.errors.internal'
}

export function OfficerDetailPage() {
  const { officerId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const currentOfficer = useAuth((state) => state.officer)

  const load = useCallback(async () => {
    if (!currentOfficer) throw new ServiceError('unauthorised')
    return services.officers.detail(officerId, { officerId: currentOfficer.id })
  }, [officerId, currentOfficer])

  const { data: detail, error } = useMockQuery(load)
  const [statusOpen, setStatusOpen] = useState(false)
  const [roleOpen, setRoleOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (error) {
    return (
      <div className="stack">
        <PageHeader title={t('admin.officers.detailTitle')} />
        <Card className="shell-panel">
          <ErrorState title={t('admin.officers.notFound')}>
            <p>{t('admin.officers.notFoundBody')}</p>
            <Link className="btn primary" to="/admin/officers">
              {t('admin.officers.backToList')}
            </Link>
          </ErrorState>
        </Card>
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="stack">
        <PageHeader title={t('admin.officers.detailTitle')} />
        <Card className="shell-panel">
          <Skeleton />
        </Card>
      </div>
    )
  }

  const officer = detail.officer
  const isSelf = currentOfficer?.id === officer.id

  async function runAction(action: () => Promise<void>, successKey: string, close: () => void) {
    setBusy(true)
    setActionError(null)
    try {
      await action()
      setNotice(t(successKey, { username: officer.username }))
      close()
    } catch (cause) {
      setActionError(t(mapOfficerError(cause)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={officer.name}
        description={`${t('auth.roles.' + officer.role)} · ${officer.username}`}
      >
        <div className="adm-actions">
          <Link className="btn outline" to="/admin/officers">
            {t('admin.officers.backToList')}
          </Link>
          <Link
            className="btn outline"
            to={`/admin/officers/${encodeURIComponent(officer.id)}/edit`}
          >
            <Pencil size={16} aria-hidden="true" />
            {t('admin.officers.edit')}
          </Link>
          <Button
            tone="outline"
            disabled={isSelf && officer.role === 'administrator'}
            onClick={() => {
              setActionError(null)
              setRoleOpen(true)
            }}
          >
            <ShieldAlert size={16} aria-hidden="true" />
            {t('admin.officers.changeRole')}
          </Button>
          <Button
            tone="outline"
            onClick={() => {
              setActionError(null)
              setResetOpen(true)
            }}
          >
            <KeyRound size={16} aria-hidden="true" />
            {t('admin.officers.resetPassword')}
          </Button>
          <Button
            tone={officer.active ? 'danger' : 'primary'}
            disabled={officer.active && (isSelf || detail.isProtectedLastAdmin)}
            onClick={() => {
              setActionError(null)
              setStatusOpen(true)
            }}
          >
            {officer.active ? (
              <UserX size={16} aria-hidden="true" />
            ) : (
              <UserCheck size={16} aria-hidden="true" />
            )}
            {t(
              officer.active
                ? 'admin.officers.deactivate'
                : 'admin.officers.activate',
            )}
          </Button>
        </div>
      </PageHeader>

      {notice && <Alert tone="success">{notice}</Alert>}
      {detail.isProtectedLastAdmin && (
        <Alert tone="warning">{t('admin.officers.lastAdminBanner')}</Alert>
      )}

      <div className="adm-detail-grid">
        <Card className="shell-panel stack">
          <h2>{t('admin.officers.profileHeading')}</h2>
          <dl className="adm-kv">
            <div>
              <dt>{t('admin.officers.officerId')}</dt>
              <dd className="adm-mono">{officer.id}</dd>
            </div>
            <div>
              <dt>{t('admin.officers.username')}</dt>
              <dd className="adm-mono">{officer.username}</dd>
            </div>
            <div>
              <dt>{t('admin.officers.role')}</dt>
              <dd>{t('auth.roles.' + officer.role)}</dd>
            </div>
            <div>
              <dt>{t('admin.officers.status')}</dt>
              <dd>
                <span
                  className="adm-badge"
                  style={{
                    ['--tone' as string]: officer.active
                      ? 'var(--success)'
                      : 'var(--error)',
                  }}
                >
                  {t(
                    officer.active
                      ? 'admin.officers.active'
                      : 'admin.officers.inactive',
                  )}
                </span>
              </dd>
            </div>
            <div>
              <dt>{t('admin.officers.createdAt')}</dt>
              <dd>
                {officer.createdAt
                  ? formatIstDateTime(officer.createdAt, i18n.language)
                  : t('admin.officers.seededBaseline')}
              </dd>
            </div>
            <div>
              <dt>{t('admin.officers.lastRecordedLogin')}</dt>
              <dd>
                {detail.lastRecordedLoginAt
                  ? formatIstDateTime(detail.lastRecordedLoginAt, i18n.language)
                  : t('admin.officers.noRecordedLogin')}
              </dd>
            </div>
            <div>
              <dt>{t('admin.officers.recordedLogins')}</dt>
              <dd>{detail.loginCount}</dd>
            </div>
            <div>
              <dt>{t('admin.officers.credentialUpdatedAt')}</dt>
              <dd>
                {officer.credentialUpdatedAt
                  ? formatIstDateTime(officer.credentialUpdatedAt, i18n.language)
                  : t('admin.officers.seededCredential')}
              </dd>
            </div>
          </dl>
          <div>
            <h3>{t('admin.officers.effectivePermissions')}</h3>
            <ul className="adm-perm-list">
              {detail.permissions.map((perm) => (
                <li key={perm} className="adm-badge">
                  {t('admin.permissions.keys.' + perm)}
                </li>
              ))}
            </ul>
          </div>
        </Card>

        <Card className="shell-panel stack">
          <h2>{t('admin.officers.associatedInvestigations')}</h2>
          {detail.investigations.length === 0 ? (
            <EmptyState title={t('admin.officers.noInvestigations')} />
          ) : (
            <div className="table-wrap" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('admin.officers.reference')}</th>
                    <th scope="col">{t('admin.officers.status')}</th>
                    <th scope="col">{t('admin.officers.createdAt')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.investigations.map((inv) => (
                    <tr key={inv.id}>
                      <td>
                        <Link to={`/investigations/${encodeURIComponent(inv.id)}`}>
                          {inv.id}
                        </Link>
                        <div className="adm-mono">
                          <small>{inv.sourceReference}</small>
                        </div>
                      </td>
                      <td>
                        <span
                          className="adm-badge"
                          style={{ ['--tone' as string]: statusTone(inv.status) }}
                        >
                          {statusLabel(inv.status, t)}
                        </span>
                      </td>
                      <td>{formatIstDateTime(inv.createdAt, i18n.language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card className="shell-panel stack">
        <h2>{t('admin.officers.reviewActivity')}</h2>
        {detail.reviews.length === 0 ? (
          <EmptyState title={t('admin.officers.noReviews')} />
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('admin.officers.reference')}</th>
                  <th scope="col">{t('admin.officers.decision')}</th>
                  <th scope="col">{t('admin.officers.recordedAt')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.reviews.map((rev) => (
                  <tr key={rev.id}>
                    <td>
                      <Link
                        to={`/reviews/${encodeURIComponent(rev.investigationId)}`}
                      >
                        {rev.investigationId}
                      </Link>
                    </td>
                    <td>
                      <span
                        className="adm-badge"
                        style={{ ['--tone' as string]: statusTone(rev.decision) }}
                      >
                        {statusLabel(rev.decision, t)}
                      </span>
                    </td>
                    <td>{formatIstDateTime(rev.createdAt, i18n.language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="shell-panel stack">
        <div className="adm-toolbar">
          <h2>{t('admin.officers.auditHistory')}</h2>
          <Link className="btn outline" to={`/admin/audit?actor=${encodeURIComponent(officer.id)}`}>
            {t('admin.audit.title')}
          </Link>
        </div>
        {detail.auditEvents.length === 0 ? (
          <EmptyState title={t('admin.audit.empty')} />
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('admin.audit.timestamp')}</th>
                  <th scope="col">{t('admin.audit.action')}</th>
                  <th scope="col">{t('admin.audit.resource')}</th>
                  <th scope="col">{t('admin.audit.outcome')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.auditEvents.slice(0, 15).map((ev) => (
                  <tr key={ev.id}>
                    <td>{formatIstDateTime(ev.createdAt, i18n.language)}</td>
                    <td className="adm-mono">
                      <Link to={`/admin/audit/${encodeURIComponent(ev.id)}`}>
                        {ev.action}
                      </Link>
                    </td>
                    <td>
                      {ev.resourceType}
                      {ev.resourceId ? ` · ${ev.resourceId}` : ''}
                    </td>
                    <td>
                      <span
                        className="adm-badge"
                        style={{ ['--tone' as string]: statusTone(ev.outcome) }}
                      >
                        {statusLabel(ev.outcome, t)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <AccountStatusDialog
        open={statusOpen}
        officer={officer}
        nextActive={!officer.active}
        busy={busy}
        error={actionError}
        onClose={() => {
          setStatusOpen(false)
          setActionError(null)
        }}
        onConfirm={() => {
          if (!currentOfficer) return
          void runAction(
            async () => {
              await services.officers.setActive(officer.id, !officer.active, {
                officerId: currentOfficer.id,
              })
            },
            officer.active
              ? 'admin.officers.deactivatedNotice'
              : 'admin.officers.activatedNotice',
            () => setStatusOpen(false),
          )
        }}
      />

      <RoleChangeDialog
        open={roleOpen}
        officer={officer}
        busy={busy}
        error={actionError}
        onClose={() => {
          setRoleOpen(false)
          setActionError(null)
        }}
        onConfirm={(nextRole: OfficerRole) => {
          if (!currentOfficer) return
          void runAction(
            async () => {
              await services.officers.changeRole(officer.id, nextRole, {
                officerId: currentOfficer.id,
              })
            },
            'admin.officers.roleChangedNotice',
            () => setRoleOpen(false),
          )
        }}
      />

      <PasswordResetDialog
        open={resetOpen}
        officer={officer}
        busy={busy}
        error={actionError}
        onClose={() => {
          setResetOpen(false)
          setActionError(null)
        }}
        onConfirm={(password, confirmPassword) => {
          if (!currentOfficer) return
          void runAction(
            async () => {
              await services.officers.resetPassword(
                officer.id,
                password,
                confirmPassword,
                { officerId: currentOfficer.id },
              )
            },
            'admin.officers.passwordResetNotice',
            () => setResetOpen(false),
          )
        }}
      />
    </div>
  )
}
