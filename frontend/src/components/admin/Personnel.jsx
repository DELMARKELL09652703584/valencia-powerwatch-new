import { useState } from 'react'
import { useLanguage } from '../../lib/i18n'
import { assignStaffToTeam } from '../../lib/teams'
import { Button } from '../ui/button'

export function Personnel({ staff, teams, reload }) {
  const { t } = useLanguage()
  const [selected, setSelected] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function transfer(user) {
    setBusy(true)
    setError(false)
    try {
      await assignStaffToTeam(user.id, selected[user.id])
      setSelected({})
      reload()
    } catch { setError(true) } finally { setBusy(false) }
  }

  return <details className="pw-card p-4 text-sm text-brand-navy">
    <summary className="cursor-pointer font-bold">{t('Personnel availability and transfers')} ({staff.length})</summary>
    {error && <p role="alert" className="text-red-700">{t('Could not transfer this technician.')}</p>}
    <div className="mt-3 max-h-96 overflow-auto">
      {staff.map(user => {
        const original = user.teamId || ''
        const target = selected[user.id] ?? original
        const status = !user.active ? t('Inactive') : !user.onDuty ? t('Off duty') : user.jobs ? t('Dispatched') : t('Available')
        return <div className="grid items-center gap-2 border-t border-brand-line py-3 sm:grid-cols-[1fr_1fr_auto]" key={user.id}>
          <div>
            <p className="font-semibold">{user.name}</p>
            <span className="text-xs text-brand-muted">{status} · {t('{count} active orders', { count: user.jobs })}</span>
          </div>
          <select aria-label={t('Team for {name}', { name: user.name })} value={target} disabled={busy || !user.active}
            className="min-h-10 min-w-0 rounded-lg border border-brand-line bg-white px-2"
            onChange={e => setSelected({ ...selected, [user.id]: e.target.value })}>
            <option value="">{t('Unassigned')}</option>
            {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
          <Button type="button" disabled={busy || original === target} onClick={() => transfer(user)}>{t('Transfer')}</Button>
        </div>
      })}
    </div>
  </details>
}
