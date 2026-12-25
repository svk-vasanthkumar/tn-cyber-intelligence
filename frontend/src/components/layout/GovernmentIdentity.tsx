import type { ReactNode } from 'react'
import { FlaskConical } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  LanguageSwitcher,
  ThemeSwitcher,
  TextSize,
} from '../common/Preferences'
import { Skyline } from '../../assets/branding/Skyline'
export function GovernmentIdentity({
  emblem,
  compact = false,
  utility,
}: {
  emblem?: ReactNode
  compact?: boolean
  utility?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <header id="top" className={compact ? 'compact-identity' : undefined}>
      {utility ?? (
        <div className="utility">
          <div className="frame">
            <div className="demo">
              <FlaskConical />
              {t('demo')}
            </div>
            <div className="tools">
              <a href="#main">{t('skip')}</a>
              <TextSize />
              <ThemeSwitcher />
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      )}
      <div className="mast">
        <div className="frame">
          <div className="identity">
            {emblem}
            <div>
              <div className="brand">{t('brand')}</div>
              <p>{t('subtitle')}</p>
            </div>
          </div>
          {!compact && <Skyline />}
          <div className="department">
            {t('proposed')}
            <strong>{t('police')}</strong>
          </div>
        </div>
      </div>
    </header>
  )
}
