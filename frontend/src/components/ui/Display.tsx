import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CheckCircle2,
  Clock3,
  Info,
  AlertTriangle,
  OctagonAlert,
  ShieldAlert,
  CircleCheck,
  CircleDot,
  Inbox,
  ShieldX,
  AlertCircle,
  type LucideIcon,
} from 'lucide-react'
export function Card({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return <div className={'card ' + className}>{children}</div>
}
export function Divider() {
  return <hr />
}
export function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: ReactNode
  icon: LucideIcon
}) {
  return (
    <Card className="stat">
      <Icon />
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </Card>
  )
}
const icons = {
  pending: Clock3,
  active: CircleDot,
  resolved: CircleCheck,
  low: CheckCircle2,
  medium: Info,
  high: AlertTriangle,
  critical: OctagonAlert,
}
export function StatusBadge({
  status,
}: {
  status: 'pending' | 'active' | 'resolved'
}) {
  return <Badge name={status} />
}
export function RiskBadge({
  risk,
}: {
  risk: 'low' | 'medium' | 'high' | 'critical'
}) {
  return <Badge name={risk} />
}
function Badge({ name }: { name: keyof typeof icons }) {
  const { t } = useTranslation()
  const Icon = icons[name]
  return (
    <span className={'badge ' + name}>
      <Icon />
      {t(name)}
    </span>
  )
}
const alerts = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: ShieldAlert,
  info: Info,
}
export function Alert({
  tone = 'info',
  children,
}: {
  tone?: keyof typeof alerts
  children: ReactNode
}) {
  const Icon = alerts[tone]
  return (
    <div
      className={'alert ' + tone}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <Icon />
      <span>{children}</span>
    </div>
  )
}
export function Skeleton() {
  return (
    <div aria-hidden="true" className="skeleton">
      <span />
      <span />
      <span />
    </div>
  )
}
export function ProgressBar({
  value,
  label,
}: {
  value: number
  label: string
}) {
  const percent = Math.max(0, Math.min(100, value))
  return (
    <label className="progress">
      {label} · {percent}%<progress max={100} value={percent} />
    </label>
  )
}
type StateProps = { title: string; children?: ReactNode }
export function EmptyState({ title, children }: StateProps) {
  return (
    <div className="state">
      <Inbox />
      <strong>{title}</strong>
      {children}
    </div>
  )
}
export function ErrorState({
  title,
  children,
  denied = false,
}: StateProps & { denied?: boolean }) {
  return (
    <div className="state">
      {denied ? <ShieldX /> : <AlertCircle />}
      <strong>{title}</strong>
      {children}
    </div>
  )
}
