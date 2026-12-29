import { createBrowserRouter, RouterProvider, redirect } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import {
  AuthBootstrap,
  GuestOnlyRoute,
  RequireAuth,
  RequirePermission,
} from './AuthGuards'
import { LoginPage, SessionExpiredPage } from '../features/auth/LoginPage'
import { moduleById, modules } from '../config/navigation'
import { lazy, Suspense, type ReactNode } from 'react'
import { LoadingSpinner } from '../components/ui/Controls'
import { API_CAPABILITIES, dataSource } from '../services'
import { ApiFeaturePendingPage } from '../features/connection/ApiFeaturePendingPage'
import type { Module } from '../config/navigation'

const NotificationsPage = lazy(async () => ({
  default: (await import('../components/layout/NotificationPanel')).NotificationsPage,
}))
const AccessDeniedPage = lazy(async () => ({
  default: (await import('../pages/WorkspacePages')).AccessDeniedPage,
}))
const Dashboard = lazy(async () => ({
  default: (await import('../pages/WorkspacePages')).Dashboard,
}))
const ModulePlaceholder = lazy(async () => ({
  default: (await import('../pages/WorkspacePages')).ModulePlaceholder,
}))
const NotFoundPage = lazy(async () => ({
  default: (await import('../pages/WorkspacePages')).NotFoundPage,
}))
const SettingsPage = lazy(async () => ({
  default: (await import('../pages/WorkspacePages')).SettingsPage,
}))
const ComplaintListPage = lazy(async () => ({
  default: (await import('../features/complaints/ComplaintListPage')).ComplaintListPage,
}))
const ComplaintCreatePage = lazy(async () => ({
  default: (await import('../features/complaints/ComplaintCreatePage')).ComplaintCreatePage,
}))
const ComplaintDetailPage = lazy(async () => ({
  default: (await import('../features/complaints/ComplaintDetailPage')).ComplaintDetailPage,
}))
const ComplaintEditPage = lazy(async () => ({
  default: (await import('../features/complaints/ComplaintEditPage')).ComplaintEditPage,
}))
const IndicatorListPage = lazy(async () => ({
  default: (await import('../features/intelligence/indicators/IndicatorListPage')).IndicatorListPage,
}))
const IndicatorDetailPage = lazy(async () => ({
  default: (await import('../features/intelligence/indicators/IndicatorDetailPage')).IndicatorDetailPage,
}))
const CorrelationPage = lazy(async () => ({
  default: (await import('../features/intelligence/correlation/CorrelationPage')).CorrelationPage,
}))
const ClusterDetailPage = lazy(async () => ({
  default: (await import('../features/intelligence/correlation/ClusterDetailPage')).ClusterDetailPage,
}))
const InvestigationListPage = lazy(async () => ({
  default: (await import('../features/investigations/InvestigationListPage')).InvestigationListPage,
}))
const InvestigationCreatePage = lazy(async () => ({
  default: (await import('../features/investigations/InvestigationCreatePage')).InvestigationCreatePage,
}))
const InvestigationDetailPage = lazy(async () => ({
  default: (await import('../features/investigations/InvestigationDetailPage')).InvestigationDetailPage,
}))

const LazyConnectedDashboard = lazy(async () => ({
  default: (await import('../features/dashboard/ConnectedDashboard')).ConnectedDashboard,
}))
const LazyConnectedOfficerLanding = lazy(async () => ({
  default: (await import('../features/admin/officers/ConnectedOfficers')).ConnectedOfficerLanding,
}))
const LazyConnectedOfficerCreate = lazy(async () => ({
  default: (await import('../features/admin/officers/ConnectedOfficers')).ConnectedOfficerCreate,
}))
const LazyConnectedPermissions = lazy(async () => ({
  default: (await import('../features/admin/officers/ConnectedOfficers')).ConnectedPermissions,
}))
const LazyConnectedAuditList = lazy(async () => ({
  default: (await import('../features/admin/audit/ConnectedAudit')).ConnectedAuditList,
}))
const LazyConnectedAuditDetail = lazy(async () => ({
  default: (await import('../features/admin/audit/ConnectedAudit')).ConnectedAuditDetail,
}))
const LazyConnectedSystem = lazy(async () => ({
  default: (await import('../features/admin/system/ConnectedSystem')).ConnectedSystem,
}))

