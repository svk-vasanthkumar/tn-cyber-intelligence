import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, Clock3, FileSearch, CircleCheck } from 'lucide-react'
import { Section } from '../components/common/Section'
import { DataTable, FilterBar } from '../components/ui/DataTable'
import { Select, SearchInput, Button } from '../components/ui/Controls'
import {
  EmptyState,
  StatCard,
  StatusBadge,
  RiskBadge,
} from '../components/ui/Display'
import { Pagination } from '../components/ui/Navigation'
import { samples } from '../services/mock/samples'
const statuses = ['pending', 'active', 'resolved']
export function TableExample() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const rows = samples.filter(
    (s) =>
      (!status || s.status === status) &&
      (s.id + ' ' + t(s.category))
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  )
  const current = Math.max(1, Math.min(page, Math.ceil(rows.length / 4)))
  const start = (current - 1) * 4
  function clear() {
    setStatus('')
    setSearch('')
    setPage(1)
  }
  return (
    <>
      <Section id="stats" aside={<small>{t('synthetic')}</small>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {['total', ...statuses].map((key, i) => (
            <StatCard
              key={key}
              icon={[ClipboardList, Clock3, FileSearch, CircleCheck][i]}
              label={t(key)}
              value={
                i === 0
                  ? samples.length
                  : samples.filter((s) => s.status === key).length
              }
            />
          ))}
        </div>
      </Section>
      <Section id="table" aside={<small>{t('synthetic')}</small>}>
        <FilterBar>
          <SearchInput
            value={search}
            label={t('search')}
            onValue={(s) => {
              setSearch(s)
              setPage(1)
            }}
          />
          <Select
            label={t('status')}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('all')}</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {t(s)}
              </option>
            ))}
          </Select>
          <Button tone="outline" disabled={!status && !search} onClick={clear}>
            {t('clear')}
          </Button>
        </FilterBar>
        {rows.length ? (
          <>
            <DataTable
              rows={rows.slice(start, start + 4)}
              rowKey={(s) => s.id}
              caption={t('table')}
              columns={[
                {
                  label: t('reference'),
                  render: (s) => <strong>{s.id}</strong>,
                },
                { label: t('category'), render: (s) => t(s.category) },
                {
                  label: t('risk'),
                  render: (s) => <RiskBadge risk={s.risk} />,
                },
                {
                  label: t('status'),
                  render: (s) => <StatusBadge status={s.status} />,
                },
              ]}
            />
            <div className="row justify-between">
              <small role="status">
                {t('range', {
                  from: start + 1,
                  to: Math.min(start + 4, rows.length),
                  count: rows.length,
                })}
              </small>
              <Pagination
                pages={Math.ceil(rows.length / 4)}
                page={current}
                onPage={setPage}
              />
            </div>
          </>
        ) : (
          <EmptyState title={t('noResults')}>
            <p>{t('emptyHelp')}</p>
          </EmptyState>
        )}
      </Section>
    </>
  )
}
