import { useState } from 'react'
import { ChevronDown, Flag, History } from 'lucide-react'
import { useLanguage } from '../../lib/i18n'
import { supabase } from '../../lib/supabase'
import { Button } from '../ui/button'

export function ResidentReview({ resident, reload }) {
  const { t, locale } = useLanguage()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const flagged = resident.reviews[0]?.flagged

  async function save() {
    setBusy(true)
    const { error } = await supabase.from('resident_reviews').insert({
      resident_id: resident.id, flagged: !flagged, reason: reason.trim(),
    })
    setFailed(Boolean(error))
    setBusy(false)
    if (!error) reload()
  }

  return (
    <details className="group mt-2 max-w-72 whitespace-normal text-xs">
      <summary
        className={`inline-flex list-none cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold transition-colors ${
          flagged
            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            : 'border-brand-line bg-brand-paper text-brand-blue hover:bg-brand-tint/60'
        }`}
      >
        {flagged ? (
          <Flag className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <History className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{flagged ? t('Flagged for review') : t('Review history')} ({resident.reviews.length})</span>
        <ChevronDown className="size-3.5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>

      <div className="mt-2 space-y-2.5 rounded-xl border border-brand-line bg-brand-paper/60 p-3">
        {resident.reviews.length > 0 && (
          <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
            {resident.reviews.map(row => (
              <li key={row.id} className="break-words rounded-lg border border-brand-line/70 bg-white p-2">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold">
                  <span className={row.flagged ? 'text-amber-800' : 'text-emerald-700'}>
                    {row.flagged ? t('Flagged for review') : t('Flag cleared')}
                  </span>
                  <span className="tabular-nums text-brand-muted">
                    {new Date(row.created_at).toLocaleDateString(locale)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-4 text-brand-ink">{row.reason}</p>
              </li>
            ))}
          </ul>
        )}

        <label className="block space-y-1 text-[11px] font-bold text-brand-navy">
          <span>{t('Reason for review decision')}</span>
          <textarea
            maxLength={500}
            className="min-h-16 w-full rounded-lg border border-brand-line bg-white p-2 text-xs font-normal text-brand-ink placeholder:text-brand-muted focus:border-brand-blue focus:outline-none"
            value={reason}
            onChange={e => setReason(e.target.value)}
          />
        </label>

        {failed && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700">
            {t('Review unavailable. Refresh and retry.')}
          </p>
        )}

        <Button
          type="button"
          size="sm"
          disabled={busy || !reason.trim()}
          onClick={save}
          className={`pw-interactive h-8 w-full rounded-lg text-xs font-bold text-white cursor-pointer ${
            flagged ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'
          }`}
        >
          {flagged ? t('Clear flag') : t('Flag for review')}
        </Button>
      </div>
    </details>
  )
}