const LazyConnectedReviewQueuePage = lazy(async () => ({
  default: (
    await import('../features/reviews/connected/ConnectedReviewQueuePage')
  ).ConnectedReviewQueuePage,
}))
const LazyConnectedReviewDetailPage = lazy(async () => ({
  default: (
    await import('../features/reviews/connected/ConnectedReviewDetailPage')
  ).ConnectedReviewDetailPage,
}))
const LazyConnectedReviewHistoryPage = lazy(async () => ({
  default: (
    await import('../features/reviews/connected/ConnectedReviewHistoryPage')
  ).ConnectedReviewHistoryPage,
}))
const LazyConnectedReportListPage = lazy(async () => ({
  default: (
    await import('../features/reports/connected/ConnectedReportListPage')
  ).ConnectedReportListPage,
}))
const LazyConnectedReportGeneratePage = lazy(async () => ({
  default: (
    await import('../features/reports/connected/ConnectedReportGeneratePage')
  ).ConnectedReportGeneratePage,
}))
const LazyConnectedReportDetailPage = lazy(async () => ({
  default: (
    await import('../features/reports/connected/ConnectedReportDetailPage')
  ).ConnectedReportDetailPage,
}))

const LazyConnectedIntelligenceOverviewPage = lazy(async () => ({
  default: (
    await import('../features/investigations/connected/ConnectedIntelligenceOverviewPage')
  ).ConnectedIntelligenceOverviewPage,
}))
const LazyConnectedSpecialistDetailPage = lazy(async () => ({
  default: (
    await import('../features/investigations/connected/ConnectedSpecialistDetailPage')
  ).ConnectedSpecialistDetailPage,
}))
const LazyConnectedRiskRepositoryPage = lazy(async () => ({
  default: (
    await import('../features/investigations/connected/ConnectedRiskRepositoryPage')
  ).ConnectedRiskRepositoryPage,
}))
const LazyConnectedRiskDetailPage = lazy(async () => ({
  default: (
    await import('../features/investigations/connected/ConnectedRiskDetailPage')
  ).ConnectedRiskDetailPage,
}))
const LazyConnectedEvidenceListPage = lazy(async () => ({
  default: (
    await import('../features/artifacts/connected/ConnectedEvidenceListPage')
  ).ConnectedEvidenceListPage,
}))
const LazyConnectedEvidenceDetailPage = lazy(async () => ({
  default: (
    await import('../features/artifacts/connected/ConnectedEvidenceDetailPage')
  ).ConnectedEvidenceDetailPage,
}))
const LazyConnectedEvidenceIntegrityPage = lazy(async () => ({
  default: (
    await import('../features/artifacts/connected/ConnectedEvidenceIntegrityPage')
  ).ConnectedEvidenceIntegrityPage,
}))

const LazyConnectedInvestigationListPage = lazy(async () => ({
  default: (
    await import('../features/investigations/connected/ConnectedInvestigationListPage')
  ).ConnectedInvestigationListPage,
}))
const LazyConnectedInvestigationCreatePage = lazy(async () => ({
  default: (
    await import('../features/investigations/connected/ConnectedInvestigationCreatePage')
  ).ConnectedInvestigationCreatePage,
}))
const LazyConnectedInvestigationDetailPage = lazy(async () => ({
  default: (
    await import('../features/investigations/connected/ConnectedInvestigationDetailPage')
  ).ConnectedInvestigationDetailPage,
}))
const LazyConnectedAgentMonitorPage = lazy(async () => ({
  default: (
    await import('../features/investigations/connected/ConnectedAgentMonitorPage')
  ).ConnectedAgentMonitorPage,
}))

