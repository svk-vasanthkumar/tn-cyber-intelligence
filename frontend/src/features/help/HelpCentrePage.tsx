import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Alert, Card, EmptyState } from '../../components/ui/Display'
import { SearchInput } from '../../components/ui/Controls'
import { PageHeader } from '../../components/ui/Navigation'
import { useAuth } from '../../store/auth'
import { dataSource } from '../../services'
import { allows } from '../../services/mock/permissions'
import '../../styles/help.css'

interface HelpTopic {
  id: string
  category: string
  adminOnly?: boolean
  links?: ReadonlyArray<{ to: string; labelKey: string }>
}

const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: 'purpose',
    category: 'overview',
    links: [{ to: '/dashboard', labelKey: 'shell.dashboard' }],
  },
  {
    id: 'limitations',
    category: 'overview',
    links: [{ to: '/design-system', labelKey: 'shell.helpDesign' }],
  },
  {
    id: 'roles',
    category: 'access',
    links: [{ to: '/settings', labelKey: 'shell.settings' }],
  },
  {
    id: 'complaints',
    category: 'workflows',
    links: [
      { to: '/complaints', labelKey: 'shell.complaints' },
      { to: '/complaints/new', labelKey: 'shell.newComplaint' },
    ],
  },
  {
    id: 'import',
    category: 'workflows',
    links: [{ to: '/complaints/import', labelKey: 'shell.bulkImport' }],
  },
  {
    id: 'indicators',
    category: 'intelligence',
    links: [
      { to: '/intelligence/indicators', labelKey: 'shell.indicators' },
      { to: '/intelligence/correlation', labelKey: 'shell.clusters' },
      { to: '/intelligence/graph', labelKey: 'shell.graph' },
    ],
  },
  {
    id: 'investigations',
    category: 'workflows',
    links: [
      { to: '/investigations', labelKey: 'shell.investigations' },
      { to: '/investigations/agents', labelKey: 'shell.agents' },
    ],
  },
  {
    id: 'specialists',
    category: 'intelligence',
    links: [{ to: '/investigations', labelKey: 'shell.investigations' }],
  },
  {
    id: 'risk',
    category: 'intelligence',
    links: [{ to: '/investigations/risk', labelKey: 'shell.riskAssessment' }],
  },
  {
    id: 'evidence',
    category: 'evidence',
    links: [
      { to: '/evidence', labelKey: 'shell.evidence' },
      { to: '/evidence/integrity', labelKey: 'evidenceRepo.integrityTitle' },
    ],
  },
  {
    id: 'reviews',
    category: 'governance',
    links: [{ to: '/reviews', labelKey: 'shell.reviews' }],
  },
  {
    id: 'reports',
    category: 'governance',
    links: [{ to: '/reports', labelKey: 'shell.reports' }],
  },
  {
    id: 'pdfTamil',
    category: 'governance',
    links: [{ to: '/reports', labelKey: 'shell.reports' }],
  },
  {
    id: 'admin',
    category: 'admin',
    adminOnly: true,
    links: [
      { to: '/admin/officers', labelKey: 'shell.officers' },
      { to: '/admin/audit', labelKey: 'shell.audit' },
      { to: '/admin/system', labelKey: 'shell.systemStatus' },
    ],
  },
  {
    id: 'errors',
    category: 'support',
    links: [{ to: '/notifications', labelKey: 'shell.notifications' }],
  },
  {
    id: 'troubleshooting',
    category: 'support',
    links: [{ to: '/settings', labelKey: 'shell.settings' }],
  },
]

export function HelpCentrePage() {
  const { t } = useTranslation()
  const officer = useAuth((state) => state.officer)
  const isAdmin = Boolean(officer && allows(officer.role, 'administer'))
  const [query, setQuery] = useState('')

  const visibleTopics = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return HELP_TOPICS.filter((topic) => {
      if (topic.adminOnly && !isAdmin) return false
      if (!needle) return true
      const title = t(`help.topics.${topic.id}.title`).toLowerCase()
      const body = t(`help.topics.${topic.id}.body`).toLowerCase()
      const category = t(`help.categories.${topic.category}`).toLowerCase()
      return (
        title.includes(needle) ||
        body.includes(needle) ||
        category.includes(needle)
      )
    })
  }, [query, isAdmin, t])

  return (
    <div className="stack">
      <PageHeader
        title={t('shell.help')}
        description={t('help.description')}
      />

      <Alert tone={dataSource === 'api' ? 'info' : 'warning'}>
        {t(
          dataSource === 'api'
            ? 'help.operationalDisclaimer'
            : 'help.prototypeDisclaimer',
        )}
      </Alert>

      <Card className="shell-panel stack">
        <div className="help-controls">
          <SearchInput
            label={t('help.searchLabel')}
            value={query}
            onValue={setQuery}
          />
          <small role="status">
            {t('help.topicCount', { count: visibleTopics.length })}
          </small>
        </div>

        {visibleTopics.length === 0 ? (
          <EmptyState title={t('help.empty')} />
        ) : (
          <div className="help-list">
            {visibleTopics.map((topic, index) => (
              <details
                key={topic.id}
                className="help-item"
                open={index === 0 || Boolean(query.trim())}
              >
                <summary>
                  <span>
                    {dataSource === 'api' && topic.id === 'limitations'
                      ? t('help.operationalLimitationsTitle')
                      : t(`help.topics.${topic.id}.title`)}
                  </span>
                  <span className="row" style={{ gap: '0.5rem' }}>
                    <span className="help-tag">
                      {t(`help.categories.${topic.category}`)}
                    </span>
                    <ChevronDown size={16} aria-hidden="true" />
                  </span>
                </summary>
                <div className="help-item-body">
                  <p>
                    {dataSource === 'api' && topic.id === 'limitations'
                      ? t('help.operationalLimitationsBody')
                      : t(`help.topics.${topic.id}.body`)}
                  </p>
                  {topic.links && topic.links.length > 0 && (
                    <div className="help-links">
                      {topic.links
                        .filter((link) => {
                          if (!officer) return false
                          if (
                            dataSource === 'api' &&
                            (link.to === '/design-system' ||
                              link.to === '/notifications')
                          ) {
                            return false
                          }
                          if (link.to === '/reviews') {
                            return allows(officer.role, 'review')
                          }
                          if (
                            link.to === '/complaints/new' ||
                            link.to === '/complaints/import'
                          ) {
                            return allows(officer.role, 'investigate')
                          }
                          if (link.to.startsWith('/admin')) return isAdmin
                          return true
                        })
                        .map((link) => (
                          <Link
                            key={link.to + link.labelKey}
                            className="btn outline"
                            to={link.to}
                          >
                            {t(link.labelKey)}
                          </Link>
                        ))}
                    </div>
                  )}
                </div>
              </details>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
