import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { sections, type SectionId } from '../../config/sections'
export function Section({
  id,
  children,
  aside,
}: {
  id: SectionId
  children: ReactNode
  aside?: ReactNode
}) {
  const { t } = useTranslation()
  const Icon = sections.find((s) => s[0] === id)![1]
  return (
    <section
      className="section card"
      id={id}
      aria-labelledby={id + '-title'}
      tabIndex={-1}
    >
      <header className="section-heading">
        <h2 id={id + '-title'}>
          <Icon />
          {t(id)}
        </h2>
        {aside}
      </header>
      <div className="section-body">{children}</div>
    </section>
  )
}