const LazyConnectedComplaintListPage = lazy(async () => ({
  default: (
    await import('../features/complaints/connected/ConnectedComplaintListPage')
  ).ConnectedComplaintListPage,
}))
const LazyConnectedComplaintCreatePage = lazy(async () => ({
  default: (
    await import('../features/complaints/connected/ConnectedComplaintCreatePage')
  ).ConnectedComplaintCreatePage,
}))
const LazyConnectedComplaintDetailPage = lazy(async () => ({
  default: (
    await import('../features/complaints/connected/ConnectedComplaintDetailPage')
  ).ConnectedComplaintDetailPage,
}))
const LazyConnectedComplaintEditBlockedPage = lazy(async () => ({
  default: (
    await import('../features/complaints/connected/ConnectedComplaintEditBlockedPage')
  ).ConnectedComplaintEditBlockedPage,
}))
const LazyConnectedComplaintImportPage = lazy(async () => ({
  default: (
    await import('../features/complaints/connected/ConnectedComplaintImportPage')
  ).ConnectedComplaintImportPage,
}))
const LazyConnectedIndicatorListPage = lazy(async () => ({
  default: (
    await import('../features/intelligence/connected/ConnectedIndicatorListPage')
  ).ConnectedIndicatorListPage,
}))
const LazyConnectedIndicatorDetailPage = lazy(async () => ({
  default: (
    await import('../features/intelligence/connected/ConnectedIndicatorDetailPage')
  ).ConnectedIndicatorDetailPage,
}))
const LazyConnectedCorrelationPage = lazy(async () => ({
  default: (
    await import('../features/intelligence/connected/ConnectedCorrelationPage')
  ).ConnectedCorrelationPage,
}))
const LazyConnectedClusterDetailPage = lazy(async () => ({
  default: (
    await import('../features/intelligence/connected/ConnectedClusterDetailPage')
  ).ConnectedClusterDetailPage,
}))
const LazyConnectedRelationshipGraphPage = lazy(async () => ({
  default: (
    await import('../features/intelligence/connected/ConnectedRelationshipGraphPage')
  ).ConnectedRelationshipGraphPage,
}))
const LazyConnectedIntelligenceRepositoryPage = lazy(async () => ({
  default: (
    await import('../features/intelligence/connected/ConnectedIntelligenceRepositoryPage')
  ).ConnectedIntelligenceRepositoryPage,
}))
const LazyConnectedWebsiteIntelPage = lazy(async () => ({
  default: (
    await import('../features/investigations/connected/ConnectedWebsiteIntelPage')
  ).ConnectedWebsiteIntelPage,
}))
const LazyConnectedClassificationsPage = lazy(async () => ({
  default: (
    await import('../features/reviews/connected/ConnectedClassificationsPage')
  ).ConnectedClassificationsPage,
}))
const LazyConnectedNoticesPage = lazy(async () => ({
  default: (
    await import('../features/reports/connected/ConnectedNoticesPage')
  ).ConnectedNoticesPage,
}))
const LazyConnectedMonitoringPage = lazy(async () => ({
  default: (
    await import('../features/monitoring/connected/ConnectedMonitoringPage')
  ).ConnectedMonitoringPage,
}))
const LazyConnectedRiskConfigPage = lazy(async () => ({
  default: (
    await import('../features/admin/risk/ConnectedRiskConfigPage')
  ).ConnectedRiskConfigPage,
}))

function CapabilityGate({
  module,
  children,
}: {
  module: Module
  children: ReactNode
}) {
  if (dataSource !== 'api') return <Suspense fallback={<LoadingSpinner />}>{children}</Suspense>
  const capability = API_CAPABILITIES.find(({ id }) => id === module.id)
  if (capability && capability.status !== 'integrated') {
    return <ApiFeaturePendingPage module={module} plannedPhase={capability.plannedPhase} />
  }
  return <Suspense fallback={<LoadingSpinner />}>{children}</Suspense>
}

