import { Focus, LocateFixed, Navigation, Pause, Play, RefreshCw, RotateCcw, X } from 'lucide-react'
import { formatDistance, formatDuration } from '../../lib/routing'

/**
 * Floating route guidance, real-time GPS origin, and simulation card
 * displayed on the Admin Incident Map when monitoring a submitted report.
 */
export default function ReportRouteMonitorCard({
  report,
  originLabel,
  originMode,
  onSelectOriginMode,
  onToggleAdminGps,
  adminGpsActive = false,
  adminGpsError = '',
  liveStaffMatch = null,
  teamsWithGps = [],
  route = null,
  isFetchingRoute = false,
  routeError = '',
  simPlaying = false,
  simProgress = 0,
  simSpeed = 1,
  simState = null,
  onToggleSim,
  onToggleSimSpeed,
  onResetSim,
  onReframe,
  onRetryRoute,
  onClose,
}) {
  if (!report) return null

  return (
    <div
      role="region"
      aria-label={`Route and monitor for ${report.id}`}
      className="pw-fade-up pointer-events-auto absolute bottom-3 left-2 right-2 z-[1050] max-h-[min(45dvh,22rem)] overflow-y-auto overscroll-contain rounded-2xl border border-brand-line bg-white/95 p-3.5 shadow-lg backdrop-blur-md sm:left-auto sm:right-4 sm:bottom-6 sm:w-[355px]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-md bg-blue-50 text-[#1d4ed8]">
              <Navigation className="size-3" aria-hidden="true" />
            </span>
            <h3 className="truncate text-xs font-extrabold text-brand-navy">
              {report.id} · {report.outageType}
            </h3>
          </div>
          <p className="mt-0.5 truncate text-[10px] font-medium text-brand-muted">
            {report.barangay ? `Brgy. ${report.barangay}` : 'Valencia City'}
            {report.pinnedLocation ? ` · ${report.pinnedLocation}` : ''}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onReframe}
            title="Fit route on map"
            className="grid size-7 place-items-center rounded-lg border border-brand-line bg-white text-brand-blue transition-colors hover:bg-[#e5e9f6] cursor-pointer"
          >
            <Focus className="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close route monitor"
            aria-label="Close route monitor"
            className="grid size-7 place-items-center rounded-lg border border-brand-line bg-white text-brand-muted transition-colors hover:bg-red-50 hover:text-[#b42318] cursor-pointer"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-2.5 space-y-2 border-t border-brand-line/80 pt-2.5">
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Route origin"
            value={originMode}
            onChange={(event) => onSelectOriginMode(event.target.value)}
            className="h-8 min-w-0 flex-1 rounded-lg border border-brand-line bg-white px-2 text-[11px] font-semibold text-brand-navy focus:border-[#1d4ed8] focus:outline-none cursor-pointer"
          >
            <option value="auto">
              {liveStaffMatch
                ? `Live GPS: ${liveStaffMatch.staff_name}`
                : 'Auto (Assigned / Operations HQ)'}
            </option>
            <option value="hq">Operations HQ (Valencia City)</option>
            {adminGpsActive && <option value="my_gps">My Live GPS</option>}
            {teamsWithGps.map((team) => (
              <option key={team.id} value={`team:${team.id}`}>
                Team GPS: {team.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onToggleAdminGps}
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-[10px] font-bold cursor-pointer ${
              originMode === 'my_gps'
                ? 'border-[#1d4ed8] bg-[#1d4ed8] text-white'
                : 'border-brand-line bg-white text-brand-blue hover:bg-brand-paper'
            }`}
          >
            <LocateFixed className="size-3" aria-hidden="true" />
            <span>My GPS</span>
          </button>
        </div>

        <p className="truncate text-[10px] text-brand-muted">
          Origin: <strong className="text-brand-navy">{originLabel}</strong>
        </p>

        {adminGpsError && (
          <p className="text-[10px] font-semibold text-amber-800">{adminGpsError}</p>
        )}

        <div className="rounded-xl border border-[#1d4ed8]/20 bg-[#f4f7ff] p-2.5">
          {simState?.arrived ? (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="rounded-full bg-[#d9f9e8] px-2 py-0.5 text-[10px] font-bold text-[#137a48]">
                Simulated arrival at reported pin
              </span>
              <span className="font-bold tabular-nums text-brand-navy">100%</span>
            </div>
          ) : route ? (
            <>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-extrabold text-[#1d4ed8]">
                  <span>{formatDuration(simState?.etaSeconds ?? route.duration)}</span>
                  <span className="text-brand-muted">·</span>
                  <span>{formatDistance(simState?.remainingDistanceMeters ?? route.distance)}</span>
                </div>
                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-brand-navy border border-blue-200/80">
                  {Math.round(simProgress * 100)}%
                </span>
              </div>
              <p className="mt-1 truncate text-[10px] text-brand-muted">
                {simState?.nextStep?.instruction ||
                  (route.alternatives?.length
                    ? `${route.alternatives.length} alt route(s) shown in gray — click to switch`
                    : 'Primary route ready')}
              </p>
            </>
          ) : isFetchingRoute ? (
            <p className="text-[11px] font-semibold text-[#1d4ed8]">Calculating road route…</p>
          ) : routeError ? (
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#b42318]">
              <span className="font-semibold">{routeError}</span>
              <button
                type="button"
                onClick={onRetryRoute}
                className="inline-flex items-center gap-1 font-bold text-[#1d4ed8] hover:underline cursor-pointer"
              >
                <RefreshCw className="size-3" />
                Retry
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-brand-muted">Preparing driving route…</p>
          )}

          {route && (
            <div className="mt-2 flex items-center gap-1.5 border-t border-brand-line/70 pt-2">
              <button
                type="button"
                onClick={onToggleSim}
                className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg bg-[#1d4ed8] px-2.5 text-[11px] font-bold text-white hover:bg-brand-navy cursor-pointer"
              >
                {simPlaying ? (
                  <>
                    <Pause className="size-3" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="size-3 fill-current" aria-hidden="true" />
                    <span>{simProgress > 0 && simProgress < 1 ? 'Resume' : 'Simulate route'}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onToggleSimSpeed}
                className="h-7 rounded-lg border border-brand-line bg-white px-2 text-[10px] font-bold text-brand-navy hover:bg-brand-paper cursor-pointer"
              >
                {simSpeed}x
              </button>
              <button
                type="button"
                onClick={onResetSim}
                disabled={simProgress === 0 && !simPlaying}
                aria-label="Reset route simulation"
                className="grid size-7 place-items-center rounded-lg border border-brand-line bg-white text-brand-muted hover:text-brand-navy disabled:opacity-45 cursor-pointer"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
