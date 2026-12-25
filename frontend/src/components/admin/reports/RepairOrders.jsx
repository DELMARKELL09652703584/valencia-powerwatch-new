import { useState } from 'react'
import { AlertTriangle, CheckSquare, ChevronDown, ClipboardList, Truck, Users, XCircle } from 'lucide-react'
import { Button } from '../../ui/button'
import { useLanguage } from '../../../lib/i18n'
import { manilaTime } from '../../../lib/incidents'

const control =
  'min-h-10 min-w-0 w-full rounded-xl border border-brand-line bg-white px-2.5 py-2 text-xs text-brand-navy focus:border-brand-blue focus:outline-none'

function Schedule({ value, onChange }) {
  const { t } = useLanguage()
  return (
    <div className="grid min-w-0 gap-2 pt-1 sm:grid-cols-2">
      {['start', 'end'].map(field => (
        <label key={field} className="min-w-0 space-y-1 text-[11px] font-semibold text-brand-muted">
          <span className="block">{field === 'start' ? t('Start (PHT)') : t('End (PHT)')}</span>
          <input
            type="datetime-local"
            className={control}
            value={value[field]}
            onChange={e => onChange({ ...value, [field]: e.target.value })}
          />
        </label>
      ))}
    </div>
  )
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

export function RepairOrders({ report, teams, staff, busy, save }) {
  const { t } = useLanguage()
  const active = (report.orders || []).filter(j => j.state === 'assigned')
  const [selected, setSelected] = useState(() => Object.fromEntries(active.filter(j => j.team_id).map(j => [j.team_id, windowFor(j)])))
  const [selectedStaff, setSelectedStaff] = useState(() => Object.fromEntries(active.filter(j => j.staff_id).map(j => [j.staff_id, windowFor(j)])))
  const entries = Object.entries(selected)
  const staffEntries = Object.entries(selectedStaff)
  const validTimes = entries.every(([, value]) => valid(value))
  const validStaffTimes = staffEntries.every(([, value]) => valid(value))
  const crew = teams.filter(team => team.isDemo === report.isDemo)
  const activeTechs = staff.filter(s => s.is_active !== false)
  const allTechsSelected = activeTechs.length > 0 && activeTechs.every(s => Boolean(selectedStaff[s.id]))
  const unavailable = entries.some(([id]) => !crew.some(team => team.id === id && team.status !== 'offline'))
  const toggleAllTechs = () => {
    if (allTechsSelected) {
      setSelectedStaff({})
      return
    }
    setSelectedStaff(
      Object.fromEntries(
        activeTechs.map(s => [
          s.id,
          selectedStaff[s.id] || windowFor(active.find(j => j.staff_id === s.id)),
        ]),
      ),
    )
  }

  return (
    <div className="space-y-3 rounded-2xl border border-brand-line bg-brand-paper/75 p-4 text-xs text-brand-navy">
      <div className="space-y-1.5 border-b border-brand-line/70 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-navy">
            <ClipboardList size={15} className="text-brand-blue" aria-hidden="true" />
            <span>{t('Repair orders')}</span>
          </h4>
          <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold text-brand-muted ring-1 ring-brand-line">
            {report.id}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-brand-muted">
          {t('Select crews and set a window for each, or leave both times blank for immediate dispatch. Saving replaces open assignments.')}
        </p>
        {report.priority === 'high' && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
            <AlertTriangle size={14} className="shrink-0 text-amber-600" aria-hidden="true" />
            <span>{t('High priority. Consider a supporting crew.')}</span>
          </div>
        )}
      </div>

      <details
        className="group rounded-xl border border-brand-line bg-white p-3"
        open={Boolean(active.some(j => j.team_id) || report.assignedTeamId)}
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-bold text-brand-navy select-none [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2">
            <Truck size={14} className="text-brand-blue" aria-hidden="true" />
            <span>{t('Assign field teams')}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            {entries.length > 0 && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-brand-blue">
                {t('{count} selected', { count: entries.length })}
              </span>
            )}
            <ChevronDown size={15} className="shrink-0 text-brand-muted transition-transform group-open:rotate-180" aria-hidden="true" />
          </span>
        </summary>
        <div className="mt-3 space-y-2.5 border-t border-brand-line/70 pt-3">
          <div className="space-y-2">
            {crew.map(team => {
              const value = selected[team.id]
              const job = active.find(j => j.team_id === team.id)
              const isOffline = team.status === 'offline'
              const readyCount = staff.filter(
                s => s.team_id === team.id && s.is_active && s.notification_preferences?.staff?.onDuty !== false,
              ).length
              return (
                <div
                  key={team.id}
                  className={`space-y-2 rounded-xl border p-2.5 transition-colors ${
                    value
                      ? 'border-brand-blue bg-blue-50/40'
                      : 'border-brand-line bg-brand-paper/40 hover:border-brand-blue/40'
                  }`}
                >
                  <label className={`flex min-h-8 items-center gap-2.5 ${busy || (!value && isOffline) ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 rounded accent-brand-blue"
                      disabled={busy || (!value && isOffline)}
                      checked={Boolean(value)}
                      onChange={() => {
                        const next = { ...selected }
                        if (value) delete next[team.id]
                        else next[team.id] = windowFor(job)
                        setSelected(next)
                      }}
                    />
                    <span className="min-w-0 flex-1 font-bold text-brand-navy">
                      {team.name}{' '}
                      {job && (
                        <span className="ml-1 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-blue">
                          #{job.order_number}
                        </span>
                      )}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        isOffline || readyCount === 0
                          ? 'border-slate-200 bg-slate-100 text-slate-600'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {isOffline
                        ? t('Offline')
                        : t('{ready} on duty · {jobs} jobs', { ready: readyCount, jobs: team.activeJobCount })}
                    </span>
                  </label>
                  {value && <Schedule value={value} onChange={v => setSelected({ ...selected, [team.id]: v })} />}
                </div>
              )
            })}
          </div>

          {!validTimes && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
              {t('Enter both times with the end after the start.')}
            </p>
          )}

          <Button
            type="button"
            className="pw-interactive h-10 rounded-xl bg-brand-blue px-4 text-xs font-bold text-white hover:bg-brand-navy disabled:bg-slate-200 disabled:text-slate-500 cursor-pointer"
            disabled={busy || !entries.length || !validTimes || unavailable}
            onClick={() => save(entries.map(([team_id, v]) => ({ team_id, ...scheduleFields(v) })))}
          >
            {t('Save team assignments')}
          </Button>
        </div>
      </details>

      <details
        className="group rounded-xl border border-brand-line bg-white p-3"
        open={Boolean(active.some(j => j.staff_id) || report.assignedStaffId)}
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-bold text-brand-navy select-none [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2">
            <Users size={14} className="text-brand-blue" aria-hidden="true" />
            <span>{t('Assign technicians instead')}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            {staffEntries.length > 0 && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-brand-blue">
                {t('{count} selected', { count: staffEntries.length })}
              </span>
            )}
            <ChevronDown size={15} className="shrink-0 text-brand-muted transition-transform group-open:rotate-180" aria-hidden="true" />
          </span>
        </summary>
        <div className="mt-3 space-y-2.5 border-t border-brand-line/70 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 text-[11px] text-brand-muted">
              {t('Select one or more technicians and set a window for each, or leave both times blank for immediate dispatch.')}
            </p>
            {activeTechs.length > 0 && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="pw-interactive h-8 rounded-lg border-brand-line bg-brand-paper px-2.5 text-[11px] font-bold text-brand-navy hover:bg-blue-50 cursor-pointer"
                disabled={busy}
                onClick={toggleAllTechs}
              >
                <CheckSquare size={12} aria-hidden="true" />
                {allTechsSelected ? t('Clear selection') : t('Select all')}
              </Button>
            )}
          </div>
          <div className="space-y-2">
            {activeTechs.map(member => {
              const value = selectedStaff[member.id]
              const job = active.find(j => j.staff_id === member.id)
              const label = member.full_name || member.email
              const onDuty = member.notification_preferences?.staff?.onDuty !== false
              return (
                <div
                  key={member.id}
                  className={`space-y-2 rounded-xl border p-2.5 transition-colors ${
                    value
                      ? 'border-brand-blue bg-blue-50/40'
                      : 'border-brand-line bg-brand-paper/40 hover:border-brand-blue/40'
                  }`}
                >
                  <label className="flex min-h-8 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 rounded accent-brand-blue"
                      aria-label={label}
                      disabled={busy}
                      checked={Boolean(value)}
                      onChange={() => {
                        const next = { ...selectedStaff }
                        if (value) delete next[member.id]
                        else next[member.id] = windowFor(job)
                        setSelectedStaff(next)
                      }}
                    />
                    <span className="min-w-0 flex-1 font-semibold break-words text-brand-navy">
                      {label}{' '}
                      {job && (
                        <span className="ml-1 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-blue">
                          #{job.order_number}
                        </span>
                      )}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        onDuty
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {onDuty ? t('On duty') : t('Off duty')}
                    </span>
                  </label>
                  {value && <Schedule value={value} onChange={v => setSelectedStaff({ ...selectedStaff, [member.id]: v })} />}
                </div>
              )
            })}
          </div>
          {!validStaffTimes && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
              {t('Enter both times with the end after the start.')}
            </p>
          )}
          <Button
            type="button"
            className="pw-interactive h-10 rounded-xl bg-brand-blue px-4 text-xs font-bold text-white hover:bg-brand-navy disabled:bg-slate-200 disabled:text-slate-500 cursor-pointer"
            disabled={busy || !staffEntries.length || !validStaffTimes}
            onClick={() => save(staffEntries.map(([staff_id, v]) => ({ staff_id, ...scheduleFields(v) })))}
          >
            {t('Save technician assignments')}
          </Button>
        </div>
      </details>

      {active.length > 0 && (
        <details className="group rounded-xl border border-red-200 bg-red-50/40 p-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-bold text-red-700 select-none [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-1.5">
              <XCircle size={14} aria-hidden="true" />
              <span>{t('Cancel open orders')}</span>
            </span>
            <ChevronDown size={15} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <Button
            className="pw-interactive mt-2.5 h-9 rounded-xl border-red-300 bg-white px-3.5 text-xs font-bold text-red-700 hover:bg-red-50 cursor-pointer"
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => save([])}
          >
            {t('Confirm cancellation')}
          </Button>
        </details>
      )}
    </div>
  )
}

