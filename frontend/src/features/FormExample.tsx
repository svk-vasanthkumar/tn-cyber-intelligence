import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Section } from '../components/common/Section'
import {
  Input,
  Select,
  Textarea,
  PasswordInput,
  Checkbox,
  RadioGroup,
  Button,
  Switch,
} from '../components/ui/Controls'
import { Alert } from '../components/ui/Display'
export function FormExample({ notify }: { notify: (m: string) => void }) {
  const { t } = useTranslation()
  const [channel, setChannel] = useState('phone')
  const [show, setShow] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [valid, setValid] = useState(false)
  const error = (field: string) =>
    errors[field] ? t(errors[field]) : undefined
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const values = new FormData(form)
    const issues: Record<string, string> = {}
    for (const name of ['reference', 'category', 'password', 'note', 'consent'])
      if (!String(values.get(name) ?? '').trim()) issues[name] = 'required'
    if (!issues.password && String(values.get('password')).length < 8)
      issues.password = 'invalidPass'
    setErrors(issues)
    setValid(!Object.keys(issues).length)
    if (Object.keys(issues).length)
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(),
      )
    else if (show) notify(t('valid'))
  }
  return (
    <Section id="forms">
      <form
        className="stack"
        noValidate
        autoComplete="off"
        onSubmit={submit}
        onChange={(e) => {
          setValid(false)
          const name = e.target.getAttribute('name') ?? ''
          setErrors({ ...errors, [name]: '' })
        }}
        onReset={() => {
          setChannel('phone')
          setShow(true)
          setValid(false)
          setErrors({})
        }}
      >
        <p>{t('formHint')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t('reference')}
            name="reference"
            required
            maxLength={60}
            error={error('reference')}
          />
          <Select
            label={t('category')}
            name="category"
            required
            error={error('category')}
          >
            <option value="">{t('choose')}</option>
            {['phishing', 'payment', 'identity', 'investment'].map((v) => (
              <option key={v} value={v}>
                {t(v)}
              </option>
            ))}
          </Select>
          <PasswordInput
            name="password"
            required
            autoComplete="new-password"
            maxLength={100}
            label={t('password')}
            hint={t('passwordHelp')}
            error={error('password')}
          />
          <RadioGroup
            label={t('channel')}
            value={channel}
            onValue={setChannel}
            options={['phone', 'email'].map((value) => ({
              value,
              label: t(value),
            }))}
          />
        </div>
        <Textarea
          name="note"
          label={t('note')}
          required
          maxLength={1000}
          error={error('note')}
        />
        <Checkbox
          name="consent"
          label={t('consent')}
          required
          error={error('consent')}
        />
        <Switch
          checked={show}
          label={t('notify')}
          onChange={(e) => setShow(e.target.checked)}
        />
        <div className="row">
          <Button type="submit">{t('submit')}</Button>
          <Button type="reset" tone="outline">
            {t('reset')}
          </Button>
        </div>
        {valid && <Alert tone="success">{t('valid')}</Alert>}
      </form>
    </Section>
  )
}
