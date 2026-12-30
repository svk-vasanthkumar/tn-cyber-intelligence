import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Check,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  UserCheck,
  UserX,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { apiOfficers } from '../../../services'
import type { ApiOfficerSummary } from '../../../services/http/adapter'
import { SUPPORTED_BACKEND_ROLES } from '../../../services/http/dto/auth'
import { officerUsernamePattern } from '../../../services/http/dto/administration'
import { ApiError } from '../../../services/http/errors'
import { useAuth } from '../../../store/auth'
import type { OfficerRole } from '../../../types/domain/models'
import {
  Button,
  Checkbox,
  Input,
  LoadingSpinner,
  PasswordInput,
  SearchInput,
  Select,
} from '../../../components/ui/Controls'
import { Alert, Card, EmptyState } from '../../../components/ui/Display'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import { Modal } from '../../../components/ui/Overlays'

const ADMIN_TABS = [
  { to: '/admin/officers', labelKey: 'shell.officers', exact: true },
  { to: '/admin/audit', labelKey: 'shell.audit' },
  { to: '/admin/system', labelKey: 'shell.systemStatus' },
  { to: '/admin/risk-config', labelKey: 'dashSimple.actions.riskConfig' },
]
import { apiErrorTranslationKey } from '../../complaints/connected/apiErrorText'
import { assessPassword, generatePassphrase } from './passwordUtils'
import '../../../styles/administration.css'

function extractServerDetail(cause: unknown): string | null {
  if (cause instanceof ApiError && cause.message && cause.status === 409) {
    return cause.message
  }
  return null
}

function PasswordStrengthMeter({ password }: { password: string }) {
  const { t } = useTranslation()
  const info = assessPassword(password)
  return (
    <div className="adm-strength" aria-live="polite">
      <div className="adm-strength-bar" data-level={info.score} aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <small>
        {t(`officerMgmt.strength.${info.labelKey}`, { count: info.trimmedLength })}
      </small>
    </div>
  )
}

