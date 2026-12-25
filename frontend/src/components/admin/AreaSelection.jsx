import { useLanguage } from '../../lib/i18n'

export function AreaSelection({ value, areas, onChange, locked }) {
  const { t } = useLanguage()
  const selected = (value || '').split(',').map(s => s.trim()).filter(Boolean)
  const options = [...new Set([...selected, ...areas.map(a => a.name)])]
  if (locked) return <p className="text-sm font-semibold">{value}</p>
  return <details className="rounded-xl border border-brand-line bg-white px-3 py-2 text-sm">
    <summary className="cursor-pointer break-words font-medium">{value || t('All barangays')}</summary>
    <fieldset className="mt-2 max-h-48 overflow-y-auto">
      <legend className="text-xs text-brand-muted">{t('Select the affected barangays or leave all unchecked for citywide coverage.')}</legend>
      {options.map(name => <label key={name} className="flex min-h-10 cursor-pointer items-center gap-2">
        <input type="checkbox" className="size-4 accent-brand-blue" checked={selected.includes(name)}
          onChange={e => onChange((e.target.checked ? [...selected, name] : selected.filter(v => v !== name)).join(', '))} />
        {name}
      </label>)}
    </fieldset>
  </details>
}
