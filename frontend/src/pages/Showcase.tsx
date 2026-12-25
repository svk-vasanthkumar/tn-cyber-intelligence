import { useState, useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUp, ChevronDown, Eye, Trash2, Play, Info } from 'lucide-react'
import { GovernmentIdentity } from '../components/layout/GovernmentIdentity'
import { SectionIndex } from '../components/layout/SectionIndex'
import { Section } from '../components/common/Section'
import { Preferences } from '../components/common/Preferences'
import { Foundations } from '../features/Foundations'
import { FormExample } from '../features/FormExample'
import { TableExample } from '../features/TableExample'
import {
  Button,
  IconButton,
  FileUpload,
  LoadingSpinner,
} from '../components/ui/Controls'
import {
  Alert,
  EmptyState,
  ErrorState,
  StatusBadge,
  RiskBadge,
  Skeleton,
  ProgressBar,
  Divider,
} from '../components/ui/Display'
import { Breadcrumb, Tabs, PageHeader } from '../components/ui/Navigation'
import {
  Toast,
  Modal,
  Drawer,
  ConfirmDialog,
  DropdownMenu,
  Tooltip,
} from '../components/ui/Overlays'

export function Showcase() {
  const { t } = useTranslation()
  const title = t('title')
  useEffect(() => {
    document.title = title + ' | TN Cyber Intelligence'
  }, [title])
  const [message, notify] = useState('')
  const dismiss = useCallback(() => notify(''), [])
  const [overlay, setOverlay] = useState<'modal' | 'confirm' | 'drawer' | null>(
    null,
  )
  const close = () => setOverlay(null)
  const [busy, setBusy] = useState(false)
  const [removed, setRemoved] = useState(false)
  const [progress, setProgress] = useState(40)
  const [retried, setRetried] = useState(false)
  function run() {
    setBusy(true)
    setTimeout(() => {
      setBusy(false)
      notify(t('done'))
    }, 1200)
  }
  const open = () => setOverlay('modal')
  const change = () => (removed ? setRemoved(false) : setOverlay('confirm'))
  return (
    <>
      <GovernmentIdentity />
      <div className="frame workspace">
        <SectionIndex />
        <main tabIndex={-1} id="main" className="stack">
          <PageHeader title={t('title')} description={t('intro')}>
            <Preferences />
          </PageHeader>
          <Foundations notify={notify} />
          <Section id="buttons">
            <div className="row">
              <Button onClick={run} loading={busy}>
                <Play />
                {t('run')}
              </Button>
              <Button tone="maroon" onClick={open}>
                <Eye />
                {t('preview')}
              </Button>
              <Button tone="outline" onClick={() => setOverlay('drawer')}>
                {t('details')}
              </Button>
              <Button tone="danger" onClick={change}>
                <Trash2 />
                {t(removed ? 'restore' : 'danger')}
              </Button>
              <Button disabled>{t('disabled')}</Button>
              <Tooltip text={t('info')}>
                <IconButton label={t('info')} onClick={open}>
                  <Info />
                </IconButton>
              </Tooltip>
              <DropdownMenu
                label={t('more')}
                trigger={
                  <>
                    {t('more')}
                    <ChevronDown />
                  </>
                }
                items={[
                  { label: t('preview'), action: open },
                  { label: t('toast'), action: () => notify(t('done')) },
                ]}
              />
            </div>
          </Section>
          <FormExample notify={notify} />
          <Section id="badges">
            <h3>{t('risk')}</h3>
            <div className="row">
              {(['critical', 'high', 'medium', 'low'] as const).map((r) => (
                <RiskBadge risk={r} key={r} />
              ))}
            </div>
            <h3>{t('status')}</h3>
            <div className="row">
              {(['pending', 'active', 'resolved'] as const).map((s) => (
                <StatusBadge status={s} key={s} />
              ))}
            </div>
            <Divider />
            <div className="grid gap-3 md:grid-cols-2">
              {(['info', 'success', 'warning', 'error'] as const).map(
                (tone, i) => (
                  <Alert tone={tone} key={tone}>
                    <strong>{t(tone)}</strong> ·{' '}
                    {t(['synthetic', 'valid', 'warnText', 'errorText'][i])}
                  </Alert>
                ),
              )}
            </div>
          </Section>
          <TableExample />
          <Section id="overlays">
            <div className="row">
              <Button onClick={open}>{t('modal')}</Button>
              <Button tone="outline" onClick={() => setOverlay('drawer')}>
                {t('drawer')}
              </Button>
              <Button tone="outline" onClick={() => notify(t('done'))}>
                {t('toast')}
              </Button>
            </div>
            <Divider />
            <div className="row justify-between">
              <span>{t(removed ? 'removed' : 'sampleItem')}</span>
              <Button tone={removed ? 'outline' : 'danger'} onClick={change}>
                {t(removed ? 'restore' : 'danger')}
              </Button>
            </div>
          </Section>
          <Section id="navigation">
            <Breadcrumb
              items={[
                { label: t('home'), href: '#top' },
                { label: t('title'), href: '#main' },
                { label: t('navigation') },
              ]}
            />
            <Tabs
              label={t('navigation')}
              items={[
                { label: t('overview'), panel: t('overviewBody') },
                { label: t('details'), panel: t('detailsBody') },
              ]}
            />
          </Section>
          <Section id="states">
            <ProgressBar label={t('progress')} value={progress} />
            <div className="row">
              <Button
                onClick={() => setProgress(progress >= 100 ? 0 : progress + 20)}
              >
                {t(progress >= 100 ? 'reset' : 'advance')}
              </Button>
              <LoadingSpinner />
            </div>
            <Skeleton />
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              <EmptyState title={t('empty')} />
              {retried ? (
                <div className="state">
                  <Alert tone="success">{t('done')}</Alert>
                  <Button tone="outline" onClick={() => setRetried(false)}>
                    {t('reset')}
                  </Button>
                </div>
              ) : (
                <ErrorState title={t('failed')}>
                  <Button tone="outline" onClick={() => setRetried(true)}>
                    {t('retry')}
                  </Button>
                </ErrorState>
              )}
              <ErrorState denied title={t('denied')}>
                <small>{t('deniedHelp')}</small>
              </ErrorState>
            </div>
          </Section>
          <Section id="files">
            <FileUpload />
          </Section>
          <footer className="row justify-between">
            <small>{t('notice')}</small>
            <a href="#top">
              {t('top')} <ArrowUp />
            </a>
          </footer>
        </main>
      </div>
      <Modal open={overlay === 'modal'} title={t('preview')} onClose={close}>
        <p>{t('overviewBody')}</p>
        <Button onClick={close}>{t('close')}</Button>
      </Modal>
      <ConfirmDialog
        open={overlay === 'confirm'}
        title={t('confirmTitle')}
        onClose={close}
        confirmLabel={t('danger')}
        onConfirm={() => {
          setRemoved(true)
          notify(t('removed'))
        }}
      >
        <p>{t('confirmBody')}</p>
      </ConfirmDialog>
      <Drawer open={overlay === 'drawer'} title={t('details')} onClose={close}>
        <Alert>{t('synthetic')}</Alert>
        <p>{t('detailsBody')}</p>
      </Drawer>
      <Toast message={message} onClose={dismiss} />
    </>
  )
}
