import { useId, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { IconButton } from './Controls'
export function Breadcrumb({
  items,
}: {
  items: { label: string; href?: string }[]
}) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('breadcrumb')}>
      <ol className="crumbs">
        {items.map((item, i) => (
          <li key={i}>
            {i > 0 && <ChevronRight />}
            {item.href ? (
              item.href.startsWith('/') ? (
                <Link to={item.href}>{item.label}</Link>
              ) : (
                <a href={item.href}>{item.label}</a>
              )
            ) : (
              <span aria-current={i === items.length - 1 ? 'page' : undefined}>
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
export function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: ReactNode
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  )
}
export function Tabs({
  label,
  items,
}: {
  label: string
  items: { label: string; panel: ReactNode }[]
}) {
  const [active, set] = useState(0),
    id = useId()
  return (
    <div>
      <div role="tablist" aria-label={label}>
        {items.map((item, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            id={id + i}
            aria-controls={id + 'panel' + i}
            aria-selected={active === i}
            tabIndex={active === i ? 0 : -1}
            onClick={() => set(i)}
            onKeyDown={(e) => {
              const index = (
                {
                  ArrowLeft: (i + items.length - 1) % items.length,
                  ArrowRight: (i + 1) % items.length,
                  Home: 0,
                  End: items.length - 1,
                } as Record<string, number>
              )[e.key]
              if (index !== undefined) {
                e.preventDefault()
                set(index)
                document.getElementById(id + index)?.focus()
              }
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      {items.map((item, i) => (
        <div
          key={i}
          role="tabpanel"
          tabIndex={0}
          id={id + 'panel' + i}
          aria-labelledby={id + i}
          hidden={active !== i}
        >
          {item.panel}
        </div>
      ))}
    </div>
  )
}
export function Pagination({
  page,
  pages,
  onPage,
}: {
  page: number
  pages: number
  onPage: (p: number) => void
}) {
  const { t } = useTranslation()
  return (
    <nav className="pagination" aria-label={t('pagination')}>
      <IconButton
        label={t('previous')}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft />
      </IconButton>
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
        <button
          type="button"
          key={n}
          aria-current={page === n ? 'page' : undefined}
          onClick={() => onPage(n)}
        >
          {n}
        </button>
      ))}
      <IconButton
        label={t('next')}
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        <ChevronRight />
      </IconButton>
    </nav>
  )
}
