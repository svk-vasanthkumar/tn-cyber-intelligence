import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { API_CAPABILITIES, apiHealth, runtimeConfig } from '../../services'
import { ApiError } from '../../services/http/errors'
import type { BackendHealthResult } from '../../services/http/mappers/health'
import { formatIstDateTime } from '../dashboard/utils/format'
import { Alert, Card } from '../../components/ui/Display'
import { Button } from '../../components/ui/Controls'
import { PageHeader } from '../../components/ui/Navigation'
import '../../styles/connection.css'

type ProbeState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'reachable'; result: BackendHealthResult }
  | { kind: 'error'; errorKind: ApiError['kind']; status: number; messageKey: string }

function toneForStatus(status: string): string {
  switch (status) {
    case 'integrated':
    case 'healthy':
    case 'connected':
    case 'reachable':
      return 'var(--success)'
    case 'pending':
    case 'loading':
      return 'var(--info)'
    case 'mock-only':
    case 'unsupported-by-backend':
      return 'var(--warning)'
    default:
      return 'var(--error)'
  }
}

function errorMessageKey(error: unknown): {
  errorKind: ApiError['kind']
  status: number
  messageKey: string
} {
  if (error instanceof ApiError) {
    if (error.kind === 'invalid_response' || error.kind === 'unsupported_content_type') {
      return {
        errorKind: error.kind,
        status: error.status,
        messageKey: 'connection.errors.invalidResponse',
      }
    }
    if (error.kind === 'timeout') {
      return {
        errorKind: 'timeout',
        status: 504,
        messageKey: 'connection.errors.timeout',
      }
    }
    if (error.kind === 'cancelled') {
      return {
        errorKind: 'cancelled',
        status: 499,
        messageKey: 'connection.errors.cancelled',
      }
    }
    if (error.kind === 'network_error') {
      return {
        errorKind: 'network_error',
        status: 0,
        messageKey: 'connection.errors.unreachable',
      }
    }
    return {
      errorKind: error.kind,
      status: error.status,
      messageKey: 'connection.errors.httpError',
    }
  }
  return {
    errorKind: 'network_error',
    status: 0,
    messageKey: 'connection.errors.unreachable',
  }
}

