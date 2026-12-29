import { RefreshCw } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { useLanguage } from '../../lib/i18n'
import {
  applyAppUpdate,
  checkForAppUpdates,
  formatBuildLabel,
  getAppUpdateState,
  subscribeToAppUpdates,
} from '../../lib/appUpdate'

function useAppUpdates() {
  return useSyncExternalStore(subscribeToAppUpdates, getAppUpdateState)
}

export function AppUpdateNotice() {
  const { available } = useAppUpdates()
  const { t } = useLanguage()
  if (!available) return null

  return (
    <div role="status" className="pw-toast fixed inset-x-3 top-3 z-[100] mx-auto max-w-lg rounded-2xl border border-brand-line bg-white p-4 shadow-xl">
      <p className="font-bold text-brand-navy">{t('App update available')}</p>
      <p className="mt-1 text-sm text-brand-muted">{t('Save your work before updating. The app will reload.')}</p>
      <button type="button" onClick={applyAppUpdate} className="pw-interactive mt-3 rounded-xl bg-brand-blue px-4 py-2 text-sm font-bold text-white hover:bg-brand-navy cursor-pointer">
        {t('Update app')}
      </button>
    </div>
  )
}

export function AppUpdateCheck() {
  const { available, checking, message, messageValues, version } = useAppUpdates()
  const { t } = useLanguage()
  const versionLabel = formatBuildLabel(version)

  return (
    <div className="mt-6">
      <button type="button" onClick={available ? applyAppUpdate : checkForAppUpdates} disabled={checking} className="pw-interactive flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-brand-line bg-white px-4 text-sm font-bold text-brand-blue hover:bg-brand-paper disabled:opacity-60 cursor-pointer">
        <RefreshCw className={`size-4 ${checking ? 'animate-spin' : ''}`} />
        {t(available ? 'Update app' : checking ? 'Checking for updates...' : 'Check for app updates')}
      </button>
      {message && (
        <p role="status" className="mt-2 text-center text-xs font-medium text-brand-muted">
          {t(message, messageValues || undefined)}
        </p>
      )}
      {versionLabel && (
        <p className="mt-1.5 text-center text-[11px] font-medium text-brand-muted">
          {t('App version: {version}', { version: versionLabel })}
        </p>
      )}
    </div>
  )
}
