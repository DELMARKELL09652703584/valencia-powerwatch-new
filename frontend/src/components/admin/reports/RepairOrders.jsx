import { useState } from 'react'
import { Button } from '../../ui/button'
import { useLanguage } from '../../../lib/i18n'
import { manilaTime } from '../../../lib/incidents'

const control = 'min-h-10 min-w-0 w-full rounded-lg border border-brand-line bg-white p-2 text-xs text-brand-navy'

function Schedule({ value, onChange }) {
  const { t } = useLanguage()
  return <div className="grid min-w-0 gap-2 sm:grid-cols-2">
    {['start', 'end'].map(field => <label key={field} className="min-w-0 font-medium text-brand-muted">
      {field === 'start' ? t('Start (PHT)') : t('End (PHT)')}
      <input type="datetime-local" className={control} value={value[field]} onChange={e => onChange({ ...value, [field]: e.target.value })} />
    </label>)}
  </div>
}

function windowFor(job) {
  return { start: manilaTime(job?.starts_at), end: manilaTime(job?.ends_at) }
}

function scheduleFields(value) {
  return {
    starts_at: value.start ? value.start + ':00+08:00' : null,
    ends_at: value.end ? value.end + ':00+08:00' : null,
  }
}

function valid(value) {
  return (!value.start && !value.end) || (value.start && value.end && value.start < value.end)
}

export function RepairOrders({ report, teams, staff, staffId, setStaffId, busy, save }) {
  const { t } = useLanguage()
  const active = (report.orders || []).filter(j => j.state === 'assigned')
  const [selected, setSelected] = useState(() => Object.fromEntries(active.filter(j => j.team_id).map(j => [j.team_id, windowFor(j)])))
  const [direct, setDirect] = useState(() => windowFor(active.find(j => j.staff_id)))
  const entries = Object.entries(selected)
  const validTimes = entries.every(([, value]) => valid(value))
  const crew = teams.filter(team => team.isDemo === report.isDemo)
  const unavailable = entries.some(([id]) => !crew.some(team => team.id === id && team.status !== 'offline'))
  return <div className="space-y-3 rounded-xl border border-brand-line bg-brand-paper p-3 text-xs text-brand-navy">
    <div>
      <h4 className="font-bold">{t('Repair orders')} · {report.id}</h4>
      <p className="mt-1">{report.outageType} · {report.barangay} · {report.pinnedLocation}</p>
      <p className="mt-2 text-brand-muted">{t('Select crews and set a window for each, or leave both times blank for immediate dispatch. Saving replaces open assignments.')}</p>
      {report.priority === 'high' && <p className="mt-2 font-semibold text-amber-800">{t('High priority. Consider a supporting crew.')}</p>}
    </div>
    {crew.map(team => {
      const value = selected[team.id]
      const job = active.find(j => j.team_id === team.id)
      return <div className="space-y-2 rounded-lg bg-white p-2" key={team.id}>
        <label className="flex min-h-9 cursor-pointer items-center gap-2">
          <input type="checkbox" className="size-4 accent-brand-blue" disabled={busy || (!value && team.status === 'offline')}
            checked={Boolean(value)} onChange={() => {
              const next = { ...selected }
              if (value) delete next[team.id]
              else next[team.id] = windowFor(job)
              setSelected(next)
            }} />
          <span className="flex-1 font-semibold">{team.name} {job && '#' + job.order_number}</span>
          <span>{team.status === 'offline' ? t('Offline') : t('{ready} on duty · {jobs} jobs', { ready: staff.filter(s => s.team_id === team.id && s.is_active && s.notification_preferences?.staff?.onDuty !== false).length, jobs: team.activeJobCount })}</span>
        </label>
        {value && <Schedule value={value} onChange={v => setSelected({ ...selected, [team.id]: v })} />}
      </div>
    })}
    {(!validTimes || !valid(direct)) && <p role="alert">{t('Enter both times with the end after the start.')}</p>}
    <Button type="button" disabled={busy || !entries.length || !validTimes || unavailable}
      onClick={() => save(entries.map(([team_id, v]) => ({ team_id, ...scheduleFields(v) })))}>
      {t('Save team assignments')}
    </Button>
    <details className="border-t border-brand-line pt-3" open={Boolean(report.assignedStaffId)}>
      <summary className="cursor-pointer font-bold">{t('Assign an individual instead')}</summary>
      <div className="mt-2 space-y-2">
        <select className={control} aria-label={t('Choose a technician')} value={staffId} onChange={e => setStaffId(e.target.value)}>
          <option value="">{t('Choose a technician')}</option>
          {staff.filter(s => s.is_active !== false).map(s => <option key={s.id} value={s.id}>
            {s.full_name || s.email} · {s.notification_preferences?.staff?.onDuty === false ? t('Off duty') : t('On duty')}
          </option>)}
        </select>
        <Schedule value={direct} onChange={setDirect} />
        <Button type="button" disabled={busy || !staffId || !valid(direct)}
          onClick={() => save([{ staff_id: staffId, ...scheduleFields(direct) }])}>{t('Save individual assignment')}</Button>
      </div>
    </details>
    {active.length > 0 && <details className="border-t border-brand-line pt-3">
      <summary className="cursor-pointer font-bold text-red-700">{t('Cancel open orders')}</summary>
      <Button className="mt-2" type="button" variant="outline" disabled={busy} onClick={() => save([])}>{t('Confirm cancellation')}</Button>
    </details>}
  </div>
}
