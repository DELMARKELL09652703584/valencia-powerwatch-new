import { useEffect, useState } from 'react'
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
  return <section className="pw-card mb-4 p-4 text-sm text-brand-navy">
    <label className="flex min-h-10 cursor-pointer items-center gap-2 font-bold">
      <input type="checkbox" role="switch" className="size-5 accent-brand-blue" checked={enabled} disabled={busy} onChange={toggle} />
      {t('Automatically publish incident updates')}
    </label>
    <p className="text-xs text-brand-muted">{enabled
      ? t('New updates publish the verified area and stage only. Existing drafts still need review.')
      : t('An administrator reviews each new draft before publication.')}</p>
    {failed && <p role="alert">{t('Review unavailable. Refresh and retry.')}</p>}
  </section>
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

  if (failed) return <p role="alert">{t('Review unavailable. Refresh and retry.')}</p>
  if (!drafts.length) return null
  return <section className="pw-card mb-5 p-4 text-brand-navy">
    <h2 className="text-sm font-bold">{t('Advisories awaiting approval')} ({drafts.length})</h2>
    <div className="mt-2 max-h-80 overflow-auto">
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
        return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-line py-3 text-xs" key={row.id}>
          <div><strong>{row.reference}</strong><p>{body}</p></div>
          <div className="flex gap-2">
            <Button type="button" onClick={() => openDraft(row.id, { title, body, barangay: row.barangay, category: row.stage === 'resolved' ? 'restoration' : 'advisory' })}>{t('Review draft')}</Button>
            <Button type="button" variant="outline" onClick={() => dismiss(row.id)}>{t('Dismiss')}</Button>
          </div>
        </div>
      })}
    </div>
  </section>
}
