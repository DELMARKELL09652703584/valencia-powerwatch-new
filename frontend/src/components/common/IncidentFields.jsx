import { useLanguage } from '../../lib/i18n'

function symptoms(t) {
  return {
    'no-power': t('No electricity'),
    flickering: t('Flickering lights'),
    'low-voltage': t('Low voltage'),
    sparks: t('Sparks or smoke'),
    'fallen-wire': t('Fallen wire'),
    noise: t('Unusual noise'),
  }
}

export function IssueTags({ value = [], onChange }) {
  const { t } = useLanguage()
  const choices = symptoms(t)
  if (!onChange) return value.length > 0 && <p className="mt-1 text-xs font-medium text-brand-navy">
    {value.map(id => choices[id]).filter(Boolean).join(' · ')}
  </p>
  return <fieldset className="mt-4">
    <legend className="text-xs font-semibold text-brand-navy">{t('Observed symptoms (select all that apply)')}</legend>
    <div className="mt-2 grid grid-cols-2 gap-2">
      {Object.entries(choices).map(([id, label]) => <label key={id} className="pw-interactive flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-brand-line px-2 text-xs has-checked:border-brand-blue has-checked:bg-blue-50">
        <input type="checkbox" checked={value.includes(id)} className="size-4 shrink-0 accent-brand-blue"
          onChange={e => onChange(e.target.checked ? [...value, id] : value.filter(v => v !== id))} />
        {label}
      </label>)}
    </div>
  </fieldset>
}

export function DispatchPacket({ packet }) {
  const { t } = useLanguage()
  if (!packet) return null
  return <div className="min-w-0 basis-full break-words rounded-lg bg-brand-paper p-2 text-xs font-normal text-brand-navy">
    <strong>{t('Dispatch details')}</strong>
    <p>{packet.area} · {packet.location} · {packet.category} · {packet.severity}</p>
    <IssueTags value={packet.issue_tags} />
    {packet.liaison && <p>{t('Barangay liaison')} · {packet.liaison} · {packet.liaison_phone}</p>}
  </div>
}
