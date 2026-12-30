import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../../../components/ui/Navigation'
import { SectionTabs } from '../../../components/common/SectionTabs'
import { Alert, Card } from '../../../components/ui/Display'
import { Button, LoadingSpinner, SearchInput } from '../../../components/ui/Controls'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { apiAudit, apiSession } from '../../../services'
import type { AuditEvent } from '../../../services/http/mappers/administration'
import { useAuth } from '../../../store/auth'
import { triggerTextDownload } from '../../complaints/connected/apiErrorText'

const ADMIN_TABS = [
  { to: '/admin/officers', labelKey: 'shell.officers', exact: true },
  { to: '/admin/audit', labelKey: 'shell.audit' },
  { to: '/admin/system', labelKey: 'shell.systemStatus' },
  { to: '/admin/risk-config', labelKey: 'dashSimple.actions.riskConfig' },
]

const pageSize = 50
let selected: { epoch: number; record: AuditEvent } | undefined
useAuth.subscribe((state, previous) => {
  if (state.officer !== previous.officer) selected = undefined
})

function utcDate(timestamp: string) {
  return new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(timestamp) ? timestamp : timestamp + 'Z')
}

function AuditTime({ value }: { value: string }) {
  const { i18n } = useTranslation()
  const time = utcDate(value)
  const ist = new Intl.DateTimeFormat(i18n.language, {
    timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'medium',
  }).format(time)
  return <><time dateTime={time.toISOString()}>{time.toISOString()}</time><br />{ist} IST</>
}

export function ConnectedAuditList() {
  const { t } = useTranslation()
  const [offset, setOffset] = useState(0)
  const [filter, setFilter] = useState('')
  const query = useApiQuery('audit:' + offset, (signal) => apiAudit.list(offset, pageSize, signal))
  const rows = query.data ?? []
  const search = filter.trim().toLowerCase()
  const visible = rows.filter((row) => [row.actor, row.action, row.target]
    .some((value) => value.toLowerCase().includes(search)))
  const columns = ['eventId', 'eventTime', 'actor', 'action', 'target']

  function download() {
    // The validated records contain only the audit API's five public fields.
    triggerTextDownload(JSON.stringify(rows, null, 2), 'audit-loaded-records.json', 'application/json;charset=utf-8')
  }

  return <div className="stack">
    <PageHeader title={t('shell.audit')} description={t('phase57.auditScope')}>
      <Button tone="outline" onClick={query.reload} disabled={query.loading}>{t('phase57.refresh')}</Button>
    </PageHeader>
    <SectionTabs items={ADMIN_TABS} />
    <Card className="shell-panel stack">
      <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <div style={{ flex: '1 1 18rem', maxWidth: '28rem' }}>
          <SearchInput label={t('phase57.filterPage')} value={filter} onValue={setFilter} />
        </div>
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button tone="outline" onClick={download} disabled={!rows.length}>
            {t('phase57.exportPage', { count: rows.length })}
          </Button>
        </div>
      </div>
      {query.loading && <LoadingSpinner />}
      {query.errorKey && <Alert tone="error">{t(query.errorKey)}</Alert>}
      {query.data && <small role="status">{t('phase57.loadedCount', { count: rows.length, offset })}</small>}
      {query.data && visible.length === 0 && <Alert tone="info">{t('phase57.noAuditMatches')}</Alert>}
      {visible.length > 0 && <div className="table-wrap" role="region" tabIndex={0} aria-label={t('shell.audit')}>
        <table>
          <thead><tr>{columns.map((key) => <th scope="col" key={key}>{t('phase57.' + key)}</th>)}</tr></thead>
          <tbody>{visible.map((row) => <tr key={row.id}>
            <td><Link to={`/admin/audit/${row.id}`} onClick={() => {
              selected = { epoch: apiSession.getEpoch(), record: row }
            }}>{row.id}</Link></td>
            <td><AuditTime value={row.createdAt} /></td>
            <td>{row.actor}</td><td style={{ overflowWrap: 'anywhere' }}>{row.action}</td>
            <td style={{ overflowWrap: 'anywhere' }}>{row.target}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <div className="row justify-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <Button tone="outline" onClick={() => setOffset(offset - pageSize)} disabled={!offset || query.loading}>
          {t('phase57.previous')}
        </Button>
        <Button tone="outline" onClick={() => setOffset(offset + pageSize)} disabled={rows.length < pageSize || query.loading}>
          {t('phase57.next')}
        </Button>
      </div>
    </Card>
  </div>
}

export function ConnectedAuditDetail() {
  const { t } = useTranslation()
  const { eventId } = useParams()
  const record = selected?.epoch === apiSession.getEpoch() && String(selected.record.id) === eventId
    ? selected.record : undefined
  return <div className="stack">
    <PageHeader title={t('admin.audit.detailTitle')}>
      <Link className="btn outline" to="/admin/audit">{t('shell.audit')}</Link>
    </PageHeader>
    <p>{t('phase57.auditDetailScope')}</p>
    {record && <dl className="card stack" style={{ overflowWrap: 'anywhere' }}>
      <div><dt>{t('phase57.eventId')}</dt><dd>{record.id}</dd></div>
      <div><dt>{t('phase57.eventTime')}</dt><dd><AuditTime value={record.createdAt} /></dd></div>
      <div><dt>{t('phase57.actor')}</dt><dd>{record.actor}</dd></div>
      <div><dt>{t('phase57.action')}</dt><dd>{record.action}</dd></div>
      <div><dt>{t('phase57.target')}</dt><dd>{record.target}</dd></div>
    </dl>}
  </div>
}
