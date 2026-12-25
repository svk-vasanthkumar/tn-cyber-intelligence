import { useTranslation } from 'react-i18next'
import { useSection } from '../../hooks/useSection'
import { sections } from '../../config/sections'
import { Fragment } from 'react'
export function SectionIndex() {
  const current = useSection()
  const { t } = useTranslation()
  return (
    <nav className="index card" aria-label={t('sections')}>
      {sections.map(([id, Icon], i) => (
        <Fragment key={id}>
          {(i === 0 || i === 2) && (
            <div className="group-title">
              {t(i === 0 ? 'foundations' : 'components')}
            </div>
          )}
          <a
            href={'#' + id}
            aria-current={current === id ? 'location' : undefined}
          >
            <Icon />
            {t(id)}
          </a>
        </Fragment>
      ))}
    </nav>
  )
}
