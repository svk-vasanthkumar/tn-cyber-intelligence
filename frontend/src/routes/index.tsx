import { createBrowserRouter, RouterProvider, redirect } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { NotificationsPage } from '../components/layout/NotificationPanel'
import {
  AccessDeniedPage,
  Dashboard,
  ModulePlaceholder,
  NotFoundPage,
  SettingsPage,
} from '../pages/WorkspacePages'
import {
  AuthBootstrap,
  GuestOnlyRoute,
  RequireAuth,
  RequirePermission,
} from './AuthGuards'
import { LoginPage, SessionExpiredPage } from '../features/auth/LoginPage'
import { moduleById, modules } from '../config/navigation'
import { ComplaintListPage } from '../features/complaints/ComplaintListPage'
import { ComplaintCreatePage } from '../features/complaints/ComplaintCreatePage'
import { ComplaintDetailPage } from '../features/complaints/ComplaintDetailPage'
import { ComplaintEditPage } from '../features/complaints/ComplaintEditPage'
import { IndicatorListPage } from '../features/intelligence/indicators/IndicatorListPage'
import { IndicatorDetailPage } from '../features/intelligence/indicators/IndicatorDetailPage'
import { CorrelationPage } from '../features/intelligence/correlation/CorrelationPage'
import { ClusterDetailPage } from '../features/intelligence/correlation/ClusterDetailPage'
import { InvestigationListPage } from '../features/investigations/InvestigationListPage'
import { InvestigationCreatePage } from '../features/investigations/InvestigationCreatePage'
import { InvestigationDetailPage } from '../features/investigations/InvestigationDetailPage'
import { lazy, Suspense } from 'react'
import { LoadingSpinner } from '../components/ui/Controls'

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
      <main id="main" className="frame" style={{ paddingBlock: '1.25rem' }}>
        <Suspense fallback={<LoadingSpinner />}>
          <LazyConnectionStatusPage />
        </Suspense>
      </main>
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
                    {module.id === 'dashboard' ? (
                      <Dashboard />
                    ) : module.id === 'complaints' ? (
                      <ComplaintListPage />
                    ) : module.id === 'newComplaint' ? (
                      <ComplaintCreatePage />
                    ) : module.id === 'bulkImport' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazyComplaintImportPage />
                      </Suspense>
                    ) : module.id === 'indicators' ? (
                      <IndicatorListPage />
                    ) : module.id === 'clusters' ? (
                      <CorrelationPage />
                    ) : module.id === 'graph' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazyRelationshipGraphPage />
                      </Suspense>
                    ) : module.id === 'investigations' ? (
                      <InvestigationListPage />
                    ) : module.id === 'newInvestigation' ? (
                      <InvestigationCreatePage />
                    ) : module.id === 'agents' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazyAgentMonitorPage />
                      </Suspense>
                    ) : module.id === 'riskAssessment' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazyRiskRepositoryPage />
                      </Suspense>
                    ) : module.id === 'evidence' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazyEvidenceListPage />
                      </Suspense>
                    ) : module.id === 'reviews' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazyReviewQueuePage />
                      </Suspense>
                    ) : module.id === 'reports' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazyReportListPage />
                      </Suspense>
                    ) : module.id === 'officers' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazyOfficerListPage />
                      </Suspense>
                    ) : module.id === 'audit' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazyAuditListPage />
                      </Suspense>
                    ) : module.id === 'systemStatus' ? (
                      <Suspense fallback={<LoadingSpinner />}>
                        <LazySystemStatusPage />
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
                    <ComplaintDetailPage />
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
                    <ComplaintEditPage />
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
                    <IndicatorDetailPage />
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
                    <ClusterDetailPage />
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
                    <InvestigationDetailPage />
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyIntelligenceOverviewPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyWebsiteIntelligencePage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyDomainIntelligencePage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyPaymentIntelligencePage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyContextualAnalysisPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyRiskAssessmentPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyEvidenceIntegrityPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyEvidenceDetailPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyReviewHistoryPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyReviewDetailPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyReportGeneratePage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyReportPreviewPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyOfficerCreatePage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyPermissionsReferencePage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyOfficerEditPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyOfficerDetailPage />
                    </Suspense>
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
                    <Suspense fallback={<LoadingSpinner />}>
                      <LazyAuditDetailPage />
                    </Suspense>
                  </RequirePermission>
                ),
              },
              {
                path: '/notifications',
                element: <NotificationsPage />,
                handle: { label: 'shell.notifications' },
              },
              {
                path: '/access-denied',
                element: <AccessDeniedPage />,
                handle: { label: 'shell.accessDenied' },
              },
              {
                path: '*',
                element: <NotFoundPage />,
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
