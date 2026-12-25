import { useEffect, useState } from 'react'
import { CheckCircle2, FileText, Radio, X } from 'lucide-react'
import { useLanguage } from '../../lib/i18n'
import { supabase } from '../../lib/supabase'
import { Button } from '../ui/button'

export function PublishingSetting() {
  const { t } = useLanguage()
  const [enabled, setEnabled] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let active = true
    supabase.from('system_settings').select('value').eq('key', 'auto_publish_incidents').limit(1)
      .then(({ data }) => { if (active && data?.[0]) setEnabled(data[0].value === 'true') })
    return () => { active = false }
  }, [])

  if (enabled === null) return null

  async function toggle() {
    const previous = enabled
    const next = !previous
    setEnabled(next)
    setBusy(true)
    try {
      const { data, error } = await supabase
        .from('system_settings')
        .update({ value: String(next), updated_at: new Date().toISOString() })
        .eq('key', 'auto_publish_incidents')
        .select('value')
        .single()
      if (error || !data) {
        setEnabled(previous)
        setFailed(true)
      } else {
        setEnabled(data.value === 'true')
        setFailed(false)
      }
    } catch {
      setEnabled(previous)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="pw-card pw-fade-up mb-4 p-4 sm:px-5 text-sm text-brand-navy">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-brand-tint text-brand-blue'}`}>
            <Radio className="size-4.5" aria-hidden="true" />
          </span>
          <div>
            <label htmlFor="auto-publish-switch" className="cursor-pointer font-bold text-brand-navy">
              {t('Automatically publish incident updates')}
            </label>
            <p className="mt-0.5 text-xs text-brand-muted">
              {enabled
                ? t('New updates publish the verified area and stage only. Existing drafts still need review.')
                : t('An administrator reviews each new draft before publication.')}
            </p>
          </div>
        </div>

        <label className="relative inline-flex shrink-0 cursor-pointer items-center gap-2 self-end sm:self-center">
          <input
            id="auto-publish-switch"
            type="checkbox"
            role="switch"
            aria-label={t('Automatically publish incident updates')}
            className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0"
            checked={enabled}
            disabled={busy}
            onChange={toggle}
          />
          <span className="pointer-events-none relative inline-flex h-6 w-11 items-center rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-blue peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-blue peer-disabled:opacity-60 after:ml-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-xs after:transition-transform peer-checked:after:translate-x-5" />
          <span className={`pointer-events-none rounded-full px-2 py-0.5 text-[11px] font-bold ${enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
            {enabled ? t('On') : t('Off')}
          </span>
        </label>
      </div>
      {failed && (
        <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
          {t('Review unavailable. Refresh and retry.')}
        </p>
      )}
    </section>
  )
}

export function AdvisoryDrafts({ openDraft }) {
  const { t } = useLanguage()
  const [drafts, setDrafts] = useState([])
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let active = true
    const refresh = async () => {
      const { data, error } = await supabase.from('incident_drafts').select('*').is('reviewed_at', null).order('created_at', { ascending: false })
      if (!active) return
      if (!error) setDrafts(data || [])
      setFailed(Boolean(error && error.code !== 'PGRST205'))
    }
    refresh()
    const timer = setInterval(refresh, 30000)
    return () => { active = false; clearInterval(timer) }
  }, [])

  async function dismiss(id) {
    const { error } = await supabase.rpc('decide_advisory', { p_draft: id, p_publish: false, p_title: '', p_body: '' })
    if (error) setFailed(true)
    else setDrafts(rows => rows.filter(row => row.id !== id))
  }

  if (failed) {
    return (
      <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
        {t('Review unavailable. Refresh and retry.')}
      </p>
    )
  }
  if (!drafts.length) return null

  const stageBadges = {
    verified: { label: t('Verified'), style: 'border-blue-200 bg-blue-50 text-brand-blue' },
    dispatched: { label: t('Dispatched'), style: 'border-indigo-200 bg-indigo-50 text-indigo-700' },
    arrived: { label: t('Arrived'), style: 'border-teal-200 bg-teal-50 text-teal-700' },
    progress: { label: t('Repair in progress'), style: 'border-amber-200 bg-amber-50 text-amber-800' },
    resolved: { label: t('Resolved'), style: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  }

  return (
    <section className="pw-card pw-fade-up mb-5 p-4 sm:p-5 text-brand-navy">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
            <FileText className="size-4.5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-brand-navy">
              {t('Advisories awaiting approval')} ({drafts.length})
            </h2>
            <p className="text-xs text-brand-muted">
              {t('Review prepared public updates before publishing to residents.')}
            </p>
          </div>
        </div>
      </div>

      <div className="max-h-80 space-y-2.5 overflow-auto pr-1">
        {drafts.map(row => {
          const area = { barangay: row.barangay }
          const body = {
            verified: t('A power interruption has been verified in Brgy. {barangay}.', area),
            dispatched: t('A repair crew has been dispatched to Brgy. {barangay}.', area),
            arrived: t('The repair crew has arrived in Brgy. {barangay}.', area),
            progress: t('Repair work is ongoing in Brgy. {barangay}.', area),
            resolved: t('The crew has reported power restoration in Brgy. {barangay}.', area),
          }[row.stage]
          const title = t('Power update for Brgy. {barangay}', area)
          const stageBadge = stageBadges[row.stage] || { label: row.stage, style: 'border-brand-line bg-white text-brand-navy' }

          return (
            <div
              className="flex flex-col gap-3 rounded-xl border border-brand-line bg-brand-paper/55 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              key={row.id}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="font-mono text-xs text-brand-navy">{row.reference}</strong>
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${stageBadge.style}`}>
                    {stageBadge.label}
                  </span>
                </div>
                <p className="leading-relaxed text-brand-ink">{body}</p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  type="button"
                  onClick={() => openDraft(row.id, { title, body, barangay: row.barangay, category: row.stage === 'resolved' ? 'restoration' : 'advisory' })}
                  className="pw-interactive h-9 gap-1.5 rounded-lg bg-brand-blue px-3.5 text-xs font-bold text-white hover:bg-brand-navy cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  <span>{t('Review draft')}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => dismiss(row.id)}
                  className="pw-interactive h-9 gap-1 rounded-lg border-brand-line bg-white px-3 text-xs font-semibold text-brand-muted hover:bg-brand-paper hover:text-brand-navy cursor-pointer"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  <span>{t('Dismiss')}</span>
                </Button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
