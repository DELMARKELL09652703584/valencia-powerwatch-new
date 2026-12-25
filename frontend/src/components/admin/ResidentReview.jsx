import { useState } from 'react'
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
  return <details className="mt-2 max-w-64 whitespace-normal text-xs">
    <summary className={flagged ? 'cursor-pointer font-bold text-amber-800' : 'cursor-pointer font-medium text-brand-blue'}>
      {flagged ? t('Flagged for review') : t('Review history')} ({resident.reviews.length})
    </summary>
    <ul className="max-h-36 overflow-y-auto">
      {resident.reviews.map(row => <li key={row.id} className="break-words border-b border-brand-line py-2">
        {new Date(row.created_at).toLocaleDateString(locale)} · {row.flagged ? t('Flagged for review') : t('Flag cleared')}
        <p>{row.reason}</p>
      </li>)}
    </ul>
    <label className="block pt-2">{t('Reason for review decision')}
      <textarea maxLength={500} className="my-1 w-full rounded border p-2" value={reason} onChange={e => setReason(e.target.value)} />
    </label>
    {failed && <p role="alert">{t('Review unavailable. Refresh and retry.')}</p>}
    <Button type="button" disabled={busy || !reason.trim()} onClick={save}>
      {flagged ? t('Clear flag') : t('Flag for review')}
    </Button>
  </details>
}
