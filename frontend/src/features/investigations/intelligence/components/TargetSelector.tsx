import { useTranslation } from 'react-i18next'
import { Select } from '../../../../components/ui/Controls'

export function TargetSelector({
  label,
  value,
  options,
  onChange,
}: {
  label?: string
  value: string
  options: Array<{ id: string; label: string }>
  onChange: (next: string) => void
}) {
  const { t } = useTranslation()
  if (options.length <= 1) return null
  return (
    <Select
      label={label ?? t('specialists.targetLabel')}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((opt) => (
        <option key={opt.id} value={opt.id}>
          {opt.label}
        </option>
      ))}
    </Select>
  )
}
