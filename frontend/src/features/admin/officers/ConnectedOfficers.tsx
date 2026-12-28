import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../../../components/ui/Navigation'
import { apiOfficers } from '../../../services'
import { SUPPORTED_BACKEND_ROLES } from '../../../services/http/dto/auth'
import { officerUsernamePattern } from '../../../services/http/dto/administration'
import { ApiError } from '../../../services/http/errors'
import type { OfficerRole } from '../../../types/domain/models'
import { apiErrorTranslationKey } from '../../complaints/connected/apiErrorText'

export function ConnectedOfficerLanding() {
  const { t } = useTranslation()
  return <div className="stack">
    <PageHeader title={t('shell.officers')} />
    <p>{t('phase57.officerLimits')}</p>
    <div className="row">
      <Link className="btn primary" to="/admin/officers/new">{t('admin.officers.createTitle')}</Link>
      <Link className="btn outline" to="/admin/permissions">{t('admin.permissions.title')}</Link>
    </div>
  </div>
}

export function ConnectedOfficerCreate() {
  const { t } = useTranslation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [role, setRole] = useState<OfficerRole>('investigator')
  const [visible, setVisible] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current) return
    setCreated('')
    setError('')
    if (!officerUsernamePattern.test(username) || [...password.trim()].length < 14 ||
        [...password].length > 256 || !confirmed) {
      setError('apiData.errors.validation')
      return
    }
    if (password !== confirmation) {
      setError('phase57.passwordMismatch')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const result = await apiOfficers.create({ username, password, role }, controller.signal)
      if (!controller.signal.aborted) {
        setCreated(result.username)
        setUsername('')
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof ApiError && cause.status === 409
          ? 'phase57.duplicateOfficer' : apiErrorTranslationKey(cause))
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) {
        setBusy(false)
        setPassword('')
        setConfirmation('')
        setConfirmed(false)
        setVisible(false)
      }
    }
  }

  return <div className="stack">
    <PageHeader title={t('admin.officers.createTitle')}>
      <Link className="btn outline" to="/admin/officers">{t('shell.officers')}</Link>
    </PageHeader>
    <form className="card stack" onSubmit={submit} aria-busy={busy}>
      <fieldset className="stack" disabled={busy}>
        <legend>{t('admin.officers.createTitle')}</legend>
        <label>{t('auth.username')}
          <input value={username} onChange={(event) => setUsername(event.target.value)}
            autoComplete="off" required pattern="[A-Za-z0-9_.\x2D]{3,64}" aria-describedby="officer-username-rule" />
        </label>
        <small id="officer-username-rule">{t('phase57.usernameRule')}</small>
        <label>{t('auth.password')}
          <input type={visible ? 'text' : 'password'} value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password" required aria-describedby="officer-password-rule" />
        </label>
        <small id="officer-password-rule">{t('phase57.passwordRule')}</small>
        <label>{t('phase57.confirmPassword')}
          <input type={visible ? 'text' : 'password'} value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" required />
        </label>
        <label><input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
          {t('phase57.showPasswords')}</label>
        <label>{t('admin.officers.role')}
          <select value={role} onChange={(event) => setRole(event.target.value as OfficerRole)}>
            {SUPPORTED_BACKEND_ROLES.map((item) => <option key={item} value={item}>{t('auth.roles.' + item)}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={confirmed} required onChange={(event) => setConfirmed(event.target.checked)} />
          {t('phase57.confirmOfficer')}</label>
        <button className="btn primary" type="submit">{t('admin.officers.createTitle')}</button>
      </fieldset>
      {error && <p role="alert">{t(error)}</p>}
      <p role="status">{busy ? t('phase57.submitting') : created ? t('phase57.createdOfficer', { username: created }) : ''}</p>
    </form>
  </div>
}

const permissions = [
  ['complaintWrite', 'investigator'], ['bulkImport', 'investigator'],
  ['extract', 'investigator'], ['correlationRead', 'all'], ['investigationWrite', 'investigator'],
  ['cancel', 'investigator'], ['specialists', 'all'], ['risk', 'all'], ['evidence', 'all'],
  ['verify', 'all'], ['review', 'reviewer'], ['report', 'all'],
  ['officer', 'administrator'], ['audit', 'administrator'], ['dashboard', 'all'],
] as const

export function ConnectedPermissions() {
  const { t } = useTranslation()
  return <div className="stack">
    <PageHeader title={t('admin.permissions.title')} />
    <p>{t('phase57.permissionScope')}</p>
    <div className="table-wrap" role="region" aria-label={t('admin.permissions.title')} tabIndex={0}>
      <table>
        <thead><tr>
          <th scope="col">{t('phase57.operation')}</th>
          {SUPPORTED_BACKEND_ROLES.map((role) => <th key={role} scope="col">{t('auth.roles.' + role)}</th>)}
        </tr></thead>
        <tbody>{permissions.map(([operation, allowed]) => <tr key={operation}>
          <th scope="row">{t('phase57.permissions.' + operation)}</th>
          {SUPPORTED_BACKEND_ROLES.map((role) => <td key={role}>{
            t(allowed === 'all' || role === 'administrator' || role === allowed ? 'phase57.allowed' : 'phase57.denied')
          }</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </div>
}
