import { useTranslation } from 'react-i18next'
import type { OfficerRole } from '../../../../types/domain/models'
import type {
  AuditFilterState,
  AuditSortKey,
} from '../../../../services/mock/audit/filtering'
import { SUPPORTED_ROLES } from '../../../../services/mock/officers/validation'
import { Button, Input, SearchInput, Select } from '../../../../components/ui/Controls'
import '../../../../styles/audit.css'

export function AuditFilters({
  filters,
  officers,
  actions,
  resourceTypes,
  onPatch,
  onClear,
}: {
  filters: AuditFilterState
  officers: ReadonlyArray<{ id: string; name: string }>
  actions: readonly string[]
  resourceTypes: readonly string[]
  onPatch: (patch: Partial<AuditFilterState>) => void
  onClear: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="aud-filters">
      <SearchInput
        label={t('admin.audit.searchLabel')}
        value={filters.search}
        onValue={(value) => onPatch({ search: value })}
      />
      <Select
        label={t('admin.audit.actor')}
        value={filters.actorId}
        onChange={(event) => onPatch({ actorId: event.target.value })}
      >
        <option value="">{t('admin.audit.allActors')}</option>
        {officers.map((officer) => (
          <option key={officer.id} value={officer.id}>
            {officer.name} ({officer.id})
          </option>
        ))}
      </Select>
      <Select
        label={t('admin.audit.actorRole')}
        value={filters.actorRole}
        onChange={(event) =>
          onPatch({ actorRole: event.target.value as OfficerRole | '' })
        }
      >
        <option value="">{t('admin.officers.allRoles')}</option>
        {SUPPORTED_ROLES.map((role) => (
          <option key={role} value={role}>
            {t('auth.roles.' + role)}
          </option>
        ))}
      </Select>
      <Select
        label={t('admin.audit.action')}
        value={filters.action}
        onChange={(event) => onPatch({ action: event.target.value })}
      >
        <option value="">{t('admin.audit.allActions')}</option>
        {actions.map((action) => (
          <option key={action} value={action}>
            {action}
          </option>
        ))}
      </Select>
      <Select
        label={t('admin.audit.resourceType')}
        value={filters.resourceType}
        onChange={(event) => onPatch({ resourceType: event.target.value })}
      >
        <option value="">{t('admin.audit.allResources')}</option>
        {resourceTypes.map((type) => (
          <option key={type} value={type}>
            {type}
          </option>
        ))}
      </Select>
      <Select
        label={t('admin.audit.outcome')}
        value={filters.outcome}
        onChange={(event) =>
          onPatch({
            outcome: event.target.value as AuditFilterState['outcome'],
          })
        }
      >
        <option value="">{t('admin.audit.allOutcomes')}</option>
        <option value="success">{t('dashboard.statuses.success')}</option>
        <option value="failed">{t('dashboard.statuses.failed')}</option>
        <option value="denied">{t('dashboard.statuses.denied')}</option>
      </Select>
      <Input
        label={t('admin.audit.fromDateIst')}
        type="date"
        value={filters.fromDate}
        onChange={(event) => onPatch({ fromDate: event.target.value })}
      />
      <Input
        label={t('admin.audit.toDateIst')}
        type="date"
        value={filters.toDate}
        onChange={(event) => onPatch({ toDate: event.target.value })}
      />
      <Select
        label={t('admin.officers.sortBy')}
        value={filters.sort}
        onChange={(event) => onPatch({ sort: event.target.value as AuditSortKey })}
      >
        <option value="newest">{t('admin.audit.sortNewest')}</option>
        <option value="oldest">{t('admin.audit.sortOldest')}</option>
        <option value="action">{t('admin.audit.sortAction')}</option>
        <option value="outcome">{t('admin.audit.sortOutcome')}</option>
      </Select>
      <Button tone="outline" onClick={onClear}>
        {t('clear')}
      </Button>
    </div>
  )
}
