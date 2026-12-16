import { CheckCircle2, CloudUpload, RefreshCw, TriangleAlert, WifiOff, X } from 'lucide-react'
import { useEffect } from 'react'
import { useLanguage } from '../../lib/i18n'
import { useOfflineQueue } from '../../hooks/useOfflineQueue'
import {
  clearRecentlySyncedBanner,
  dismissOutboxItem,
} from '../../lib/offlineQueue'
import { syncPendingOfflineActions } from '../../lib/reports'

export function OfflineSyncBanner({ compact = false, className = '' } = {}) {
  const { t } = useLanguage()
  const { isOnline, isSyncing, items, pendingCount, failedCount, lastSyncedCount, lastSyncedReferences } = useOfflineQueue()

  useEffect(() => {
    if (!lastSyncedCount || pendingCount > 0 || failedCount > 0) return undefined
    const timer = setTimeout(() => clearRecentlySyncedBanner(), 9000)
    return () => clearTimeout(timer)
  }, [lastSyncedCount, pendingCount, failedCount])

  if (isOnline && pendingCount === 0 && failedCount === 0 && lastSyncedCount === 0) {
    return null
  }

  const firstFailed = items.find((item) => item.status === 'failed')
  const syncedRefList = (lastSyncedReferences ?? [])
    .map((entry) => entry.reference)
    .filter(Boolean)
    .join(', ')

  let toneClasses = 'border-amber-200 bg-amber-50 text-amber-950'
  let Icon = WifiOff
  let headline = t('Offline mode')
  let detail =
    pendingCount > 0
      ? pendingCount === 1
        ? t('{count} update saved on this device and queued to upload automatically.', { count: pendingCount })
        : t('{count} updates saved on this device and queued to upload automatically.', { count: pendingCount })
      : t('Reports and field updates are saved on this device and will upload automatically when signal returns.')

  if (isOnline && isSyncing) {
    toneClasses = 'border-brand-blue/25 bg-[#eef3ff] text-brand-navy'
    Icon = RefreshCw
    headline = t('Syncing offline updates…')
    detail = t('Uploading {count} saved update(s) from your device outbox.', { count: pendingCount || 1 })
  } else if (failedCount > 0 && isOnline) {
    toneClasses = 'border-[#f3c7c3] bg-[#fef3f2] text-[#912018]'
    Icon = TriangleAlert
    headline = t('{count} offline update needs attention', { count: failedCount })
    detail = firstFailed?.lastError ? t(firstFailed.lastError) : t('Some saved updates could not be synced.')
  } else if (isOnline && pendingCount > 0) {
    toneClasses = 'border-brand-blue/25 bg-[#eef3ff] text-brand-navy'
    Icon = CloudUpload
    headline = t('{count} queued update(s) ready to sync', { count: pendingCount })
    detail = t('Connection is back — syncing your saved updates now.')
  } else if (isOnline && lastSyncedCount > 0) {
    toneClasses = 'border-emerald-200 bg-emerald-50 text-emerald-950'
    Icon = CheckCircle2
    headline = t('Offline updates synced')
    detail = syncedRefList
      ? t('Submitted to the Admin Portal: {references}', { references: syncedRefList })
      : lastSyncedCount === 1
        ? t('{count} saved update uploaded successfully.', { count: lastSyncedCount })
        : t('{count} saved updates uploaded successfully.', { count: lastSyncedCount })
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pw-fade-up min-w-0 rounded-2xl border shadow-xs transition-colors duration-200 ${toneClasses} ${compact ? 'px-3 py-2 text-[11px]' : 'px-3.5 py-2.5 text-xs'} ${className}`}
    >
      <div className="flex min-w-0 items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-start gap-2">
          <Icon className={`mt-0.5 size-4 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <div className="min-w-0 leading-snug">
            <p className="font-extrabold break-words">{headline}</p>
            <p className="mt-0.5 font-medium opacity-90 break-words">{detail}</p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {isOnline && (pendingCount > 0 || failedCount > 0) && !isSyncing && (
            <button
              type="button"
              onClick={() => syncPendingOfflineActions({ includeFailed: failedCount > 0 })}
              className="rounded-xl bg-brand-blue px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-brand-navy cursor-pointer"
            >
              {t('Sync now')}
            </button>
          )}
          {failedCount > 0 && firstFailed && (
            <button
              type="button"
              onClick={() => dismissOutboxItem(firstFailed.id)}
              className="rounded-xl border border-current/25 bg-white/80 px-2.5 py-1.5 text-[11px] font-bold hover:bg-white cursor-pointer"
            >
              {t('Dismiss')}
            </button>
          )}
          {isOnline && pendingCount === 0 && failedCount === 0 && lastSyncedCount > 0 && (
            <button
              type="button"
              onClick={clearRecentlySyncedBanner}
              aria-label={t('Close')}
              className="grid size-6 place-items-center rounded-lg hover:bg-black/5 cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
