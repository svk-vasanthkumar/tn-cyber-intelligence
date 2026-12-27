import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { computeSha256 } from '../../../services/mock/artifacts/integrity'
import { Button } from '../../../components/ui/Controls'
import { Alert, Card } from '../../../components/ui/Display'

const SAMPLE_ORIGINAL = JSON.stringify(
  {
    synthetic: true,
    demonstration: 'Disposable integrity sample (never stored in database).',
    note: 'Tampering with even 1 byte changes the SHA-256 digest completely.',
    amount: 1000,
  },
  null,
  2,
)

export function TamperDemonstration() {
  const { t } = useTranslation()
  const [tampered, setTampered] = useState(false)
  const [originalHash, setOriginalHash] = useState('')
  const [currentHash, setCurrentHash] = useState('')

  const currentText = tampered
    ? SAMPLE_ORIGINAL.replace('1000', '1001')
    : SAMPLE_ORIGINAL

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      computeSha256(SAMPLE_ORIGINAL),
      computeSha256(currentText),
    ]).then(([orig, curr]) => {
      if (cancelled) return
      setOriginalHash(orig)
      setCurrentHash(curr)
    })
    return () => {
      cancelled = true
    }
  }, [currentText])

  const mismatch = Boolean(originalHash && currentHash && originalHash !== currentHash)

  return (
    <Card className="evd-panel">
      <h2>{t('evidenceRepo.tamper.title')}</h2>
      <Alert tone="warning">{t('evidenceRepo.tamper.warning')}</Alert>
      <div className="stack">
        <div>
          <strong>{t('evidenceRepo.tamper.originalLabel')}</strong>
          <div className="evd-hash">{originalHash || '—'}</div>
        </div>
        <div>
          <strong>{t('evidenceRepo.tamper.modifiedLabel')}</strong>
          <div className="evd-hash">{currentHash || '—'}</div>
        </div>
      </div>
      <Alert tone={mismatch ? 'error' : 'success'}>
        {mismatch
          ? t('evidenceRepo.tamper.mismatch')
          : t('evidenceRepo.tamper.match')}
      </Alert>
      <div className="row">
        <Button
          tone="danger"
          disabled={tampered}
          onClick={() => setTampered(true)}
        >
          {t('evidenceRepo.tamper.generate')}
        </Button>
        <Button
          tone="outline"
          disabled={!tampered}
          onClick={() => setTampered(false)}
        >
          {t('evidenceRepo.tamper.reset')}
        </Button>
      </div>
    </Card>
  )
}
