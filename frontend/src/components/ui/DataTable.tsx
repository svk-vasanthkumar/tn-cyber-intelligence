import type { ReactNode } from 'react'
export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="filters">{children}</div>
}
export function DataTable<T>({
  caption,
  rows,
  columns,
  rowKey,
}: {
  caption: string
  rows: T[]
  columns: { label: string; render: (row: T) => ReactNode }[]
  rowKey: (row: T) => string
}) {
  return (
    <div className="table-wrap" role="region" aria-label={caption} tabIndex={0}>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th scope="col" key={c.label}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => (
                <td key={c.label}>{c.render(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