const LazyComplaintImportPage = lazy(async () => ({
  default: (await import('../features/complaints/ComplaintImportPage'))
    .ComplaintImportPage,
}))
const LazyRelationshipGraphPage = lazy(async () => ({
  default: (
    await import('../features/intelligence/graph/RelationshipGraphPage')
  ).RelationshipGraphPage,
}))
const LazyAgentMonitorPage = lazy(async () => ({
  default: (
    await import('../features/investigations/agents/AgentMonitorPage')
  ).AgentMonitorPage,
}))
const LazyIntelligenceOverviewPage = lazy(async () => ({
  default: (
    await import('../features/investigations/intelligence/IntelligenceOverviewPage')
  ).IntelligenceOverviewPage,
}))
const LazyWebsiteIntelligencePage = lazy(async () => ({
  default: (
    await import('../features/investigations/intelligence/WebsiteIntelligencePage')
  ).WebsiteIntelligencePage,
}))
const LazyDomainIntelligencePage = lazy(async () => ({
  default: (
    await import('../features/investigations/intelligence/DomainIntelligencePage')
  ).DomainIntelligencePage,
}))
const LazyPaymentIntelligencePage = lazy(async () => ({
  default: (
    await import('../features/investigations/intelligence/PaymentIntelligencePage')
  ).PaymentIntelligencePage,
}))
const LazyContextualAnalysisPage = lazy(async () => ({
  default: (
    await import('../features/investigations/intelligence/ContextualAnalysisPage')
  ).ContextualAnalysisPage,
}))
const LazyRiskRepositoryPage = lazy(async () => ({
  default: (
    await import('../features/investigations/risk/RiskRepositoryPage')
  ).RiskRepositoryPage,
}))
const LazyRiskAssessmentPage = lazy(async () => ({
  default: (
    await import('../features/investigations/risk/RiskAssessmentPage')
  ).RiskAssessmentPage,
}))
const LazyEvidenceListPage = lazy(async () => ({
  default: (await import('../features/artifacts/EvidenceListPage'))
    .EvidenceListPage,
}))
const LazyEvidenceDetailPage = lazy(async () => ({
  default: (await import('../features/artifacts/EvidenceDetailPage'))
    .EvidenceDetailPage,
}))
const LazyEvidenceIntegrityPage = lazy(async () => ({
  default: (await import('../features/artifacts/EvidenceIntegrityPage'))
    .EvidenceIntegrityPage,
}))
const LazyReviewQueuePage = lazy(async () => ({
  default: (await import('../features/reviews/ReviewQueuePage'))
    .ReviewQueuePage,
}))
const LazyReviewDetailPage = lazy(async () => ({
  default: (await import('../features/reviews/ReviewDetailPage'))
    .ReviewDetailPage,
}))
const LazyReviewHistoryPage = lazy(async () => ({
  default: (await import('../features/reviews/ReviewHistoryPage'))
    .ReviewHistoryPage,
}))
const LazyReportListPage = lazy(async () => ({
  default: (await import('../features/reports/ReportListPage'))
    .ReportListPage,
}))
const LazyReportGeneratePage = lazy(async () => ({
  default: (await import('../features/reports/ReportGeneratePage'))
    .ReportGeneratePage,
}))
const LazyReportPreviewPage = lazy(async () => ({
  default: (await import('../features/reports/ReportPreviewPage'))
    .ReportPreviewPage,
}))
const LazyOfficerListPage = lazy(async () => ({
  default: (await import('../features/admin/officers/OfficerListPage'))
    .OfficerListPage,
}))
const LazyOfficerCreatePage = lazy(async () => ({
  default: (await import('../features/admin/officers/OfficerCreatePage'))
    .OfficerCreatePage,
}))
const LazyOfficerDetailPage = lazy(async () => ({
  default: (await import('../features/admin/officers/OfficerDetailPage'))
    .OfficerDetailPage,
}))
const LazyOfficerEditPage = lazy(async () => ({
  default: (await import('../features/admin/officers/OfficerEditPage'))
    .OfficerEditPage,
}))
const LazyPermissionsReferencePage = lazy(async () => ({
  default: (
    await import('../features/admin/officers/PermissionsReferencePage')
  ).PermissionsReferencePage,
}))
const LazyAuditListPage = lazy(async () => ({
  default: (await import('../features/admin/audit/AuditListPage'))
    .AuditListPage,
}))
const LazyAuditDetailPage = lazy(async () => ({
  default: (await import('../features/admin/audit/AuditDetailPage'))
    .AuditDetailPage,
}))
const LazySystemStatusPage = lazy(async () => ({
  default: (await import('../features/admin/system/SystemStatusPage'))
    .SystemStatusPage,
}))
const LazyHelpCentrePage = lazy(async () => ({
  default: (await import('../features/help/HelpCentrePage')).HelpCentrePage,
}))
const LazyConnectionStatusPage = lazy(async () => ({
  default: (await import('../features/connection/ConnectionStatusPage'))
    .ConnectionStatusPage,
}))

