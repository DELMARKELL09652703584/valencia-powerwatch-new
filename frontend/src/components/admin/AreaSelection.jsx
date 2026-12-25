import { ChevronDown, MapPin } from 'lucide-react'
import { useLanguage } from '../../lib/i18n'

export function AreaSelection({ value, areas, onChange, locked }) {
  const { t } = useLanguage()
  const selected = (value || '').split(',').map(s => s.trim()).filter(Boolean)
  const options = [...new Set([...selected, ...areas.map(a => a.name)])]

  if (locked) {
    return (
      <div className="flex min-h-10 items-center gap-2 rounded-xl border border-brand-line bg-brand-paper px-3.5 py-2 text-sm font-semibold text-brand-navy">
        <MapPin className="size-4 shrink-0 text-brand-blue" aria-hidden="true" />
        <span>{value}</span>
      </div>
    )
  }

  return (
    <details className="group rounded-xl border border-brand-line bg-white transition-colors open:border-brand-blue/50">
      <summary className="flex min-h-10 list-none cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-sm font-medium text-brand-navy">
        <span className="flex min-w-0 items-center gap-2">
          <MapPin className="size-4 shrink-0 text-brand-blue" aria-hidden="true" />
          <span className="truncate">{value || t('All barangays')}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {selected.length > 0 && (
            <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[11px] font-bold text-brand-blue">
              {selected.length}
            </span>
          )}
          <ChevronDown className="size-4 text-brand-muted transition-transform group-open:rotate-180" aria-hidden="true" />
        </span>
      </summary>

      <fieldset className="border-t border-brand-line bg-brand-paper/45 p-3">
        <legend className="sr-only">{t('Select affected barangays')}</legend>
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-brand-muted">
            {t('Select the affected barangays or leave all unchecked for citywide coverage.')}
          </span>
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="shrink-0 font-bold text-brand-blue hover:underline cursor-pointer"
            >
              {t('Clear')}
            </button>
          )}
        </div>
        <div className="grid max-h-48 grid-cols-1 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
          {options.map(name => (
            <label
              key={name}
              className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-transparent px-2.5 py-1 text-xs font-medium text-brand-ink transition-colors hover:bg-white has-checked:border-brand-blue/30 has-checked:bg-white has-checked:font-semibold has-checked:text-brand-navy"
            >
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-brand-blue"
                checked={selected.includes(name)}
                onChange={e => onChange((e.target.checked ? [...selected, name] : selected.filter(v => v !== name)).join(', '))}
              />
              <span className="truncate">{name}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </details>
  )
}
