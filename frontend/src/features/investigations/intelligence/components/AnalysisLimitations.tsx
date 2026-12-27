import { useTranslation } from 'react-i18next'
import { Card } from '../../../../components/ui/Display'

export function AnalysisLimitations({ items }: { items: string[] }) {
  const { t } = useTranslation()
  if (items.length === 0) return null
  return (
    <Card className="spc-panel">
      <h2>{t('specialists.limitationsTitle')}</h2>
      <ul className="spc-limits">
        {items.map((item, idx) => (
          <li key={idx}>{item}</li>
        ))}
      </ul>
    </Card>
  )
}
