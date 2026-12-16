import { ArrowRight, Check, CloudOff, RefreshCw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useOfflineQueue } from '../../hooks/useOfflineQueue'
import { useLanguage } from '../../lib/i18n'
import { OFFLINE_SYNC_COMPLETE_EVENT } from '../../lib/offlineQueue'
import { OfflineSyncBanner } from '../common/OfflineSyncBanner'

export function SubmitReportSuccess({ reportReference, outageType, barangay, isOfflineQueued = false }) {
  const { t } = useLanguage()
  const [liveReference, setLiveReference] = useState(null)
  const { items, isSyncing } = useOfflineQueue()

  const queuedItem = items.find((item) => item.offlineReference === reportReference || item.id === reportReference)
  const isActivelySyncing = Boolean(isOfflineQueued && !liveReference && (queuedItem?.status === 'syncing' || isSyncing))
  const isSyncFailed = Boolean(isOfflineQueued && !liveReference && queuedItem?.status === 'failed')

  useEffect(() => {
    if (!isOfflineQueued) return undefined
    const onSynced = (event) => {
      const synced = event?.detail?.syncedItems?.find(
        (item) => item.kind === 'resident_report' && item.offlineReference === reportReference && item.reference,
      )
      if (synced?.reference) {
        setLiveReference(synced.reference)
      }
    }
    window.addEventListener(OFFLINE_SYNC_COMPLETE_EVENT, onSynced)
    return () => window.removeEventListener(OFFLINE_SYNC_COMPLETE_EVENT, onSynced)
  }, [isOfflineQueued, reportReference])

  const stillPendingOffline = Boolean(isOfflineQueued && !liveReference)
  const activeReference = liveReference || reportReference

  return (
    <div className="min-h-screen bg-brand-paper text-brand-navy flex flex-col justify-between">
      <header className="sticky top-0 z-20 border-b border-brand-line bg-white px-4 py-3.5">
        <div className="mx-auto flex max-w-md items-center justify-between">
          <span className="text-sm font-extrabold text-brand-navy">
            {isActivelySyncing ? t('Syncing Report…') : stillPendingOffline ? t('Saved Offline') : t('Report Submitted')}
          </span>
          <a href="/community" className="text-brand-muted hover:text-brand-muted" aria-label={t('Close')}>
            <X className="size-5" />
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md p-5 flex-1 flex flex-col items-center justify-center text-center">
        <OfflineSyncBanner compact className="mb-5 w-full text-left" />

        <div
          key={isActivelySyncing ? 'syncing' : stillPendingOffline ? 'queued' : 'synced'}
          className={`pw-pop-in relative mb-4 flex size-20 items-center justify-center rounded-full shadow-sm transition-colors duration-200 ${
            isActivelySyncing
              ? 'bg-[#eef3ff] text-brand-blue'
              : stillPendingOffline
                ? 'bg-amber-100 text-amber-800'
                : 'bg-[#dcfce7] text-[#15803d]'
          }`}
        >
          {isActivelySyncing ? (
            <RefreshCw className="size-9 animate-spin stroke-[2.5]" />
          ) : stillPendingOffline ? (
            <CloudOff className="size-9 stroke-[2.5]" />
          ) : (
            <Check className="size-10 stroke-[3]" />
          )}
        </div>

        <span
          className={`pw-fade-up rounded-full px-3 py-1 text-xs font-bold transition-colors duration-200 ${
            stillPendingOffline ? 'bg-amber-100 text-amber-900' : 'bg-brand-tint text-brand-blue'
          }`}
        >
          {stillPendingOffline
            ? t('Queued offline: {reference}', { reference: activeReference })
            : t('Reference: {reference}', { reference: activeReference })}
        </span>

        <h1 className="mt-3 text-2xl font-black text-brand-navy tracking-tight">
          {stillPendingOffline
            ? t('Saved offline on your device')
            : liveReference
              ? t('Synced to the Admin Portal!')
              : t('Thank you for reporting!')}
        </h1>
        <p className="mt-2 text-xs text-brand-muted max-w-xs leading-relaxed">
          {stillPendingOffline
            ? t('Your report in {barangay} is safely stored in your device outbox and will upload automatically when signal returns.', {
                barangay: t('Brgy. {barangay}', { barangay }),
              })
            : t('Your report in {barangay} has been received and queued for dispatch verification.', {
                barangay: t('Brgy. {barangay}', { barangay }),
              })}
        </p>

        <div className="pw-card pw-fade-up mt-6 w-full p-4 text-left space-y-2.5 text-xs">
          <div className="flex justify-between gap-3">
            <span className="text-brand-muted font-medium">{t('Issue')}</span>
            <strong className="text-right text-brand-ink">{outageType}</strong>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-brand-muted font-medium">{t('Barangay')}</span>
            <strong className="text-right text-brand-ink">{barangay}</strong>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-brand-muted font-medium">{t('Status')}</span>
            <span
              className={`font-bold px-2 py-0.5 rounded-md ${
                stillPendingOffline
                  ? 'text-amber-800 bg-amber-50'
                  : liveReference
                    ? 'text-[#137a48] bg-[#d9f9e8]'
                    : 'text-amber-700 bg-amber-50'
              }`}
            >
              {isActivelySyncing
                ? t('Syncing…')
                : isSyncFailed
                  ? t('Sync failed')
                  : stillPendingOffline
                    ? t('Pending sync · Auto-retry')
                    : liveReference
                      ? t('Synced · Submitted')
                      : t('Pending Verification')}
            </span>
          </div>
        </div>

        <div className="mt-8 flex w-full flex-col gap-2.5">
          <a
            href={stillPendingOffline ? '/community/reports' : `/community/reports/${activeReference}`}
            className="pw-interactive flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-blue text-sm font-bold text-white shadow-xs hover:bg-brand-navy"
          >
            {stillPendingOffline ? t('View queued reports') : t('View report status')}
            <ArrowRight className="size-4" />
          </a>
          <a
            href="/community"
            className="pw-interactive flex h-12 w-full items-center justify-center rounded-2xl border border-brand-line bg-white text-sm font-bold text-brand-ink hover:bg-brand-paper"
          >
            {t('Back to home')}
          </a>
        </div>
      </main>
    </div>
  )
}

export default SubmitReportSuccess
