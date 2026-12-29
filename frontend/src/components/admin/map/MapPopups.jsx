import { Navigation, Truck } from 'lucide-react'
import { ReportDemoBadge } from '../../resident/reportView'
import { formatMapPingAge, hasValidLocation, statusMeta } from './mapUtils'

/** Leaflet marker popup displaying incident summary, route trigger, and quick review link. */
export function ReportPopup({ report, teamName, isMonitored = false, onMonitorReport }) {
  const meta = statusMeta[report.tone] ?? statusMeta.submitted

  return (
    <div className="min-w-[205px] space-y-1.5 text-xs text-brand-ink">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-brand-navy">{report.id}</strong>
        <div className="flex items-center gap-1">
          {report.isDemo && <ReportDemoBadge />}
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>{meta.label}</span>
        </div>
      </div>
      <p className="font-bold text-brand-ink">{report.outageType}</p>
      <p className="text-brand-muted">{report.barangay ? `Brgy. ${report.barangay}` : 'Barangay not provided'}</p>
      <p className="text-brand-muted">Reported by {report.residentName || 'Unknown resident'}</p>
      {teamName && (
        <p className="font-semibold text-brand-blue flex items-center gap-1">
          <Truck className="size-3" />
          <span>Assigned: {teamName}</span>
        </p>
      )}
      <p className="text-brand-muted">{report.pinnedLocation || report.landmark || 'No landmark provided'}</p>
      {report.approximate && (
        <p className="font-semibold text-brand-warning">
          No pin captured — plotted at the barangay center.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-brand-line/70">
        {onMonitorReport && (
          <button
            type="button"
            onClick={() => onMonitorReport(report)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#1d4ed8] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-brand-navy cursor-pointer"
          >
            <Navigation className="size-3" aria-hidden="true" />
            <span>{isMonitored ? 'Reframe route' : 'Route & monitor'}</span>
          </button>
        )}
        <a href="/admin/reports" className="font-bold text-brand-blue underline underline-offset-2">
          Review report
        </a>
      </div>
    </div>
  )
}

/** Leaflet marker popup showing field team status, crew strength, active assignments, and route tracking trigger. */
export function TeamPopup({ team, assignedReports = [], nowMs, isTracked = false, onTrackTeam }) {
  const isDispatched = team.status === 'dispatched'
  const isAvailable = team.status === 'available'
  const lastUpdated = team.lastKnownLocation?.updated_at
    ? formatMapPingAge(team.lastKnownLocation.updated_at, nowMs)
    : 'Unknown'
  const hasGps = hasValidLocation(team)

  return (
    <div className="min-w-[220px] max-w-[280px] space-y-2 p-0.5 text-xs text-brand-ink">
      <div className="flex items-center justify-between gap-2 border-b border-brand-line pb-1.5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">Field Team</span>
          <h3 className="text-sm font-extrabold text-brand-navy leading-none">{team.name}</h3>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            isDispatched
              ? 'bg-blue-100 text-blue-800'
              : isAvailable
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          {isDispatched ? 'Dispatched' : isAvailable ? 'Available' : 'Offline'}
        </span>
      </div>

      <div className="space-y-1 text-xs">
        {team.vehiclePlate && (
          <div className="flex items-center justify-between text-brand-muted">
            <span>Vehicle:</span>
            <span className="font-mono font-bold text-brand-navy">{team.vehiclePlate}</span>
          </div>
        )}
        <div className="flex items-center justify-between text-brand-muted">
          <span>Crew Leader:</span>
          <span className="font-semibold text-brand-ink">{team.leaderName || 'Unassigned'}</span>
        </div>
        <div className="flex items-center justify-between text-brand-muted">
          <span>Crew Strength:</span>
          <span className="font-semibold text-brand-ink">{team.memberCount} lineman{team.memberCount !== 1 ? 's' : ''}</span>
        </div>
        <div className="flex items-center justify-between text-brand-muted">
          <span>Live GPS Ping:</span>
          <span className="font-semibold text-brand-blue">{lastUpdated}</span>
        </div>
      </div>

      {assignedReports.length > 0 && (
        <div className="rounded-lg bg-amber-50/80 p-2 border border-amber-200/60">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
            Active Incidents ({assignedReports.length})
          </p>
          <div className="mt-1 space-y-1">
            {assignedReports.slice(0, 2).map((rep) => (
              <a
                key={rep.id}
                href="/admin/reports"
                className="block truncate text-[11px] font-bold text-amber-900 hover:underline"
              >
                {rep.id} · {rep.outageType} ({rep.barangay})
              </a>
            ))}
          </div>
        </div>
      )}

      {hasGps && onTrackTeam && (
        <button
          type="button"
          onClick={() => onTrackTeam(team)}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#24449a] px-2.5 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-brand-navy cursor-pointer"
        >
          <Navigation className="size-3" aria-hidden="true" />
          <span>
            {assignedReports.length > 0
              ? isTracked
                ? 'Reframe blue route'
                : 'Track route on map'
              : 'Center on map'}
          </span>
        </button>
      )}

      <div className="pt-1.5 flex items-center justify-between border-t border-brand-line text-[11px] font-bold">
        <a href="/admin/teams" className="text-brand-blue hover:underline">
          Manage Team &rarr;
        </a>
        <a href="/admin/reports" className="text-brand-navy hover:underline">
          Dispatch Job &rarr;
        </a>
      </div>
    </div>
  )
}
