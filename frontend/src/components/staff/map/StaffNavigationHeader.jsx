import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ClipboardList,
  Flag,
  Navigation,
  RotateCw,
  Undo2,
} from 'lucide-react'
import { GpsStatusBanner } from '../../common/GpsStatusBanner'
import { OfflineSyncBanner } from '../../common/OfflineSyncBanner'
import { isVerifiedWorkflowStage } from '../../../lib/reports'
import { formatDistance, formatDuration } from '../../../lib/routing'
import { useLanguage } from '../../../lib/i18n'

function ManeuverIcon({ step }) {
  if (!step || step.type === 'arrive') return <Flag className="size-5" />
  if (step.type === 'roundabout' || step.type === 'rotary') return <RotateCw className="size-5" />
  if (step.modifier === 'uturn') return <Undo2 className="size-5" />
  if (step.modifier?.includes('left')) return <ArrowLeft className="size-5" />
  if (step.modifier?.includes('right')) return <ArrowRight className="size-5" />
  return <ArrowUp className="size-5" />
}

function NavEndButton({ onClick, children }) {
  const { t } = useLanguage()
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 shrink-0 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-white/20"
    >
      {children ?? t('End')}
    </button>
  )
}

/** Floating header on the Staff Map: renders live turn-by-turn navigation controls or job filters. */
export function StaffNavigationHeader({
  navTarget,
  navError,
  navRoute,
  nearReportedPin,
  navProgress,
  navPosition,
  retryRoute,
  stopNavigation,
  chooseAlternative,
  staffPosition,
  positionAccuracy,
  positionUpdatedAt,
  gpsErrorState,
  isLocatingGps,
  gpsClockMs,
  shareWithAdmin,
  setShareWithAdmin,
  shareWithResident,
  setShareWithResident,
  sharingStatus,
  setSharingStatus,
  handleConfirmArrival,
  isConfirmingArrival,
  arrivalError,
  activeJob,
  setActiveJob,
  showToast,
  filter,
  setFilter,
  activeCount,
  doneCount,
  isLoading,
  loadError,
  reload,
  visibleJobs,
  unpinnedCount,
  reports,
  toastBanner,
}) {
  const { t } = useLanguage()

  if (navTarget) {
    return (
      <header className="absolute top-0 inset-x-0 z-[500] p-2.5 sm:p-4 pointer-events-none">
        <div className="mx-auto w-full min-w-0 max-w-md space-y-2 pointer-events-auto">
          <div className="max-h-[min(46dvh,26rem)] overflow-y-auto overscroll-contain rounded-2xl border border-brand-navy bg-brand-navy px-3.5 py-3 text-white shadow-[0_8px_25px_rgba(12,26,56,0.3)] sm:px-4 sm:py-3.5">
            {navError && !navRoute ? (
              <>
                <p className="text-xs font-semibold leading-5 text-brand-line">{navError}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={retryRoute}
                    className="h-9 rounded-xl bg-brand-yellow text-xs font-black text-brand-navy transition-colors hover:bg-[#f5c400]"
                  >
                    {t('Try again')}
                  </button>
                  <button
                    type="button"
                    onClick={stopNavigation}
                    className="h-9 rounded-xl border border-white/20 bg-white/10 text-xs font-bold text-white transition-colors hover:bg-white/20"
                  >
                    End
                  </button>
                </div>
              </>
            ) : nearReportedPin ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500 text-white">
                    <Flag className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-black leading-tight">{t('Near the reported pin')}</p>
                    <p className="truncate text-[11px] font-semibold text-brand-line">{navTarget.label}</p>
                  </div>
                </div>
                <NavEndButton onClick={stopNavigation}>{t('Done')}</NavEndButton>
              </div>
            ) : navProgress ? (
              <>
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-yellow text-brand-navy">
                    <ManeuverIcon step={navProgress.step} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-black leading-tight">
                      {navProgress.step?.instruction ?? t('Continue to your destination')}
                    </p>
                    {navProgress.toNext > 0 && (
                      <p className="mt-0.5 text-[11px] font-semibold text-brand-line">
                        {t('in {distance}', { distance: formatDistance(navProgress.toNext) })}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/15 pt-2.5">
                  <p className="min-w-0 truncate text-[11px] font-semibold text-brand-line">
                    {t('{distance} · {duration} left', {
                      distance: formatDistance(navProgress.remaining),
                      duration: formatDuration(navProgress.etaSeconds),
                    })}
                    {navTarget.approximate ? ` · ${t('approximate pin')}` : ''}
                  </p>
                  <NavEndButton onClick={stopNavigation} />
                </div>
                <p className="mt-1 text-[10px] text-brand-line">{t('Estimate only; live traffic is not included.')}</p>
                {navRoute.alternatives?.length > 0 && (
                  <div className="mt-2 flex gap-2 overflow-x-auto">
                    {navRoute.alternatives.map((route, index) => (
                      <button
                        key={`route-${index}`}
                        type="button"
                        onClick={() => chooseAlternative(route)}
                        className="shrink-0 rounded-lg bg-white/15 px-2 py-1.5 text-[10px] font-bold text-white"
                      >
                        {t('Alternative: {distance} · {duration}', {
                          distance: formatDistance(route.distance),
                          duration: formatDuration(route.duration),
                        })}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-xl bg-brand-yellow text-brand-navy">
                    <Navigation className="size-4 animate-pulse" />
                  </span>
                  <p className="text-xs font-semibold">
                    {navPosition ? t('Getting directions…') : t('Finding your location…')}
                  </p>
                </div>
                <NavEndButton onClick={stopNavigation} />
              </div>
            )}
            {navError && navRoute && <p role="alert" className="mt-2 text-xs text-white">{navError}</p>}
            <div className="mt-2.5">
              <GpsStatusBanner
                hasFix={Boolean(staffPosition)}
                accuracy={positionAccuracy}
                updatedAt={positionUpdatedAt}
                errorState={gpsErrorState}
                isLocating={isLocatingGps}
                nowMs={gpsClockMs}
                inverse
                showIdle
                compact
              />
            </div>
            {isVerifiedWorkflowStage(navTarget.job.tone) && (
              <div className="mt-3 border-t border-white/15 pt-3">
                <button
                  type="button"
                  aria-pressed={shareWithAdmin}
                  onClick={() => {
                    setShareWithAdmin((value) => !value)
                    setShareWithResident(false)
                    setSharingStatus('')
                  }}
                  className="min-h-11 w-full rounded-xl border border-white/40 bg-white/10 text-xs font-bold text-white"
                >
                  {t(shareWithAdmin ? 'Stop sharing with admin' : 'Share live location with admin')}
                </button>
                <p className="mt-1.5 text-[10px] text-brand-line">
                  {t('Only admins can view your current location while this page is open. Sharing stops when navigation ends or the job is resolved.')}
                </p>
                {shareWithAdmin && <p role="status" className="mt-1 text-xs text-white">{sharingStatus || t('Waiting for GPS…')}</p>}
                {shareWithAdmin && (
                  <label className="mt-3 flex items-start gap-2 text-xs text-white">
                    <input
                      type="checkbox"
                      checked={shareWithResident}
                      onChange={(event) => setShareWithResident(event.target.checked)}
                      className="mt-0.5"
                    />
                    <span>{t('Also share my location with the person who submitted this report. Their route view sends my location and the report pin to the routing service.')}</span>
                  </label>
                )}
              </div>
            )}
            {navTarget.approximate ? (
              <p className="mt-3 text-[11px] text-brand-line">
                {t('Arrival confirmation needs a reported location pin, not an approximate barangay center.')}
              </p>
            ) : isVerifiedWorkflowStage(navTarget.job.tone) ? (
              <div className="mt-3 border-t border-white/15 pt-3">
                <button
                  type="button"
                  onClick={handleConfirmArrival}
                  disabled={isConfirmingArrival || Boolean(navTarget.job.staffArrivedAt) || navTarget.job.tone === 'arrived'}
                  className="min-h-11 w-full rounded-xl bg-white text-xs font-bold text-brand-navy disabled:opacity-60"
                >
                  {t(
                    navTarget.job.staffArrivedAt || navTarget.job.tone === 'arrived'
                      ? 'Arrival confirmed'
                      : isConfirmingArrival
                        ? 'Checking GPS…'
                        : 'Confirm arrival',
                  )}
                </button>
                <p className="mt-1.5 text-[10px] text-brand-line">{t('Uses a fresh GPS fix. The report is not marked resolved.')}</p>
                {arrivalError && <p role="alert" className="mt-2 text-xs text-white">{arrivalError}</p>}
              </div>
            ) : null}
          </div>
          <OfflineSyncBanner compact />
          {toastBanner}
        </div>
      </header>
    )
  }

  return (
    <header className="absolute top-0 inset-x-0 z-[500] p-2.5 sm:p-4 pointer-events-none">
      <div className="mx-auto w-full min-w-0 max-w-md space-y-2 pointer-events-auto">
        {activeJob && (
          <div className="flex min-w-0 items-center justify-between gap-2 rounded-2xl bg-brand-navy px-3 py-2.5 text-white shadow-[0_8px_25px_rgba(12,26,56,0.3)] border border-brand-navy">
            <div className="flex items-center gap-3 min-w-0">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-yellow text-brand-navy">
                <Navigation className="size-4.5 fill-current rotate-45" />
              </span>
              <div className="min-w-0">
                <h1 className="text-sm font-black leading-tight text-white truncate">
                  {t('To {place}', {
                    place: activeJob.barangay
                      ? t('Brgy. {barangay}', { barangay: activeJob.barangay })
                      : activeJob.location,
                  })}
                </h1>
                <p className="text-[11px] font-semibold text-brand-line truncate">
                  {activeJob.coordinates
                    ? activeJob.pinSource !== 'gps'
                      ? t('Location pin placed manually')
                      : activeJob.coordinates.accuracy
                      ? t('GPS pin · ±{meters} m', { meters: Math.round(activeJob.coordinates.accuracy) })
                      : t('GPS pin captured')
                    : t('{id} · no GPS pin captured', { id: activeJob.id })}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveJob(null)
                showToast(t('Job deselected'))
              }}
              className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              {t('End')}
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={`pw-interactive inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold shadow-sm cursor-pointer ${
              filter === 'all'
                ? 'bg-brand-blue text-white'
                : 'bg-white border border-brand-line text-brand-navy hover:bg-brand-paper'
            }`}
          >
            <ClipboardList className="size-3.5" />
            <span>{t('My jobs')} {activeCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter(filter === 'done' ? 'all' : 'done')}
            aria-pressed={filter === 'done'}
            className={`pw-interactive inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold shadow-sm cursor-pointer ${
              filter === 'done'
                ? 'bg-brand-blue text-white'
                : 'bg-white border border-brand-line text-brand-navy hover:bg-brand-paper'
            }`}
          >
            <Check className="size-3.5" />
            <span>{t('Done')} {doneCount}</span>
          </button>
        </div>
        {(staffPosition || gpsErrorState || isLocatingGps) && (
          <GpsStatusBanner
            hasFix={Boolean(staffPosition)}
            accuracy={positionAccuracy}
            updatedAt={positionUpdatedAt}
            errorState={gpsErrorState}
            isLocating={isLocatingGps}
            nowMs={gpsClockMs}
            compact
          />
        )}
        <OfflineSyncBanner compact />
        {(isLoading || loadError) && (
          <div className="pw-fade-up rounded-2xl border border-brand-line bg-white p-4 text-center shadow-sm">
            {isLoading ? (
              <p className="text-xs font-semibold text-brand-muted">{t('Loading your assigned jobs…')}</p>
            ) : (
              <>
                <p className="text-xs font-bold text-[#b42318]">{t(loadError)}</p>
                <button type="button" onClick={reload} className="mt-1.5 text-xs font-bold text-brand-blue underline underline-offset-4 cursor-pointer">
                  {t('Try again')}
                </button>
              </>
            )}
          </div>
        )}
        {!isLoading && !loadError && visibleJobs.length > 0 && unpinnedCount > 0 && (
          <div className="rounded-2xl bg-white/95 px-4 py-2.5 text-center text-[11px] font-semibold text-brand-muted shadow-sm border border-brand-line">
            {unpinnedCount === 1
              ? t('{count} job has no GPS pin — navigation uses the barangay center.', { count: unpinnedCount })
              : t('{count} jobs have no GPS pin — navigation uses the barangay center.', { count: unpinnedCount })}
          </div>
        )}
        {!isLoading && !loadError && reports.length === 0 && (
          <div className="pw-fade-up rounded-2xl border border-dashed border-brand-line bg-white p-6 text-center text-xs text-brand-muted shadow-sm">
            {t('Nothing assigned to you yet — markers appear here once the administrator assigns jobs.')}
          </div>
        )}
        {toastBanner}
      </div>
    </header>
  )
}
