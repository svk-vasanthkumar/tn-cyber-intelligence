import {
  cloneElement,
  type ReactElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { X, CheckCircle2 } from 'lucide-react'
import { Button, IconButton } from './Controls'
type Overlay = {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}
export function Modal({
  open,
  title,
  onClose,
  children,
  drawer = false,
}: Overlay & { drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const { t } = useTranslation()
  useEffect(() => {
    const node = ref.current!
    if (open) node.showModal()
    return () => node.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className={drawer ? 'drawer' : ''}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="overlay-body">
        <header>
          <h2 id={id}>{title}</h2>
          <IconButton label={t('close')} onClick={onClose}>
            <X />
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Drawer(props: Overlay) {
  return <Modal {...props} drawer />
}
export function ConfirmDialog({
  confirmLabel,
  onConfirm,
  ...props
}: Overlay & { confirmLabel: string; onConfirm: () => void }) {
  const { t } = useTranslation()
  return (
    <Modal {...props}>
      {props.children}
      <div className="row justify-end">
        <Button tone="outline" onClick={props.onClose}>
          {t('cancel')}
        </Button>
        <Button
          tone="danger"
          onClick={() => {
            props.onClose()
            onConfirm()
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
export function Toast({
  message,
  onClose,
}: {
  message: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(onClose, 5000)
    return () => clearTimeout(timer)
  }, [message, onClose])
  return (
    <div role="status" aria-live="polite">
      {message && (
        <div className="toast">
          <CheckCircle2 />
          {message}
          <IconButton label={t('close')} onClick={onClose}>
            <X />
          </IconButton>
        </div>
      )}
    </div>
  )
}
export function Tooltip({
  text,
  children,
  side,
}: {
  side?: 'right'
  text: string
  children: ReactElement<{ 'aria-describedby'?: string }>
}) {
  const id = useId()
  const [visible, set] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0 })
  const anchor = useRef<HTMLSpanElement>(null)
  function show() {
    if (side && anchor.current) {
      const rect = anchor.current.getBoundingClientRect()
      setPosition({
        top: Math.min(rect.top, window.innerHeight - 75),
        left: rect.right + 8,
      })
    }
    set(true)
  }
  useEffect(() => {
    if (!visible || !side) return
    const dismiss = () => set(false)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    return () => {
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
    }
  }, [visible, side])
  return (
    <span
      ref={anchor}
      className="tooltip"
      onFocus={show}
      onBlur={() => set(false)}
      onMouseEnter={show}
      onMouseLeave={() => set(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') set(false)
      }}
    >
      {cloneElement(children, { 'aria-describedby': visible ? id : undefined })}
      {visible &&
        side &&
        createPortal(
          <span
            className="tooltip-portal"
            role="tooltip"
            id={id}
            style={position}
          >
            {text}
          </span>,
          document.body,
        )}
      {visible && !side && (
        <span role="tooltip" id={id}>
          {text}
        </span>
      )}
    </span>
  )
}
export function DropdownMenu({
  trigger,
  label,
  items,
}: {
  trigger: ReactNode
  label: string
  items: { label: string; action: () => void }[]
}) {
  const [open, set] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = () =>
    Array.from(
      root.current!.querySelectorAll<HTMLButtonElement>('[role=menuitem]'),
    )
  const start = useRef(0)
  useEffect(() => {
    if (open) list().at(start.current)?.focus()
  }, [open])
  function close() {
    set(false)
    button.current?.focus()
  }
  return (
    <div
      className="dropdown"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault()
          close()
          return
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
        e.preventDefault()
        const up = e.key === 'ArrowUp'
        if (!open) {
          start.current = up ? -1 : 0
          set(true)
          return
        }
        const nodes = list(),
          index = nodes.indexOf(document.activeElement as HTMLButtonElement)
        nodes[
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? nodes.length - 1
              : (index + (up ? -1 : 1) + nodes.length) % nodes.length
        ]?.focus()
      }}
    >
      <button
        ref={button}
        className="menu-trigger"
        aria-label={label}
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          start.current = 0
          set(!open)
        }}
      >
        {trigger}
      </button>
      {open && (
        <div role="menu" aria-label={label}>
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              type="button"
              tabIndex={-1}
              onClick={() => {
                close()
                item.action()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
