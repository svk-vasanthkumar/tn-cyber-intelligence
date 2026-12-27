import { useTranslation } from 'react-i18next'
import { useAuth } from '../../store/auth'
import { Card } from '../../components/ui/Display'
import { useDashboardData } from './hooks/useDashboardData'
import { DashboardHeader } from './components/DashboardHeader'
import { DashboardFilterBar } from './components/DashboardFilterBar'
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardLoadingGrid,
} from './components/DashboardStates'
import { AdministratorDashboard } from './AdministratorDashboard'
import { InvestigatorDashboard } from './InvestigatorDashboard'
import { ReviewerDashboard } from './ReviewerDashboard'
import { AnalystDashboard } from './AnalystDashboard'
import { countActiveFilters } from './utils/format'
import '../../styles/dashboard.css'

export function DashboardPage() {
  const { t } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const {
    filter,
    setFilter,
    patchFilter,
    clearFilters,
    refresh,
    data,
    error,
    loading,
    refreshing,
    refreshFailed,
    lastRefreshedAt,
  } = useDashboardData(officer?.id ?? null, officer?.role ?? null)

  if (!officer) return null

  const hasFilters = countActiveFilters(filter) > 0
  const showDistrict = officer.role !== 'reviewer'
  const showCategory = officer.role !== 'reviewer'
  const showStatus = officer.role !== 'analyst'
  const isEmptyFiltered =
    data !== null &&
    hasFilters &&
    data.totalComplaints === 0 &&
    data.totalInvestigations === 0
  const isEmptyDataset =
    data !== null &&
    !hasFilters &&
    data.totalComplaints === 0 &&
    data.totalInvestigations === 0 &&
    data.totalIndicators === 0

  return (
    <div className="dash-root">
      <DashboardHeader
        officer={officer}
        lastRefreshedAt={lastRefreshedAt}
        loading={loading}
        refreshing={refreshing}
        refreshFailed={refreshFailed}
        onRefresh={refresh}
      />

      <DashboardFilterBar
        filter={filter}
        districts={data?.availableDistricts ?? []}
        onChange={setFilter}
        onClear={clearFilters}
        showDistrict={showDistrict}
        showCategory={showCategory}
        showStatus={showStatus}
      />

      {loading && !data ? (
        <DashboardLoadingGrid />
      ) : error && !data ? (
        <DashboardErrorState error={error} onRetry={refresh} />
      ) : data ? (
        <>
          {isEmptyFiltered && (
            <Card className="dash-panel">
              <DashboardEmptyState
                title={t('dashboard.noRecords')}
                description={t('dashboard.noRecordsHelp')}
                onClearFilters={clearFilters}
              />
            </Card>
          )}
          {isEmptyDataset && (
            <Card className="dash-panel">
              <DashboardEmptyState
                title={t('dashboard.zeroRecords')}
                description={t('dashboard.noRecordsHelp')}
              />
            </Card>
          )}
          {officer.role === 'administrator' && (
            <AdministratorDashboard
              officer={officer}
              summary={data}
              filter={filter}
              onPatchFilter={patchFilter}
            />
          )}
          {officer.role === 'investigator' && (
            <InvestigatorDashboard
              officer={officer}
              summary={data}
              filter={filter}
              onPatchFilter={patchFilter}
            />
          )}
          {officer.role === 'reviewer' && (
            <ReviewerDashboard officer={officer} summary={data} />
          )}
          {officer.role === 'analyst' && (
            <AnalystDashboard
              officer={officer}
              summary={data}
              filter={filter}
              onPatchFilter={patchFilter}
            />
          )}
        </>
      ) : null}
    </div>
  )
}
