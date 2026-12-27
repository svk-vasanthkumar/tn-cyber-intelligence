import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMockQuery } from '../hooks/useMockQuery'
import { services, dataSource } from '../services'
import { ServiceError } from '../services/contracts/service'
import { scenarios, type MockConfig } from '../types/domain/models'
import { Alert, Card } from '../components/ui/Display'
import { Button, Input, Select } from '../components/ui/Controls'
import { ConfirmDialog } from '../components/ui/Overlays'

export function PrototypeData() {
  const { t, i18n } = useTranslation()
  const { data, error } = useMockQuery(services.prototype.info)
  const [draft, setDraft] = useState<MockConfig | null>(null)
  const [confirm, setConfirm] = useState<'empty' | 'seed' | null>(null)
  const [notice, setNotice] = useState<{ key: string; error: boolean } | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const config = draft ?? data?.config ?? { latencyMs: 0, scenario: 'normal' }
  const preset = [0, 300, 1500].includes(config.latencyMs)
    ? String(config.latencyMs)
    : 'custom'
  const [custom, setCustom] = useState(false)

  async function perform(action: () => Promise<void>, success: string) {
    setBusy(true)
    try {
      await action()
      setDraft(null)
      setCustom(false)
      setNotice({ key: success, error: false })
    } catch (error) {
      setNotice({
        key:
          error instanceof ServiceError
            ? error.translationKey
            : 'mock.errors.internal',
        error: true,
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <section aria-labelledby="prototype-data" className="stack">
      <Card className="shell-panel">
        <h2 id="prototype-data">{t('mock.title')}</h2>
        <p>{t('mock.description')}</p>
        <dl className="shell-system">
          <div>
            <dt>{t('shell.dataSource')}</dt>
            <dd>{t('mock.' + dataSource)}</dd>
          </div>
          <div>
            <dt>{t('mock.version')}</dt>
            <dd>{data?.version ?? '—'}</dd>
          </div>
          <div>
            <dt>{t('mock.storage')}</dt>
            <dd>
              {data
                ? t('mock.kib', {
                    value: (data.bytes / 1024).toLocaleString(
                      i18n.language === 'ta' ? 'ta-IN' : 'en-IN',
                      { maximumFractionDigits: 1 },
                    ),
                  })
                : '—'}
            </dd>
          </div>
        </dl>
        <h3>{t('mock.counts')}</h3>
        {data && (
          <dl className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {Object.entries(data.counts).map(([key, count]) => (
              <div key={key}>
                <dt>
                  <small>{t('mock.entities.' + key)}</small>
                </dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
        )}
        {(data?.recovery || data?.writable === false || error) && (
          <Alert tone="warning">
            {t(
              data?.recovery
                ? 'mock.errors.recovery'
                : 'mock.errors.unavailable',
            )}
          </Alert>
        )}
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault()
            void perform(
              () => services.prototype.configure(config),
              'mock.saved',
            )
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label={t('mock.latency')}
              value={custom ? 'custom' : preset}
              onChange={(event) => {
                const mode = event.target.value
                setCustom(mode === 'custom')
                setDraft({
                  ...config,
                  latencyMs: mode === 'custom' ? 1000 : Number(mode),
                })
              }}
            >
              <option value="0">{t('mock.instant')}</option>
              <option value="300">{t('mock.normalDelay')}</option>
              <option value="1500">{t('mock.slow')}</option>
              <option value="custom">{t('mock.custom')}</option>
            </Select>
            <Select
              label={t('mock.scenario')}
              value={config.scenario}
              onChange={(event) =>
                setDraft({
                  ...config,
                  scenario: event.target.value as MockConfig['scenario'],
                })
              }
            >
              {scenarios.map((value) => (
                <option key={value} value={value}>
                  {t('mock.scenarios.' + value)}
                </option>
              ))}
            </Select>
            {(custom || preset === 'custom') && (
              <Input
                label={t('mock.milliseconds')}
                type="number"
                min={0}
                max={5000}
                step={1}
                required
                value={Number.isNaN(config.latencyMs) ? '' : config.latencyMs}
                onChange={(event) =>
                  setDraft({ ...config, latencyMs: event.target.valueAsNumber })
                }
              />
            )}
          </div>
          <div className="row">
            <Button type="submit" disabled={!draft || busy}>
              {t('save')}
            </Button>
          </div>
        </form>
        <div className="row">
          <Button
            tone="danger"
            disabled={busy}
            onClick={() => setConfirm('empty')}
          >
            {t('mock.reset')}
          </Button>
          <Button
            tone="outline"
            disabled={busy}
            onClick={() => setConfirm('seed')}
          >
            {t('mock.reload')}
          </Button>
        </div>
        {notice && (
          <Alert tone={notice.error ? 'error' : 'success'}>
            {t(notice.key)}
          </Alert>
        )}
      </Card>
      <ConfirmDialog
        open={confirm !== null}
        title={t(confirm === 'empty' ? 'mock.reset' : 'mock.reload')}
        confirmLabel={t('mock.confirm')}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm)
            void perform(
              () => services.prototype.reset(confirm, true),
              confirm === 'seed' ? 'mock.reloaded' : 'mock.cleared',
            )
        }}
      >
        <p>{t(confirm === 'empty' ? 'mock.resetBody' : 'mock.reloadBody')}</p>
      </ConfirmDialog>
    </section>
  )
}
