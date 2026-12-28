import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { GovernmentIdentity } from '../../components/layout/GovernmentIdentity'
import { UtilityBar } from '../../components/layout/AppHeader'
import {
  Button,
  Checkbox,
  Input,
  PasswordInput,
} from '../../components/ui/Controls'
import { Alert, Card } from '../../components/ui/Display'
import { useAuth } from '../../store/auth'
import { dataSource, services } from '../../services'
import { ServiceError } from '../../services/contracts/service'
import '../../styles/auth.css'

const usernameKey = 'tnci.remembered-username'
function remembered() {
  if (dataSource === 'api') return ''
  try {
    return localStorage.getItem(usernameKey)?.slice(0, 100) ?? ''
  } catch {
    return ''
  }
}
function rememberUsername(value: string) {
  if (dataSource === 'api') return
  try {
    if (value) localStorage.setItem(usernameKey, value)
    else localStorage.removeItem(usernameKey)
  } catch {
    /* Preference storage may be blocked. */
  }
}
function AuthFrame({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="app-shell auth-page">
      <GovernmentIdentity compact utility={<UtilityBar />} />
      {children}
      <footer className="shell-footer">
        <div className="frame">
          <small>
            {t('brand')} ·{' '}
            {dataSource === 'api'
              ? t('apiAuth.modeBadge')
              : t('shell.prototype')}{' '}
            · {t('shell.version', { version: '0.0.0' })}
          </small>
          <a href="#login-help">{t('shell.help')}</a>
        </div>
      </footer>
    </div>
  )
}

export function LoginPage() {
  const { t } = useTranslation()
  const isApiMode = dataSource === 'api'
  const login = useAuth((state) => state.login)
  const signingIn = useAuth((state) => state.signingIn)
  const reason = useAuth((state) => state.reason)
  const { state: navigationState } = useLocation()
  const invalidSession =
    reason === 'invalid-session' || navigationState?.invalid === true
  const [username, setUsername] = useState(remembered)
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(() => !!remembered())
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const title = t('auth.signInTitle')
  useEffect(() => {
    document.title = title + ' | TN Cyber Intelligence'
  }, [title])
  async function submit(event: FormEvent, recovery = false) {
    event.preventDefault()
    if (signingIn) return
    setSubmitted(true)
    setError('')
    if (!username.trim() || !password) return
    try {
      const officer = await login(username, password, recovery)
      if (!isApiMode) rememberUsername(remember ? officer.username : '')
    } catch (cause) {
      if (cause instanceof ServiceError) {
        if (isApiMode && cause.code === 'unauthorised') {
          setError('apiAuth.invalidCredentials')
        } else if (isApiMode && cause.code === 'unavailable') {
          setError('apiAuth.backendUnavailable')
        } else if (isApiMode && cause.code === 'rate_limited') {
          setError('apiAuth.rateLimited')
        } else if (isApiMode && cause.code === 'timeout') {
          setError('apiAuth.timeout')
        } else {
          setError(cause.translationKey)
        }
      } else {
        setError('mock.errors.internal')
      }
    }
  }
  return (
    <AuthFrame>
      <main id="main" tabIndex={-1} className="frame auth-main">
        <Card className="shell-panel">
          <div>
            <h1>{title}</h1>
            <p>{t(isApiMode ? 'apiAuth.loginSubtitle' : 'auth.restricted')}</p>
          </div>
          {isApiMode && <Alert tone="info">{t('apiAuth.modeNotice')}</Alert>}
          {(error || invalidSession) && (
            <Alert tone="error">{t(error || 'auth.invalidSession')}</Alert>
          )}
          <form
            noValidate
            onSubmit={(event) => void submit(event)}
            className="stack"
          >
            <Input
              label={t('auth.username')}
              name="username"
              required
              autoComplete="username"
              maxLength={64}
              autoCapitalize="none"
              value={username}
              error={
                submitted && !username.trim()
                  ? t('auth.usernameRequired')
                  : undefined
              }
              onChange={(event) => setUsername(event.target.value)}
            />
            <PasswordInput
              label={t('auth.password')}
              name="password"
              required
              autoComplete="current-password"
              maxLength={256}
              value={password}
              error={
                submitted && !password ? t('auth.passwordRequired') : undefined
              }
              onChange={(event) => setPassword(event.target.value)}
            />
            {!isApiMode && (
              <Checkbox
                label={t('auth.rememberUsername')}
                checked={remember}
                onChange={(event) => {
                  setRemember(event.target.checked)
                  if (!event.target.checked) rememberUsername('')
                }}
              />
            )}
            <Button type="submit" loading={signingIn}>
              {t('auth.signIn')}
            </Button>
            {!isApiMode &&
              [
                'mock.errors.unavailable',
                'mock.errors.internal',
                'mock.errors.forbidden',
              ].includes(error) && (
                <Button
                  tone="outline"
                  disabled={signingIn}
                  onClick={(event) => void submit(event, true)}
                >
                  {t('auth.recovery')}
                </Button>
              )}
          </form>
          {isApiMode && (
            <div className="row">
              <Link className="btn outline" to="/connection">
                {t('connection.title')}
              </Link>
            </div>
          )}
        </Card>
        <div className="stack">
          {!isApiMode ? (
            <Card className="shell-panel">
              <h2>{t('auth.demoAccounts')}</h2>
              <p>{t('auth.chooseAccount')}</p>
              <ul className="auth-account-list">
                {services.authentication.demoAccounts().map((account) => (
                  <li key={account.username}>
                    <Button
                      tone="outline"
                      disabled={signingIn}
                      onClick={() => {
                        setUsername(account.username)
                        setPassword(account.password)
                        setError('')
                        setSubmitted(false)
                      }}
                    >
                      <span>{t('auth.roles.' + account.role)}</span>
                      <bdi>{account.username}</bdi>
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <Card className="shell-panel stack">
              <h2>{t('apiAuth.securityHeading')}</h2>
              <p>{t('apiAuth.memoryOnlyNote')}</p>
              <Link className="btn outline" to="/connection">
                {t('connection.title')}
              </Link>
            </Card>
          )}
          <Card className="shell-panel">
            <section id="login-help" tabIndex={-1}>
              <h2>{t('auth.helpTitle')}</h2>
              <p>
                {t(isApiMode ? 'apiAuth.loginHelpBody' : 'auth.helpBody')}
              </p>
            </section>
          </Card>
        </div>
      </main>
    </AuthFrame>
  )
}

export function SessionExpiredPage() {
  const { t } = useTranslation()
  const location = useLocation()
  const title = t('auth.expired')
  useEffect(() => {
    document.title = title + ' | TN Cyber Intelligence'
  }, [title])
  return (
    <AuthFrame>
      <main id="main" tabIndex={-1} className="frame auth-main auth-single">
        <Card className="shell-panel">
          <h1>{title}</h1>
          <p id="login-help">{t('auth.expiredBody')}</p>
          <div>
            <Link
              className="btn primary"
              to="/login"
              replace
              state={{ from: location.state?.from }}
            >
              {t('auth.signInAgain')}
            </Link>
          </div>
        </Card>
      </main>
    </AuthFrame>
  )
}