export function ConnectionStatusPage() {
  const { t, i18n } = useTranslation()
  const isApiMode = runtimeConfig.dataMode === 'api'
  const [probe, setProbe] = useState<ProbeState>(
    isApiMode ? { kind: 'loading' } : { kind: 'idle' },
  )
  const [lastSuccess, setLastSuccess] = useState<BackendHealthResult | null>(null)
  const [attempt, setAttempt] = useState(0)
  const abortRef = useRef<AbortController | null>(null)

  const runCheck = useCallback(() => {
    if (!isApiMode) return
    setProbe({ kind: 'loading' })
    setAttempt((n) => n + 1)
  }, [isApiMode])

  useEffect(() => {
    if (!isApiMode) return
    const controller = new AbortController()
    abortRef.current = controller
    apiHealth.check(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return
        setLastSuccess(result)
        setProbe({ kind: 'reachable', result })
      },
      (cause) => {
        if (controller.signal.aborted) return
        setProbe({ kind: 'error', ...errorMessageKey(cause) })
      },
    )
    return () => {
      controller.abort()
    }
  }, [isApiMode, attempt])

  const badgeStatus = !isApiMode
    ? 'mock-only'
    : probe.kind === 'reachable'
      ? 'reachable'
      : probe.kind === 'loading'
        ? 'loading'
        : 'unreachable'

  return (
    <div className="stack">
      <PageHeader
        title={t('connection.title')}
        description={t('connection.description')}
      >
        {isApiMode && (
          <div className="conn-actions">
            <Link className="btn outline" to="/login">
              {t('auth.signIn')}
            </Link>
            <Button
              tone="primary"
              disabled={probe.kind === 'loading'}
              onClick={() => void runCheck()}
            >
              <RefreshCw size={16} aria-hidden="true" />
              {probe.kind === 'loading'
                ? t('connection.checking')
                : t('connection.retry')}
            </Button>
          </div>
        )}
      </PageHeader>

      <Alert tone={isApiMode ? 'info' : 'warning'}>
        {t(
          isApiMode
            ? 'connection.apiModeNotice'
            : 'connection.mockModeNotice',
        )}
      </Alert>

      <Card className="shell-panel stack">
        <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2>{t('connection.statusHeading')}</h2>
          <span
            className="conn-badge"
            role="status"
            style={{ ['--tone' as string]: toneForStatus(badgeStatus) }}
          >
            {t('connection.badges.' + badgeStatus)}
          </span>
        </div>

        <dl className="conn-kv">
          <div>
            <dt>{t('connection.dataMode')}</dt>
            <dd className="conn-mono">{runtimeConfig.dataMode}</dd>
          </div>
          <div>
            <dt>{t('connection.apiBaseUrl')}</dt>
            <dd className="conn-mono">{runtimeConfig.apiBaseUrl}</dd>
          </div>
          <div>
            <dt>{t('connection.healthEndpoint')}</dt>
            <dd className="conn-mono">GET {runtimeConfig.apiBaseUrl}/health</dd>
          </div>
          <div>
            <dt>{t('connection.timeout')}</dt>
            <dd>{runtimeConfig.healthTimeoutMs} ms</dd>
          </div>
        </dl>

        {isApiMode && probe.kind === 'error' && (
          <Alert tone="error">
            {t(probe.messageKey)}
            {probe.status > 0 ? ` (HTTP ${probe.status})` : ''}
          </Alert>
        )}

        {isApiMode && probe.kind === 'reachable' && (
          <dl className="conn-kv">
            <div>
              <dt>{t('connection.reportedStatus')}</dt>
              <dd>
                <span
                  className="conn-badge"
                  style={{ ['--tone' as string]: toneForStatus(probe.result.status) }}
                >
                  {probe.result.status}
                </span>
              </dd>
            </div>
            <div>
              <dt>{t('connection.reportedProject')}</dt>
              <dd>{probe.result.project}</dd>
            </div>
            <div>
              <dt>{t('connection.reportedVersion')}</dt>
              <dd className="conn-mono">{probe.result.version}</dd>
            </div>
            <div>
              <dt>{t('connection.reportedDatabase')}</dt>
              <dd>{probe.result.database}</dd>
            </div>
            <div>
              <dt>{t('connection.roundTrip')}</dt>
              <dd>{probe.result.roundTripMs} ms</dd>
            </div>
            <div>
              <dt>{t('connection.lastSuccessfulCheck')}</dt>
              <dd>{formatIstDateTime(probe.result.checkedAt, i18n.language)}</dd>
            </div>
          </dl>
        )}

        {isApiMode && probe.kind !== 'reachable' && lastSuccess && (
          <p>
            <small>
              {t('connection.lastSuccessfulCheck')}:{' '}
              {formatIstDateTime(lastSuccess.checkedAt, i18n.language)} (
              {lastSuccess.roundTripMs} ms)
            </small>
          </p>
        )}

        {isApiMode && (
          <p>
            <small>{t('connection.notReportedNote')}</small>
          </p>
        )}
      </Card>

      <Card className="shell-panel stack">
        <h2>{t('connection.capabilitiesTitle')}</h2>
        <p>{t('connection.capabilitiesDescription')}</p>
        <div
          className="table-wrap"
          role="region"
          aria-label={t('connection.capabilitiesTitle')}
          tabIndex={0}
        >
          <table>
            <caption className="sr-only">
              {t('connection.capabilitiesTitle')}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t('connection.colCapability')}</th>
                <th scope="col">{t('connection.colStatus')}</th>
                <th scope="col">{t('connection.colBackendPath')}</th>
                <th scope="col">{t('connection.colPhase')}</th>
              </tr>
            </thead>
            <tbody>
              {API_CAPABILITIES.map((cap) => (
                <tr key={cap.id}>
                  <td>{t('connection.capabilities.' + cap.id)}</td>
                  <td>
                    <span
                      className="conn-badge"
                      style={{ ['--tone' as string]: toneForStatus(cap.status) }}
                    >
                      {t('connection.capStatus.' + cap.status)}
                    </span>
                  </td>
                  <td className="conn-mono">{cap.backendPath ?? '—'}</td>
                  <td>{cap.plannedPhase}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
