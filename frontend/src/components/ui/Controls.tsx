import {
  useId,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff, LoaderCircle, Search, X, Upload } from 'lucide-react'

type Action = ComponentProps<'button'> & {
  tone?: 'primary' | 'maroon' | 'outline' | 'ghost' | 'danger'
  loading?: boolean
}
export function LoadingSpinner() {
  const { t } = useTranslation()
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <LoaderCircle className="spin" size={16} />
      {t('loading')}
    </span>
  )
}
export function Button({
  tone = 'primary',
  loading,
  disabled,
  className = '',
  children,
  ...props
}: Action) {
  return (
    <button
      type="button"
      {...props}
      className={'btn ' + tone + ' ' + className}
      disabled={disabled || loading}
      aria-busy={loading}
    >
      {loading ? <LoadingSpinner /> : children}
    </button>
  )
}
export function IconButton({
  label,
  children,
  className = '',
  ...rest
}: Action & { label: string }) {
  return (
    <Button
      tone="ghost"
      {...rest}
      aria-label={label}
      className={'icon-button ' + className}
    >
      {children}
    </Button>
  )
}

type Field = { label: string; hint?: string; error?: string }
function FieldLayout({
  label,
  hint,
  error,
  render,
}: Field & {
  render: (attrs: {
    id: string
    'aria-describedby'?: string
    'aria-invalid': boolean
  }) => ReactNode
}) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {render({
        id,
        'aria-invalid': !!error,
        'aria-describedby': error || hint ? id + '-help' : undefined,
      })}
      {(error || hint) && (
        <small
          id={id + '-help'}
          role={error ? 'alert' : undefined}
          className={error ? 'invalid' : ''}
        >
          {error || hint}
        </small>
      )}
    </div>
  )
}
type TextProps = Field & Omit<ComponentProps<'input'>, 'id'>
export function Input({ label, hint, error, ...props }: TextProps) {
  return (
    <FieldLayout
      {...{ label, hint, error }}
      render={(a) => <input {...props} {...a} />}
    />
  )
}
export function Textarea({
  label,
  hint,
  error,
  ...props
}: Field & ComponentProps<'textarea'>) {
  return (
    <FieldLayout
      {...{ label, hint, error }}
      render={(a) => <textarea rows={3} {...props} {...a} />}
    />
  )
}
export function Select({
  label,
  hint,
  error,
  ...props
}: Field & ComponentProps<'select'>) {
  return (
    <FieldLayout
      {...{ label, hint, error }}
      render={(a) => <select {...props} {...a} />}
    />
  )
}
export function PasswordInput({ label, hint, error, ...props }: TextProps) {
  const [shown, set] = useState(false)
  const { t } = useTranslation()
  return (
    <FieldLayout
      {...{ label, hint, error }}
      render={(a) => (
        <div className="affix">
          <input {...a} {...props} type={shown ? 'text' : 'password'} />
          <IconButton
            disabled={props.disabled}
            label={t(shown ? 'hidePass' : 'showPass')}
            onClick={() => set(!shown)}
          >
            {shown ? <EyeOff /> : <Eye />}
          </IconButton>
        </div>
      )}
    />
  )
}
export function SearchInput({
  label,
  value,
  onValue,
}: {
  label: string
  value: string
  onValue: (s: string) => void
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="affix search">
      <Search />
      <input
        ref={ref}
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onValue(e.target.value)}
      />
      {value && (
        <IconButton
          label={t('clear')}
          onClick={() => {
            onValue('')
            ref.current?.focus()
          }}
        >
          <X />
        </IconButton>
      )}
    </div>
  )
}
type ToggleProps = { label: string; error?: string } & Omit<
  ComponentProps<'input'>,
  'type'
>
export function Checkbox({ label, error, ...props }: ToggleProps) {
  const id = useId()
  return (
    <div>
      <label className="check">
        <input
          {...props}
          type="checkbox"
          aria-invalid={!!error}
          aria-describedby={error ? id : undefined}
        />
        {label}
      </label>
      {error && (
        <small role="alert" className="invalid" id={id}>
          {error}
        </small>
      )}
    </div>
  )
}
export function Switch(props: ToggleProps) {
  return <Checkbox {...props} role="switch" />
}
export function RadioGroup({
  label,
  options,
  value,
  onValue,
  disabled,
}: {
  label: string
  options: { value: string; label: string }[]
  value: string
  onValue: (v: string) => void
  disabled?: boolean
}) {
  const name = useId()
  return (
    <fieldset disabled={disabled}>
      <legend>{label}</legend>
      <div className="row">
        {options.map((o) => (
          <label key={o.value} className="check">
            <input
              type="radio"
              name={name}
              checked={o.value === value}
              onChange={() => onValue(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
export function FileUpload({
  onFile,
}: {
  onFile?: (file: File | null) => void
}) {
  const [file, set] = useState<File | null>(null)
  const ref = useRef<HTMLInputElement>(null)
  const { t } = useTranslation()
  function choose(f: File | null) {
    set(f)
    onFile?.(f)
  }
  return (
    <div className="file-area">
      <input
        type="file"
        hidden
        ref={ref}
        onChange={(e) => choose(e.target.files?.[0] ?? null)}
      />
      <div className="row">
        <Button tone="outline" onClick={() => ref.current?.click()}>
          <Upload />
          {t('selectFile')}
        </Button>
        <span role="status">
          {file
            ? file.name + ' · ' + file.size.toLocaleString() + ' B'
            : t('noFile')}
        </span>
        {file && (
          <IconButton
            label={t('clear')}
            onClick={() => {
              choose(null)
              if (ref.current) ref.current.value = ''
            }}
          >
            <X />
          </IconButton>
        )}
      </div>
      <small>{t('fileHelp')}</small>
    </div>
  )
}