function PasswordChecklist({
  password,
  confirmation,
}: {
  password: string
  confirmation: string
}) {
  const { t } = useTranslation()
  const info = assessPassword(password)
  const matches = password.length > 0 && password === confirmation
  return (
    <ul className="adm-checklist">
      <li data-met={info.meetsMin}>
        {info.meetsMin ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
        <span>{t('officerMgmt.checks.minLength')}</span>
      </li>
      <li data-met={password.length > 0 && info.withinMax}>
        {password.length > 0 && info.withinMax ? (
          <Check size={14} aria-hidden="true" />
        ) : (
          <X size={14} aria-hidden="true" />
        )}
        <span>{t('officerMgmt.checks.maxLength')}</span>
      </li>
      <li data-met={matches}>
        {matches ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
        <span>{t('officerMgmt.checks.match')}</span>
      </li>
    </ul>
  )
}

export function ConnectedOfficerLanding() {
  const { t } = useTranslation()
  const currentUsername = useAuth((s) => s.officer?.username)
  const [officers, setOfficers] = useState<ApiOfficerSummary[]>([])
  const [total, setTotal] = useState(0)
  const [activeAdmins, setActiveAdmins] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<OfficerRole | ''>('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')

  const [roleTarget, setRoleTarget] = useState<ApiOfficerSummary | null>(null)
  const [nextRole, setNextRole] = useState<OfficerRole>('investigator')
  const [statusTarget, setStatusTarget] = useState<ApiOfficerSummary | null>(null)
  const [resetTarget, setResetTarget] = useState<ApiOfficerSummary | null>(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetConfirm, setResetConfirm] = useState('')
  const [copiedReset, setCopiedReset] = useState(false)
  const [modalBusy, setModalBusy] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await apiOfficers.list({
        q: search || undefined,
        role: roleFilter || undefined,
        active: statusFilter === 'all' ? undefined : statusFilter === 'active',
        limit: 200,
      })
      setOfficers(res.items)
      setTotal(res.total)
      setActiveAdmins(res.activeAdmins)
    } catch (cause) {
      setLoadError(apiErrorTranslationKey(cause))
    } finally {
      setLoading(false)
    }
  }, [search, roleFilter, statusFilter])

  useEffect(() => {
    const timer = setTimeout(() => void load(), search ? 200 : 0)
    return () => clearTimeout(timer)
  }, [load, search])

  const activeCount = useMemo(() => officers.filter((o) => o.active).length, [officers])

  async function handleRoleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!roleTarget || modalBusy) return
    setModalBusy(true)
    setModalError(null)
    setNotice(null)
    setActionError(null)
    try {
      const updated = await apiOfficers.update(roleTarget.username, { role: nextRole })
      setNotice(
        t('officerMgmt.roleUpdated', {
          username: updated.username,
          role: t('auth.roles.' + updated.role),
        }),
      )
      setRoleTarget(null)
      await load()
    } catch (cause) {
      setModalError(extractServerDetail(cause) ?? t(apiErrorTranslationKey(cause)))
    } finally {
      setModalBusy(false)
    }
  }

  async function handleStatusSubmit() {
    if (!statusTarget || modalBusy) return
    setModalBusy(true)
    setModalError(null)
    setNotice(null)
    setActionError(null)
    const targetActive = !statusTarget.active
    try {
      const updated = await apiOfficers.update(statusTarget.username, { active: targetActive })
      setNotice(
        t(targetActive ? 'officerMgmt.activatedNotice' : 'officerMgmt.deactivatedNotice', {
          username: updated.username,
        }),
      )
      setStatusTarget(null)
      await load()
    } catch (cause) {
      setModalError(extractServerDetail(cause) ?? t(apiErrorTranslationKey(cause)))
    } finally {
      setModalBusy(false)
    }
  }

  async function handleResetSubmit(event: FormEvent) {
    event.preventDefault()
    if (!resetTarget || modalBusy) return
    const assessment = assessPassword(resetPassword)
    if (!assessment.meetsMin || !assessment.withinMax) {
      setModalError(t('officerMgmt.checks.minLength'))
      return
    }
    if (resetPassword !== resetConfirm) {
      setModalError(t('phase57.passwordMismatch'))
      return
    }
    setModalBusy(true)
    setModalError(null)
    setNotice(null)
    try {
      const result = await apiOfficers.resetPassword(resetTarget.username, resetPassword)
      setNotice(
        t('officerMgmt.passwordResetDone', {
          username: result.username,
          count: result.sessionsRevoked,
        }),
      )
      setResetTarget(null)
      setResetPassword('')
      setResetConfirm('')
      setCopiedReset(false)
      await load()
    } catch (cause) {
      setModalError(extractServerDetail(cause) ?? t(apiErrorTranslationKey(cause)))
    } finally {
      setModalBusy(false)
    }
  }

  function isProtectedAdmin(item: ApiOfficerSummary) {
    return item.role === 'administrator' && item.active && activeAdmins <= 1
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.officers')}
        description={t('officerMgmt.directorySubtitle')}
      >
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button tone="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={16} aria-hidden="true" />
            {t('phase57.refresh')}
          </Button>
          <Link className="btn outline" to="/admin/permissions">
            <Shield size={16} aria-hidden="true" />
            {t('admin.permissions.title')}
          </Link>
          <Link className="btn primary" to="/admin/officers/new">
            <Plus size={16} aria-hidden="true" />
            {t('admin.officers.createTitle')}
          </Link>
        </div>
      </PageHeader>
      <SectionTabs items={ADMIN_TABS} />

      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      <div className="adm-stats-grid">
        <Card className="shell-panel">
          <small>{t('officerMgmt.stats.total')}</small>
          <strong style={{ fontSize: '1.5rem', color: 'var(--ink)' }}>{total}</strong>
        </Card>
        <Card className="shell-panel">
          <small>{t('officerMgmt.stats.activeShown')}</small>
          <strong style={{ fontSize: '1.5rem', color: 'var(--success)' }}>{activeCount}</strong>
        </Card>
        <Card className="shell-panel">
          <small>{t('officerMgmt.stats.activeAdmins')}</small>
          <strong style={{ fontSize: '1.5rem', color: 'var(--primary)' }}>{activeAdmins}</strong>
        </Card>
      </div>

      <Card className="shell-panel stack">
        <div className="adm-filters">
          <SearchInput
            label={t('officerMgmt.searchPlaceholder')}
            value={search}
            onValue={setSearch}
          />
          <Select
            label={t('admin.officers.role')}
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as OfficerRole | '')}
          >
            <option value="">{t('officerMgmt.allRoles')}</option>
            {SUPPORTED_BACKEND_ROLES.map((item) => (
              <option key={item} value={item}>
                {t('auth.roles.' + item)}
              </option>
            ))}
          </Select>
          <Select
            label={t('officerMgmt.colStatus')}
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
            }
          >
            <option value="all">{t('officerMgmt.allStatuses')}</option>
            <option value="active">{t('officerMgmt.statusActive')}</option>
            <option value="inactive">{t('officerMgmt.statusInactive')}</option>
          </Select>
        </div>

        {loading && <LoadingSpinner />}
        {!loading && loadError && <Alert tone="error">{t(loadError)}</Alert>}
        {!loading && !loadError && officers.length === 0 && (
          <EmptyState title={t('officerMgmt.emptyTitle')}>
            <p>{t('officerMgmt.emptyHint')}</p>
          </EmptyState>
        )}

        {!loading && !loadError && officers.length > 0 && (
          <div
            className="table-wrap"
            role="region"
            aria-label={t('shell.officers')}
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('auth.username')}</th>
                  <th scope="col">{t('admin.officers.role')}</th>
                  <th scope="col">{t('officerMgmt.colStatus')}</th>
                  <th scope="col">{t('officerMgmt.colSessions')}</th>
                  <th scope="col">{t('officerMgmt.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {officers.map((item) => {
                  const isSelf = item.username === currentUsername
                  const lastAdmin = isProtectedAdmin(item)
                  return (
                    <tr key={item.username}>
                      <td>
                        <span className="adm-mono" style={{ fontWeight: 600 }}>
                          {item.username}
                        </span>
                        {isSelf && (
                          <span
                            className="adm-badge adm-badge-admin"
                            style={{ marginLeft: '0.5rem' }}
                          >
                            {t('officerMgmt.youTag')}
                          </span>
                        )}
                      </td>
                      <td>
                        <span
                          className={
                            'adm-badge ' +
                            (item.role === 'administrator'
                              ? 'adm-badge-admin'
                              : 'adm-badge-role')
                          }
                        >
                          {t('auth.roles.' + item.role)}
                        </span>
                      </td>
                      <td>
                        <span
                          className={
                            'adm-badge ' +
                            (item.active ? 'adm-badge-active' : 'adm-badge-inactive')
                          }
                        >
                          {t(
                            item.active
                              ? 'officerMgmt.statusActive'
                              : 'officerMgmt.statusInactive',
                          )}
                        </span>
                      </td>
                      <td>{item.activeSessions}</td>
                      <td>
                        <div className="adm-table-actions">
                          <Button
                            tone="outline"
                            disabled={isSelf || lastAdmin}
                            title={
                              isSelf
                                ? t('officerMgmt.cannotSelfRole')
                                : lastAdmin
                                  ? t('officerMgmt.cannotLastAdmin')
                                  : undefined
                            }
                            onClick={() => {
                              setRoleTarget(item)
                              setNextRole(item.role)
                              setModalError(null)
                            }}
                          >
                            {t('officerMgmt.changeRole')}
                          </Button>
                          <Button
                            tone="outline"
                            onClick={() => {
                              setResetTarget(item)
                              setResetPassword('')
                              setResetConfirm('')
                              setCopiedReset(false)
                              setModalError(null)
                            }}
                          >
                            <KeyRound size={14} aria-hidden="true" />
                            {t('officerMgmt.resetPassword')}
                          </Button>
                          <Button
                            tone={item.active ? 'outline' : 'primary'}
                            disabled={isSelf || lastAdmin}
                            title={
                              isSelf
                                ? t('officerMgmt.cannotSelfDeactivate')
                                : lastAdmin
                                  ? t('officerMgmt.cannotLastAdmin')
                                  : undefined
                            }
                            onClick={() => {
                              setStatusTarget(item)
                              setModalError(null)
                            }}
                          >
                            {item.active ? (
                              <>
                                <UserX size={14} aria-hidden="true" />
                                {t('officerMgmt.deactivate')}
                              </>
                            ) : (
                              <>
                                <UserCheck size={14} aria-hidden="true" />
                                {t('officerMgmt.activate')}
                              </>
                            )}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Role change modal */}
      <Modal
        open={Boolean(roleTarget)}
        title={t('officerMgmt.changeRoleTitle')}
        onClose={() => {
          if (!modalBusy) setRoleTarget(null)
        }}
      >
        {roleTarget && (
          <form className="stack" onSubmit={(e) => void handleRoleSubmit(e)}>
            <p>
              {t('officerMgmt.changeRoleBody', { username: roleTarget.username })}
            </p>
            <Select
              label={t('admin.officers.role')}
              value={nextRole}
              disabled={modalBusy}
              onChange={(e) => setNextRole(e.target.value as OfficerRole)}
            >
              {SUPPORTED_BACKEND_ROLES.map((item) => (
                <option key={item} value={item}>
                  {t('auth.roles.' + item)}
                </option>
              ))}
            </Select>
            <Alert tone="info">{t('officerMgmt.roleDescriptions.' + nextRole)}</Alert>
            {modalError && <Alert tone="error">{modalError}</Alert>}
            <div className="row justify-end">
              <Button
                tone="outline"
                disabled={modalBusy}
                onClick={() => setRoleTarget(null)}
              >
                {t('cancel')}
              </Button>
              <Button type="submit" tone="primary" loading={modalBusy}>
                {t('save')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Activate / Deactivate modal */}
      <Modal
        open={Boolean(statusTarget)}
        title={t(
          statusTarget?.active
            ? 'officerMgmt.deactivateTitle'
            : 'officerMgmt.activateTitle',
        )}
        onClose={() => {
          if (!modalBusy) setStatusTarget(null)
        }}
      >
        {statusTarget && (
          <div className="stack">
            <p>
              {t(
                statusTarget.active
                  ? 'officerMgmt.deactivateBody'
                  : 'officerMgmt.activateBody',
                { username: statusTarget.username },
              )}
            </p>
            {modalError && <Alert tone="error">{modalError}</Alert>}
            <div className="row justify-end">
              <Button
                tone="outline"
                disabled={modalBusy}
                onClick={() => setStatusTarget(null)}
              >
                {t('cancel')}
              </Button>
              <Button
                tone={statusTarget.active ? 'danger' : 'primary'}
                loading={modalBusy}
                onClick={() => void handleStatusSubmit()}
              >
                {t(
                  statusTarget.active
                    ? 'officerMgmt.deactivate'
                    : 'officerMgmt.activate',
                )}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Password reset modal */}
      <Modal
        open={Boolean(resetTarget)}
        title={t('officerMgmt.resetPasswordTitle')}
        onClose={() => {
          if (!modalBusy) {
            setResetTarget(null)
            setResetPassword('')
            setResetConfirm('')
          }
        }}
      >
        {resetTarget && (
          <form className="stack" onSubmit={(e) => void handleResetSubmit(e)} noValidate>
            <p>
              {t('officerMgmt.resetPasswordBody', { username: resetTarget.username })}
            </p>
            <div className="adm-pw-tools">
              <Button
                tone="outline"
                disabled={modalBusy}
                onClick={() => {
                  const generated = generatePassphrase()
                  setResetPassword(generated)
                  setResetConfirm(generated)
                  setCopiedReset(false)
                  setModalError(null)
                }}
              >
                <Sparkles size={15} aria-hidden="true" />
                {t('officerMgmt.generatePassphrase')}
              </Button>
              {resetPassword && (
                <Button
                  tone="outline"
                  onClick={() => {
                    void navigator.clipboard?.writeText(resetPassword)
                    setCopiedReset(true)
                    setTimeout(() => setCopiedReset(false), 2000)
                  }}
                >
                  {copiedReset ? (
                    <Check size={15} aria-hidden="true" />
                  ) : (
                    <Copy size={15} aria-hidden="true" />
                  )}
                  {t(copiedReset ? 'officerMgmt.copied' : 'officerMgmt.copy')}
                </Button>
              )}
            </div>
            <PasswordInput
              label={t('officerMgmt.newPassword')}
              value={resetPassword}
              autoComplete="new-password"
              maxLength={256}
              disabled={modalBusy}
              onChange={(e) => {
                setResetPassword(e.target.value)
                setCopiedReset(false)
              }}
            />
            <PasswordStrengthMeter password={resetPassword} />
            <PasswordInput
              label={t('phase57.confirmPassword')}
              value={resetConfirm}
              autoComplete="new-password"
              maxLength={256}
              disabled={modalBusy}
              onChange={(e) => setResetConfirm(e.target.value)}
            />
            <PasswordChecklist password={resetPassword} confirmation={resetConfirm} />
            {modalError && <Alert tone="error">{modalError}</Alert>}
            <div className="row justify-end">
              <Button
                tone="outline"
                disabled={modalBusy}
                onClick={() => {
                  setResetTarget(null)
                  setResetPassword('')
                  setResetConfirm('')
                }}
              >
                {t('cancel')}
              </Button>
              <Button type="submit" tone="primary" loading={modalBusy}>
                {t('officerMgmt.resetPassword')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}

export function ConnectedOfficerCreate() {
  const { t } = useTranslation()
  const roleGroupName = useId()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [role, setRole] = useState<OfficerRole>('investigator')
  const [confirmed, setConfirmed] = useState(false)
  const [touched, setTouched] = useState<{
    username?: boolean
    password?: boolean
    confirmation?: boolean
  }>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState('')
  const [copied, setCopied] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  const trimmedUsername = username.trim()
  const usernameValid = officerUsernamePattern.test(trimmedUsername)
  const assessment = assessPassword(password)
  const passwordsMatch = password.length > 0 && password === confirmation

  const usernameError =
    touched.username && !usernameValid ? t('phase57.usernameRule') : undefined
  const passwordError =
    touched.password && (!assessment.meetsMin || !assessment.withinMax)
      ? t('phase57.passwordRule')
      : undefined
  const confirmError =
    touched.confirmation && confirmation.length > 0 && !passwordsMatch
      ? t('phase57.passwordMismatch')
      : touched.confirmation && !confirmation
        ? t('officerMgmt.confirmRequired')
        : undefined

  function handleGenerate() {
    const generated = generatePassphrase()
    setPassword(generated)
    setConfirmation(generated)
    setTouched((prev) => ({ ...prev, password: true, confirmation: true }))
    setCopied(false)
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current) return
    setCreated('')
    setError('')
    setTouched({ username: true, password: true, confirmation: true })

    if (!usernameValid || !assessment.meetsMin || !assessment.withinMax || !confirmed) {
      setError('apiData.errors.validation')
      return
    }
    if (!passwordsMatch) {
      setError('phase57.passwordMismatch')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const result = await apiOfficers.create(
        { username: trimmedUsername, password, role },
        controller.signal,
      )
      if (!controller.signal.aborted) {
        setCreated(result.username)
        setUsername('')
        setTouched({})
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          cause instanceof ApiError && cause.status === 409
            ? 'phase57.duplicateOfficer'
            : apiErrorTranslationKey(cause),
        )
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) {
        setBusy(false)
        setPassword('')
        setConfirmation('')
        setConfirmed(false)
        setCopied(false)
      }
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title={t('admin.officers.createTitle')}
        description={t('officerMgmt.createSubtitle')}
      >
        <Link className="btn outline" to="/admin/officers">
          {t('officerMgmt.backToDirectory')}
        </Link>
      </PageHeader>

      <Card className="adm-form-card">
        <form className="stack" onSubmit={submit} aria-busy={busy} noValidate>
          {error && <Alert tone="error">{t(error)}</Alert>}
          {created && (
            <Alert tone="success">
              {t('phase57.createdOfficer', { username: created })}
            </Alert>
          )}

          <div className="adm-form-section">
            <h2>{t('officerMgmt.sections.account')}</h2>
            <p className="adm-form-section-desc">
              {t('officerMgmt.sections.accountDesc')}
            </p>
            <Input
              label={t('auth.username') + ' *'}
              placeholder="e.g. insp.chennai"
              value={username}
              hint={t('phase57.usernameRule')}
              error={usernameError}
              autoComplete="off"
              autoCapitalize="none"
              required
              disabled={busy}
              maxLength={64}
              onBlur={() => setTouched((p) => ({ ...p, username: true }))}
              onChange={(event) => {
                setUsername(event.target.value)
                setCreated('')
                if (error) setError('')
              }}
            />
          </div>

          <div className="adm-form-section">
            <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend>{t('admin.officers.role')} *</legend>
              <p className="adm-form-section-desc" style={{ marginBottom: '0.75rem' }}>
                {t('officerMgmt.sections.roleDesc')}
              </p>
              <div className="adm-role-grid">
                {SUPPORTED_BACKEND_ROLES.map((item) => (
                  <label key={item} className="adm-role-card">
                    <input
                      type="radio"
                      name={roleGroupName}
                      value={item}
                      checked={role === item}
                      onChange={() => setRole(item)}
                    />
                    <div>
                      <strong>{t('auth.roles.' + item)}</strong>
                      <small>{t('officerMgmt.roleDescriptions.' + item)}</small>
                    </div>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="adm-form-section">
            <h2>{t('officerMgmt.sections.credentials')}</h2>
            <p className="adm-form-section-desc">
              {t('officerMgmt.sections.credentialsDesc')}
            </p>
            <div className="adm-pw-tools">
              <Button tone="outline" disabled={busy} onClick={handleGenerate}>
                <Sparkles size={15} aria-hidden="true" />
                {t('officerMgmt.generatePassphrase')}
              </Button>
              {password && (
                <Button
                  tone="outline"
                  disabled={busy}
                  onClick={() => {
                    void navigator.clipboard?.writeText(password)
                    setCopied(true)
                    setTimeout(() => setCopied(false), 2000)
                  }}
                >
                  {copied ? (
                    <Check size={15} aria-hidden="true" />
                  ) : (
                    <Copy size={15} aria-hidden="true" />
                  )}
                  {t(copied ? 'officerMgmt.copied' : 'officerMgmt.copy')}
                </Button>
              )}
            </div>

            <div className="adm-form-grid">
              <PasswordInput
                label={t('auth.password') + ' *'}
                placeholder={t('officerMgmt.passwordPlaceholder')}
                value={password}
                error={passwordError}
                hint={t('phase57.passwordRule')}
                autoComplete="new-password"
                required
                disabled={busy}
                maxLength={256}
                onBlur={() => setTouched((p) => ({ ...p, password: true }))}
                onChange={(event) => {
                  setPassword(event.target.value)
                  setCopied(false)
                  if (error) setError('')
                }}
              />
              <PasswordInput
                label={t('phase57.confirmPassword') + ' *'}
                placeholder={t('officerMgmt.confirmPlaceholder')}
                value={confirmation}
                error={confirmError}
                autoComplete="new-password"
                required
                disabled={busy}
                maxLength={256}
                onBlur={() => setTouched((p) => ({ ...p, confirmation: true }))}
                onChange={(event) => {
                  setConfirmation(event.target.value)
                  if (error) setError('')
                }}
              />
            </div>

            <PasswordStrengthMeter password={password} />
            <PasswordChecklist password={password} confirmation={confirmation} />
          </div>

          <Checkbox
            label={t('phase57.confirmOfficer')}
            checked={confirmed}
            disabled={busy}
            required
            onChange={(event) => {
              setConfirmed(event.target.checked)
              if (error) setError('')
            }}
          />

          <div className="adm-form-actions">
            <Link className="btn outline" to="/admin/officers">
              {t('cancel')}
            </Link>
            <Button type="submit" tone="primary" loading={busy}>
              {busy ? t('phase57.submitting') : t('admin.officers.createTitle')}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  )
}

const permissions = [
  ['complaintWrite', 'investigator'],
  ['bulkImport', 'investigator'],
  ['extract', 'investigator'],
  ['correlationRead', 'all'],
  ['investigationWrite', 'investigator'],
  ['cancel', 'investigator'],
  ['specialists', 'all'],
  ['risk', 'all'],
  ['evidence', 'all'],
  ['verify', 'all'],
  ['review', 'reviewer'],
  ['report', 'all'],
  ['officer', 'administrator'],
  ['audit', 'administrator'],
  ['dashboard', 'all'],
] as const

export function ConnectedPermissions() {
  const { t } = useTranslation()
  return (
    <div className="stack">
      <PageHeader
        title={t('admin.permissions.title')}
        description={t('phase57.permissionScope')}
      >
        <Link className="btn outline" to="/admin/officers">
          {t('officerMgmt.backToDirectory')}
        </Link>
      </PageHeader>
      <Card className="shell-panel">
        <div
          className="table-wrap"
          role="region"
          aria-label={t('admin.permissions.title')}
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">{t('phase57.operation')}</th>
                {SUPPORTED_BACKEND_ROLES.map((role) => (
                  <th key={role} scope="col">
                    {t('auth.roles.' + role)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {permissions.map(([operation, allowed]) => (
                <tr key={operation}>
                  <th scope="row">{t('phase57.permissions.' + operation)}</th>
                  {SUPPORTED_BACKEND_ROLES.map((role) => {
                    const ok =
                      allowed === 'all' ||
                      role === 'administrator' ||
                      role === allowed
                    return (
                      <td key={role}>
                        <span
                          className={
                            'adm-badge ' +
                            (ok ? 'adm-badge-active' : 'adm-badge-inactive')
                          }
                        >
                          {t(ok ? 'phase57.allowed' : 'phase57.denied')}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