const riskModule = moduleById('riskAssessment')
const evidenceModule = moduleById('evidence')
const reviewsModule = moduleById('reviews')
const reportsModule = moduleById('reports')
const officersModule = moduleById('officers')
const auditModule = moduleById('audit')

const complaintsModule = moduleById('complaints')
const newComplaintModule = moduleById('newComplaint')
const indicatorsModule = moduleById('indicators')
const clustersModule = moduleById('clusters')
const investigationsModule = moduleById('investigations')

const router = createBrowserRouter([
  {
    path: '/design-system',
    lazy: async () => ({
      Component: (await import('../pages/Showcase')).Showcase,
    }),
  },
  {
    path: '/connection',
    element: (
      <div className="conn-shell">
        <main id="main" className="frame conn-main">
          <Suspense fallback={<LoadingSpinner />}>
            <LazyConnectionStatusPage />
          </Suspense>
        </main>
      </div>
    ),
  },
  {
    element: <AuthBootstrap />,
    children: [
      {
        path: '/login',
        element: (
          <GuestOnlyRoute>
            <LoginPage />
          </GuestOnlyRoute>
        ),
      },
      {
        path: '/session-expired',
        element: (
          <GuestOnlyRoute>
            <SessionExpiredPage />
          </GuestOnlyRoute>
        ),
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, loader: () => redirect('/dashboard') },
              ...modules.map((module) => ({
                path: module.path,
                handle: { label: 'shell.' + module.id, module },
                element: (
                  <RequirePermission module={module}>
                    <CapabilityGate module={module}>
                      {module.id === 'dashboard' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedDashboard />
                          </Suspense>
                        ) : (
                          <Dashboard />
                        )
                      ) : module.id === 'complaints' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedComplaintListPage />
                          </Suspense>
                        ) : (
                          <ComplaintListPage />
                        )
                      ) : module.id === 'newComplaint' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedComplaintCreatePage />
                          </Suspense>
                        ) : (
                          <ComplaintCreatePage />
                        )
                      ) : module.id === 'bulkImport' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? (
                            <LazyConnectedComplaintImportPage />
                          ) : (
                            <LazyComplaintImportPage />
                          )}
                        </Suspense>
                      ) : module.id === 'indicators' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedIndicatorListPage />
                          </Suspense>
                        ) : (
                          <IndicatorListPage />
                        )
                      ) : module.id === 'clusters' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedCorrelationPage />
                          </Suspense>
                        ) : (
                          <CorrelationPage />
                        )
                      ) : module.id === 'graph' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? (
                            <LazyConnectedRelationshipGraphPage />
                          ) : (
                            <LazyRelationshipGraphPage />
                          )}
                        </Suspense>
                      ) : module.id === 'intelligenceRepository' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedIntelligenceRepositoryPage />
                          </Suspense>
                        ) : (
                          <ModulePlaceholder module={module} />
                        )
                      ) : module.id === 'websiteIntel' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedWebsiteIntelPage />
                          </Suspense>
                        ) : (
                          <ModulePlaceholder module={module} />
                        )
                      ) : module.id === 'classifications' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedClassificationsPage />
                          </Suspense>
                        ) : (
                          <ModulePlaceholder module={module} />
                        )
                      ) : module.id === 'notices' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedNoticesPage />
                          </Suspense>
                        ) : (
                          <ModulePlaceholder module={module} />
                        )
                      ) : module.id === 'monitoring' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedMonitoringPage />
                          </Suspense>
                        ) : (
                          <ModulePlaceholder module={module} />
                        )
                      ) : module.id === 'riskConfig' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedRiskConfigPage />
                          </Suspense>
                        ) : (
                          <ModulePlaceholder module={module} />
                        )
                      ) : module.id === 'investigations' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedInvestigationListPage />
                          </Suspense>
                        ) : (
                          <InvestigationListPage />
                        )
                      ) : module.id === 'newInvestigation' ? (
                        dataSource === 'api' ? (
                          <Suspense fallback={<LoadingSpinner />}>
                            <LazyConnectedInvestigationCreatePage />
                          </Suspense>
                        ) : (
                          <InvestigationCreatePage />
                        )
                      ) : module.id === 'agents' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? (
                            <LazyConnectedAgentMonitorPage />
                          ) : (
                            <LazyAgentMonitorPage />
                          )}
                        </Suspense>
                      ) : module.id === 'riskAssessment' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? (
                            <LazyConnectedRiskRepositoryPage />
                          ) : (
                            <LazyRiskRepositoryPage />
                          )}
                        </Suspense>
                      ) : module.id === 'evidence' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? (
                            <LazyConnectedEvidenceListPage />
                          ) : (
                            <LazyEvidenceListPage />
                          )}
                        </Suspense>
                      ) : module.id === 'reviews' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? (
                            <LazyConnectedReviewQueuePage />
                          ) : (
                            <LazyReviewQueuePage />
                          )}
                        </Suspense>
                      ) : module.id === 'reports' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? (
                            <LazyConnectedReportListPage />
                          ) : (
                            <LazyReportListPage />
                          )}
                        </Suspense>
                      ) : module.id === 'officers' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? <LazyConnectedOfficerLanding /> : <LazyOfficerListPage />}
                        </Suspense>
                      ) : module.id === 'audit' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? <LazyConnectedAuditList /> : <LazyAuditListPage />}
                        </Suspense>
                      ) : module.id === 'systemStatus' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          {dataSource === 'api' ? <LazyConnectedSystem /> : <LazySystemStatusPage />}
                        </Suspense>
                      ) : module.id === 'help' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          <LazyHelpCentrePage />
                        </Suspense>
                      ) : module.id === 'settings' ? (
                        <SettingsPage />
                      ) : (
                        <ModulePlaceholder module={module} />
                      )}
                    </CapabilityGate>
                  </RequirePermission>
                ),
              })),
              {
                path: '/complaints/:complaintId',
                handle: {
                  label: 'complaints.complaintDetails',
                  module: { ...complaintsModule, parentId: 'complaints' },
                },
                element: (
                  <RequirePermission module={complaintsModule}>
                    <CapabilityGate module={complaintsModule}>
                      {dataSource === 'api' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          <LazyConnectedComplaintDetailPage />
                        </Suspense>
                      ) : (
                        <ComplaintDetailPage />
                      )}
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/complaints/:complaintId/edit',
                handle: {
                  label: 'complaints.editComplaint',
                  module: { ...newComplaintModule, parentId: 'complaints' },
                },
                element: (
                  <RequirePermission module={newComplaintModule}>
                    <CapabilityGate module={newComplaintModule}>
                      {dataSource === 'api' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          <LazyConnectedComplaintEditBlockedPage />
                        </Suspense>
                      ) : (
                        <ComplaintEditPage />
                      )}
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/intelligence/indicators/:indicatorId',
                handle: {
                  label: 'intelligence.indicators.detailTitle',
                  module: { ...indicatorsModule, parentId: 'indicators' },
                },
                element: (
                  <RequirePermission module={indicatorsModule}>
                    <CapabilityGate module={indicatorsModule}>
                      {dataSource === 'api' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          <LazyConnectedIndicatorDetailPage />
                        </Suspense>
                      ) : (
                        <IndicatorDetailPage />
                      )}
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/intelligence/correlation/:clusterId',
                handle: {
                  label: 'intelligence.correlation.clusterDetailTitle',
                  module: { ...clustersModule, parentId: 'clusters' },
                },
                element: (
                  <RequirePermission module={clustersModule}>
                    <CapabilityGate module={clustersModule}>
                      {dataSource === 'api' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          <LazyConnectedClusterDetailPage />
                        </Suspense>
                      ) : (
                        <ClusterDetailPage />
                      )}
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/investigations/:investigationId',
                handle: {
                  label: 'investigations.detailTitle',
                  module: { ...investigationsModule, parentId: 'investigations' },
                },
                element: (
                  <RequirePermission module={investigationsModule}>
                    <CapabilityGate module={investigationsModule}>
                      {dataSource === 'api' ? (
                        <Suspense fallback={<LoadingSpinner />}>
                          <LazyConnectedInvestigationDetailPage />
                        </Suspense>
                      ) : (
                        <InvestigationDetailPage />
                      )}
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/investigations/:investigationId/intelligence',
                handle: {
                  label: 'specialists.overviewTitle',
                  module: { ...investigationsModule, parentId: 'investigations' },
                },
                element: (
                  <RequirePermission module={investigationsModule}>
                    <CapabilityGate module={investigationsModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedIntelligenceOverviewPage />
                        ) : (
                          <LazyIntelligenceOverviewPage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/investigations/:investigationId/intelligence/website',
                handle: {
                  label: 'specialists.website.title',
                  module: { ...investigationsModule, parentId: 'investigations' },
                },
                element: (
                  <RequirePermission module={investigationsModule}>
                    <CapabilityGate module={investigationsModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedSpecialistDetailPage kind="website" />
                        ) : (
                          <LazyWebsiteIntelligencePage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/investigations/:investigationId/intelligence/domain',
                handle: {
                  label: 'specialists.domain.title',
                  module: { ...investigationsModule, parentId: 'investigations' },
                },
                element: (
                  <RequirePermission module={investigationsModule}>
                    <CapabilityGate module={investigationsModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedSpecialistDetailPage kind="domain" />
                        ) : (
                          <LazyDomainIntelligencePage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/investigations/:investigationId/intelligence/payment',
                handle: {
                  label: 'specialists.payment.title',
                  module: { ...investigationsModule, parentId: 'investigations' },
                },
                element: (
                  <RequirePermission module={investigationsModule}>
                    <CapabilityGate module={investigationsModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedSpecialistDetailPage kind="payment" />
                        ) : (
                          <LazyPaymentIntelligencePage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/investigations/:investigationId/intelligence/context',
                handle: {
                  label: 'specialists.context.title',
                  module: { ...investigationsModule, parentId: 'investigations' },
                },
                element: (
                  <RequirePermission module={investigationsModule}>
                    <CapabilityGate module={investigationsModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedSpecialistDetailPage kind="context" />
                        ) : (
                          <LazyContextualAnalysisPage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/investigations/:investigationId/risk',
                handle: {
                  label: 'riskAssessments.detailTitle',
                  module: { ...riskModule, parentId: 'investigations' },
                },
                element: (
                  <RequirePermission module={riskModule}>
                    <CapabilityGate module={riskModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedRiskDetailPage />
                        ) : (
                          <LazyRiskAssessmentPage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/evidence/integrity',
                handle: {
                  label: 'evidenceRepo.integrityTitle',
                  module: { ...evidenceModule, parentId: 'evidence' },
                },
                element: (
                  <RequirePermission module={evidenceModule}>
                    <CapabilityGate module={evidenceModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedEvidenceIntegrityPage />
                        ) : (
                          <LazyEvidenceIntegrityPage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/evidence/:evidenceId',
                handle: {
                  label: 'evidenceRepo.detailTitle',
                  module: { ...evidenceModule, parentId: 'evidence' },
                },
                element: (
                  <RequirePermission module={evidenceModule}>
                    <CapabilityGate module={evidenceModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedEvidenceDetailPage />
                        ) : (
                          <LazyEvidenceDetailPage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/reviews/history',
                handle: {
                  label: 'reviewFlow.historyTitle',
                  module: { ...reviewsModule, parentId: 'reviews' },
                },
                element: (
                  <RequirePermission module={reviewsModule}>
                    <CapabilityGate module={reviewsModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedReviewHistoryPage />
                        ) : (
                          <LazyReviewHistoryPage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/reviews/:investigationId',
                handle: {
                  label: 'reviewFlow.detailTitle',
                  module: { ...reviewsModule, parentId: 'reviews' },
                },
                element: (
                  <RequirePermission module={reviewsModule}>
                    <CapabilityGate module={reviewsModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedReviewDetailPage />
                        ) : (
                          <LazyReviewDetailPage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/reports/generate',
                handle: {
                  label: 'reportFlow.generateTitle',
                  module: { ...reportsModule, parentId: 'reports' },
                },
                element: (
                  <RequirePermission module={reportsModule}>
                    <CapabilityGate module={reportsModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedReportGeneratePage />
                        ) : (
                          <LazyReportGeneratePage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/reports/:reportId',
                handle: {
                  label: 'reportFlow.previewTitle',
                  module: { ...reportsModule, parentId: 'reports' },
                },
                element: (
                  <RequirePermission module={reportsModule}>
                    <CapabilityGate module={reportsModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? (
                          <LazyConnectedReportDetailPage />
                        ) : (
                          <LazyReportPreviewPage />
                        )}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/admin/officers/new',
                handle: {
                  label: 'admin.officers.createTitle',
                  module: { ...officersModule, parentId: 'officers' },
                },
                element: (
                  <RequirePermission module={officersModule}>
                    <CapabilityGate module={officersModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? <LazyConnectedOfficerCreate /> : <LazyOfficerCreatePage />}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/admin/permissions',
                handle: {
                  label: 'admin.permissions.title',
                  module: { ...officersModule, parentId: 'officers' },
                },
                element: (
                  <RequirePermission module={officersModule}>
                    <CapabilityGate module={officersModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? <LazyConnectedPermissions /> : <LazyPermissionsReferencePage />}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/admin/officers/:officerId/edit',
                handle: {
                  label: 'admin.officers.editTitle',
                  module: { ...officersModule, parentId: 'officers' },
                },
                element: (
                  <RequirePermission module={officersModule}>
                    <CapabilityGate module={officersModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? <LazyConnectedOfficerLanding /> : <LazyOfficerEditPage />}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/admin/officers/:officerId',
                handle: {
                  label: 'admin.officers.detailTitle',
                  module: { ...officersModule, parentId: 'officers' },
                },
                element: (
                  <RequirePermission module={officersModule}>
                    <CapabilityGate module={officersModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? <LazyConnectedOfficerLanding /> : <LazyOfficerDetailPage />}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/admin/audit/:eventId',
                handle: {
                  label: 'admin.audit.detailTitle',
                  module: { ...auditModule, parentId: 'audit' },
                },
                element: (
                  <RequirePermission module={auditModule}>
                    <CapabilityGate module={auditModule}>
                      <Suspense fallback={<LoadingSpinner />}>
                        {dataSource === 'api' ? <LazyConnectedAuditDetail /> : <LazyAuditDetailPage />}
                      </Suspense>
                    </CapabilityGate>
                  </RequirePermission>
                ),
              },
              {
                path: '/notifications',
                element:
                  dataSource === 'api' ? (
                    <ApiFeaturePendingPage plannedPhase="Proposal" />
                  ) : (
                    <Suspense fallback={<LoadingSpinner />}>
                      <NotificationsPage />
                    </Suspense>
                  ),
                handle: { label: 'shell.notifications' },
              },
              {
                path: '/access-denied',
                element: (
                  <Suspense fallback={<LoadingSpinner />}>
                    <AccessDeniedPage />
                  </Suspense>
                ),
                handle: { label: 'shell.accessDenied' },
              },
              {
                path: '*',
                element: (
                  <Suspense fallback={<LoadingSpinner />}>
                    <NotFoundPage />
                  </Suspense>
                ),
                handle: { label: 'shell.notFound' },
              },
            ],
          },
        ],
      },
    ],
  },
])

export function Routes() {
  return <RouterProvider router={router} />
}
