import { PhoneCall, Tag } from 'lucide-react'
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

function formatSlug(value) {
  if (!value) return ''
  return String(value)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

export function IssueTags({ value = [], onChange }) {
  const { t } = useLanguage()
  const choices = symptoms(t)
  if (!onChange) {
    const items = value.map(id => choices[id]).filter(Boolean)
    if (!items.length) return null
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {items.map((label) => (
          <span
            key={label}
            className="inline-flex items-center gap-1 rounded-full border border-brand-blue/20 bg-brand-tint/70 px-2.5 py-0.5 text-[11px] font-semibold text-brand-navy"
          >
            <Tag className="size-3 text-brand-blue" aria-hidden="true" />
            {label}
          </span>
        ))}
      </div>
    )
  }

  return (
    <fieldset className="mt-4">
      <legend className="text-xs font-bold text-brand-navy">
        {t('Observed symptoms (select all that apply)')}
      </legend>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {Object.entries(choices).map(([id, label]) => (
          <label
            key={id}
            className="pw-interactive flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-brand-line bg-white px-3 py-2 text-xs font-medium text-brand-ink transition-colors hover:border-brand-blue/40 has-checked:border-brand-blue has-checked:bg-blue-50/70 has-checked:font-semibold has-checked:text-brand-navy"
          >
            <input
              type="checkbox"
              checked={value.includes(id)}
              className="size-4 shrink-0 accent-brand-blue"
              onChange={e => onChange(e.target.checked ? [...value, id] : value.filter(v => v !== id))}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function DispatchPacket({ packet, compact = false }) {
  const { t } = useLanguage()
  if (!packet) return null
  const categoryLabel = formatSlug(packet.category)
  const severityLabel = formatSlug(packet.severity)

  return (
    <div className="min-w-0 basis-full rounded-xl border border-brand-line/80 bg-brand-paper/75 p-3 text-xs text-brand-navy">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
          {t('Dispatch details')}
        </span>
        {(categoryLabel || severityLabel) && (
          <span className="rounded-full border border-brand-line bg-white px-2.5 py-0.5 text-[11px] font-semibold text-brand-navy">
            {[categoryLabel, severityLabel].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
      {!compact && (packet.area || packet.location) && (
        <p className="mt-1.5 font-medium text-brand-ink break-words">
          {[packet.area ? `Brgy. ${packet.area}` : '', packet.location].filter(Boolean).join(' · ')}
        </p>
      )}
      <IssueTags value={packet.issue_tags} />
      {packet.liaison && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-brand-line/60 pt-2 text-[11px] font-medium text-brand-ink">
          <PhoneCall className="size-3.5 shrink-0 text-brand-blue" aria-hidden="true" />
          <span className="font-semibold text-brand-muted">{t('Barangay liaison')}:</span>
          <span className="font-bold text-brand-navy">{packet.liaison}</span>
          {packet.liaison_phone && (
            <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] text-brand-blue border border-brand-line/70">
              {packet.liaison_phone}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
