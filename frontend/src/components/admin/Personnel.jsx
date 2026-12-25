import { useState } from 'react'
import { ArrowRightLeft, ChevronDown, Users } from 'lucide-react'
import { useLanguage } from '../../lib/i18n'
import { assignStaffToTeam } from '../../lib/teams'
import { Button } from '../ui/button'

export function Personnel({ staff, teams, reload }) {
  const { t } = useLanguage()
  const [selected, setSelected] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  const availableCount = staff.filter(u => u.active && u.onDuty && !u.jobs).length
  const dispatchedCount = staff.filter(u => u.active && u.jobs > 0).length

  async function transfer(user) {
    setBusy(true)
    setError(false)
    try {
      await assignStaffToTeam(user.id, selected[user.id])
      setSelected({})
      reload()
    } catch { setError(true) } finally { setBusy(false) }
  }

  return (
    <details className="group pw-card pw-fade-up overflow-hidden text-sm text-brand-navy">
      <summary className="flex list-none cursor-pointer flex-wrap items-center justify-between gap-3 p-4 transition-colors hover:bg-brand-paper/60">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-blue">
            <Users className="size-4.5" aria-hidden="true" />
          </span>
          <div>
            <span className="block text-sm font-bold text-brand-navy">
              {t('Personnel availability and transfers')} ({staff.length})
            </span>
            <span className="block text-xs text-brand-muted">
              {availableCount} {t('Available')} · {dispatchedCount} {t('Dispatched')}
            </span>
          </div>
        </div>
        <ChevronDown className="size-4 shrink-0 text-brand-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>

      <div className="border-t border-brand-line bg-brand-paper/40 p-4 space-y-3">
        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {t('Could not transfer this technician.')}
          </p>
        )}
        <div className="max-h-96 space-y-2 overflow-auto pr-1">
          {staff.map(user => {
            const original = user.teamId || ''
            const target = selected[user.id] ?? original
            const status = !user.active ? t('Inactive') : !user.onDuty ? t('Off duty') : user.jobs ? t('Dispatched') : t('Available')
            const badgeStyle = !user.active
              ? 'border-slate-200 bg-slate-100 text-slate-600'
              : !user.onDuty
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : user.jobs
                  ? 'border-blue-200 bg-blue-50 text-brand-blue'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'

            return (
              <div
                className="grid items-center gap-3 rounded-xl border border-brand-line bg-white p-3 sm:grid-cols-[1.2fr_1fr_auto]"
                key={user.id}
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-brand-navy">{user.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeStyle}`}>
                      {status}
                    </span>
                    <span className="text-brand-muted">
                      {t('{count} active orders', { count: user.jobs })}
                    </span>
                  </div>
                </div>
                <select
                  aria-label={t('Team for {name}', { name: user.name })}
                  value={target}
                  disabled={busy || !user.active}
                  className="h-10 min-w-0 rounded-xl border border-brand-line bg-white px-3 text-xs font-semibold text-brand-ink focus:border-brand-blue focus:outline-none cursor-pointer"
                  onChange={e => setSelected({ ...selected, [user.id]: e.target.value })}
                >
                  <option value="">{t('Unassigned')}</option>
                  {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
                </select>
                <Button
                  type="button"
                  disabled={busy || original === target}
                  onClick={() => transfer(user)}
                  className="pw-interactive h-10 gap-1.5 rounded-xl bg-brand-blue px-4 text-xs font-bold text-white hover:bg-brand-navy disabled:bg-slate-200 disabled:text-slate-500 cursor-pointer"
                >
                  <ArrowRightLeft className="size-3.5" aria-hidden="true" />
                  <span>{t('Transfer')}</span>
                </Button>
              </div>
            )
          })}
        </div>
      </div>
    </details>
  )
}
