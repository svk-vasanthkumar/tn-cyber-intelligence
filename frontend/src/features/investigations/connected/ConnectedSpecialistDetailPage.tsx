import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { apiInvestigationResults } from '../../../services'
import { defangApiIndicator } from '../../../services/http/mappers/indicators'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { Alert, Card } from '../../../components/ui/Display'
import { LoadingSpinner } from '../../../components/ui/Controls'
import { PageHeader } from '../../../components/ui/Navigation'
import '../../../styles/connection.css'

export type ConnectedSpecialistKind = 'website' | 'domain' | 'payment' | 'context'

export function ConnectedSpecialistDetailPage({
  kind,
}: {
  kind: ConnectedSpecialistKind
}) {
  const { t } = useTranslation()
  const { investigationId: uid = '' } = useParams<{ investigationId: string }>()

  const { data: bundle, loading, errorKey } = useApiQuery(
    `specialist-detail:${uid}:${kind}`,
    (signal) => apiInvestigationResults.getSpecialists(uid, signal),
    Boolean(uid),
  )

  return (
    <div className="stack">
      <PageHeader
        title={t(`apiSpecialists.titles.${kind}`)}
        description={t(`apiSpecialists.descriptions.${kind}`)}
      >
        <Link
          className="btn outline"
          to={`/investigations/${encodeURIComponent(uid)}/intelligence`}
        >
          {t('apiSpecialists.backToOverview')}
        </Link>
      </PageHeader>

      <Alert tone="info">{t('apiSpecialists.offlineNotice')}</Alert>
      {loading && <LoadingSpinner />}
      {!loading && errorKey && <Alert tone="error">{t(errorKey)}</Alert>}

      {!loading && !errorKey && bundle && kind === 'website' && (
        !bundle.websites || bundle.websites.length === 0 ? (
          <Alert tone="info">{t('apiSpecialists.emptySection')}</Alert>
        ) : (
          bundle.websites.map((site, idx) => (
            <Card key={`${site.normalizedUrl}-${idx}`} className="shell-panel stack">
              <h2 className="conn-mono" style={{ overflowWrap: 'anywhere' }}>
                {defangApiIndicator(site.normalizedUrl)}
              </h2>
              <dl className="conn-kv">
                <div><dt>{t('apiSpecialists.colSource')}</dt><dd>{site.source}</dd></div>
                <div><dt>{t('apiSpecialists.colHost')}</dt><dd className="conn-mono">{defangApiIndicator(site.host)}</dd></div>
                <div><dt>HTTPS</dt><dd>{site.https ? 'Yes' : 'No'}</dd></div>
                <div><dt>{t('apiSpecialists.colForms')}</dt><dd>{site.forms}</dd></div>
                <div><dt>{t('apiSpecialists.colTlsVerified')}</dt><dd>{t('apiSpecialists.notVerified')}</dd></div>
                <div><dt>{t('apiSpecialists.colHtmlSha')}</dt><dd className="conn-mono">{site.htmlSha256 ?? '—'}</dd></div>
              </dl>
              <p><strong>{t('apiSpecialists.colFlags')}:</strong> {site.flags.length ? site.flags.join(', ') : '—'}</p>
              <p><strong>{t('apiSpecialists.colUnknown')}:</strong> {site.unknown.length ? site.unknown.join(', ') : '—'}</p>
            </Card>
          ))
        )
      )}

      {!loading && !errorKey && bundle && kind === 'domain' && (
        !bundle.domains || bundle.domains.length === 0 ? (
          <Alert tone="info">{t('apiSpecialists.emptySection')}</Alert>
        ) : (
          bundle.domains.map((dom, idx) => (
            <Card key={`${dom.host}-${idx}`} className="shell-panel stack">
              <h2 className="conn-mono" style={{ overflowWrap: 'anywhere' }}>
                {defangApiIndicator(dom.host)}
              </h2>
              <dl className="conn-kv">
                <div><dt>{t('apiSpecialists.colSource')}</dt><dd>{dom.source}</dd></div>
                <div><dt>{t('apiSpecialists.colParent')}</dt><dd className="conn-mono">{dom.parentEstimate ? defangApiIndicator(dom.parentEstimate) : '—'}</dd></div>
                <div><dt>{t('apiSpecialists.colAgeDays')}</dt><dd>{dom.ageDays !== null ? dom.ageDays : '—'}</dd></div>
                <div><dt>ASN</dt><dd>{dom.asn !== null ? `AS${dom.asn}` : '—'}</dd></div>
                <div><dt>{t('apiSpecialists.colHosting')}</dt><dd>{dom.hosting ?? '—'}</dd></div>
                <div><dt>{t('apiSpecialists.colNameservers')}</dt><dd className="conn-mono">{dom.nameservers.length ? dom.nameservers.map(defangApiIndicator).join(', ') : '—'}</dd></div>
              </dl>
              <p><strong>{t('apiSpecialists.colAddresses')}:</strong> {Object.keys(dom.addresses).length ? Object.entries(dom.addresses).map(([ip, cls]) => `${ip} (${cls})`).join(', ') : '—'}</p>
              <p><strong>{t('apiSpecialists.colFlags')}:</strong> {dom.flags.length ? dom.flags.join(', ') : '—'}</p>
              <p><strong>{t('apiSpecialists.colUnknown')}:</strong> {dom.unknown.length ? dom.unknown.join(', ') : '—'}</p>
            </Card>
          ))
        )
      )}

      {!loading && !errorKey && bundle && kind === 'payment' && (
        !bundle.payment ? (
          <Alert tone="info">{t('apiSpecialists.emptySection')}</Alert>
        ) : (
          <Card className="shell-panel stack">
            <Alert tone="warning">{t('apiSpecialists.paymentOwnershipNotice')}</Alert>
            <dl className="conn-kv">
              <div><dt>{t('apiSpecialists.colSource')}</dt><dd>{bundle.payment.source}</dd></div>
              <div><dt>{t('apiSpecialists.colUriCount')}</dt><dd>{bundle.payment.uriCount}</dd></div>
              <div><dt>{t('apiSpecialists.colOwnership')}</dt><dd>{t('apiSpecialists.notVerified')}</dd></div>
              <div><dt>{t('apiSpecialists.colShared')}</dt><dd className="conn-mono">{bundle.payment.shared.length ? bundle.payment.shared.map(defangApiIndicator).join(', ') : '—'}</dd></div>
            </dl>
            <p><strong>{t('apiSpecialists.colIdentifiers')}:</strong> {Object.keys(bundle.payment.identifiers).length ? Object.entries(bundle.payment.identifiers).map(([v, p]) => `${defangApiIndicator(v)} (${p})`).join(', ') : '—'}</p>
            <p><strong>{t('apiSpecialists.colWallets')}:</strong> {Object.keys(bundle.payment.walletChecks).length ? Object.entries(bundle.payment.walletChecks).map(([w, s]) => `${w} (${s})`).join(', ') : '—'}</p>
            <p><strong>{t('apiSpecialists.colFlags')}:</strong> {bundle.payment.flags.length ? bundle.payment.flags.join(', ') : '—'}</p>
            <p><strong>{t('apiSpecialists.colUnknown')}:</strong> {bundle.payment.unknown.length ? bundle.payment.unknown.join(', ') : '—'}</p>
          </Card>
        )
      )}

      {!loading && !errorKey && bundle && kind === 'context' && (
        !bundle.context ? (
          <Alert tone="info">{t('apiSpecialists.emptySection')}</Alert>
        ) : (
          <>
            <Card className="shell-panel stack">
              <dl className="conn-kv">
                <div>
                  <dt>{t('apiInvestigations.aiModeLabel')}</dt>
                  <dd>
                    <span
                      className="conn-badge"
                      style={{
                        ['--tone' as string]:
                          bundle.context.mode === 'ollama'
                            ? 'var(--success)'
                            : 'var(--warning)',
                      }}
                    >
                      {t('apiInvestigations.aiModes.' + bundle.context.mode)}
                    </span>
                  </dd>
                </div>
                <div><dt>{t('apiInvestigations.aiModelLabel')}</dt><dd className="conn-mono">{bundle.context.model ?? '—'}</dd></div>
                <div><dt>{t('apiInvestigations.aiDurationLabel')}</dt><dd>{bundle.context.inferenceMs !== null ? `${bundle.context.inferenceMs} ms` : '—'}</dd></div>
                <div><dt>{t('apiInvestigations.aiFallbackReasonLabel')}</dt><dd className="conn-mono">{bundle.context.fallbackReason ?? '—'}</dd></div>
                <div><dt>{t('apiSpecialists.colLanguageHint')}</dt><dd>{bundle.context.languageHint ?? '—'}</dd></div>
                <div><dt>{t('apiSpecialists.colCategorySuggestion')}</dt><dd>{bundle.context.category ?? '—'}</dd></div>
              </dl>
              <div className="stack">
                <h2>{t('apiInvestigations.contextSummaryHeading')}</h2>
                <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {bundle.context.summary ?? '—'}
                </p>
              </div>
              <p><strong>{t('apiSpecialists.colFlags')}:</strong> {bundle.context.flags.length ? bundle.context.flags.join(', ') : '—'}</p>
            </Card>

            {bundle.complaintDescription && (
              <Card className="shell-panel stack">
                <h2>{t('apiSpecialists.originalNarrativeHeading')}</h2>
                <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {bundle.complaintDescription}
                </p>
              </Card>
            )}
          </>
        )
      )}
    </div>
  )
}
