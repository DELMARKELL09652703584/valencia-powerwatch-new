import {
  AlertTriangle,
  CheckCircle2,
  HardHat,
  LocateFixed,
  MapPin,
  Navigation,
  Truck,
  X,
} from 'lucide-react'
import { evaluateGpsState } from '../../../lib/gpsStatus'
import { ReportDemoBadge } from '../../resident/reportView'
import {
  formatMapPingAge,
  hasValidLocation,
  STATUS_ORDER,
  statusMeta,
} from './mapUtils'

/** Tabbed right sidebar on the Admin Incident Map listing incident filters/pins and live Field Teams. */
export function AdminMapSidebar({
  sidebarTab,
  setSidebarTab,
  visibleReports,
  mappedTeams,
  statusFilter,
  setStatusFilter,
  counts,
  basemap,
  setBasemap,
  showTeams,
  setShowTeams,
  showBarangays,
  setShowBarangays,
  showReports,
  setShowReports,
  flyTarget,
  setFlyTarget,
  teamMap,
  isLoading,
  loadError,
  reports,
  approximateCount,
  unmappedCount,
  teams,
  activeReportsByTeam,
  trackedTeamId,
  monitoredReportId = null,
  nowMs,
  onTrackTeam,
  onStopTracking,
  onMonitorReport,
}) {
  return (
    <aside className="pw-card pw-fade-up pw-stagger-1 flex max-h-[520px] w-full shrink-0 flex-col overflow-hidden lg:max-h-none lg:min-h-0 lg:w-[350px]">
      <div className="grid grid-cols-2 border-b border-brand-line bg-brand-paper/50 p-1.5 gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setSidebarTab('reports')}
          className={`pw-interactive rounded-lg py-2 text-xs font-bold cursor-pointer ${
            sidebarTab === 'reports'
              ? 'bg-white text-brand-navy shadow-xs border border-brand-line'
              : 'text-brand-muted hover:text-brand-ink'
          }`}
        >
          Reports ({visibleReports.length})
        </button>
        <button
          type="button"
          onClick={() => setSidebarTab('teams')}
          className={`pw-interactive rounded-lg py-2 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            sidebarTab === 'teams'
              ? 'bg-white text-brand-blue shadow-xs border border-brand-line'
              : 'text-brand-muted hover:text-brand-ink'
          }`}
        >
          <Truck className="size-3.5" />
          Field Teams ({mappedTeams.length})
        </button>
      </div>

      {sidebarTab === 'reports' ? (
        <>
          <div className="shrink-0 border-b border-brand-line p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-brand-ink">Incident Reports</h2>
              <span className="rounded-full bg-[#e5e9f6] px-2 py-0.5 text-[11px] font-bold tabular-nums text-brand-blue">
                {visibleReports.length}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {STATUS_ORDER.map((status) => {
                const isOn = statusFilter[status] !== false
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={isOn}
                    onClick={() => setStatusFilter((current) => ({ ...current, [status]: !current[status] }))}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                      isOn
                        ? 'border-brand-line bg-white text-brand-ink'
                        : 'border-transparent bg-brand-paper text-brand-muted opacity-60'
                    }`}
                  >
                    <span className="size-2 rounded-full" style={{ background: statusMeta[status].color }} />
                    {statusMeta[status].label}
                    <span className="tabular-nums text-brand-muted">{counts[status]}</span>
                  </button>
                )
              })}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-brand-paper p-1">
              {[
                { key: 'street', label: 'Street' },
                { key: 'satellite', label: 'Satellite' },
              ].map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setBasemap(option.key)}
                  className={`rounded-md px-2 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    basemap === option.key ? 'bg-white text-brand-navy shadow-xs' : 'text-brand-muted hover:text-brand-ink'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="mt-3 space-y-2">
              <label className="flex items-center gap-2 text-[11px] font-semibold text-brand-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={showTeams}
                  onChange={(event) => setShowTeams(event.target.checked)}
                  className="size-3.5 rounded border-brand-line accent-brand-blue cursor-pointer"
                />
                Show field teams ({mappedTeams.length} active GPS)
              </label>
              <label className="flex items-center gap-2 text-[11px] font-semibold text-brand-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBarangays}
                  onChange={(event) => setShowBarangays(event.target.checked)}
                  className="size-3.5 rounded border-brand-line accent-brand-blue cursor-pointer"
                />
                Show barangay centers
              </label>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
            {visibleReports.map((report) => {
              const meta = statusMeta[report.tone] ?? statusMeta.pending
              const isMonitored = monitoredReportId === report.id
              const isActive = isMonitored || flyTarget?.id === report.id
              const assignedTeam = teamMap[report.assignedTeamId]
              return (
                <div
                  key={report.id}
                  className={`pw-interactive flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 transition-colors ${
                    isActive ? 'bg-[#e5e9f6]' : 'hover:bg-brand-paper'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setFlyTarget({
                        id: report.id,
                        lat: report.position[0],
                        lng: report.position[1],
                      })
                    }
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left cursor-pointer"
                  >
                    <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: meta.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 truncate text-xs font-bold text-brand-ink">
                          <span className="truncate">{report.outageType}</span>
                          {report.isDemo && <ReportDemoBadge label="Demo" />}
                        </span>
                        <span className="shrink-0 text-[10px] font-semibold text-brand-muted">{report.id}</span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-brand-muted">
                        <MapPin className="size-3 shrink-0" aria-hidden="true" />
                        {report.barangay ? `Brgy. ${report.barangay}` : 'Barangay not provided'}
                        {report.approximate ? ' · approximate' : ''}
                      </span>
                      {assignedTeam && (
                        <span className="mt-0.5 flex items-center gap-1 truncate text-[10px] font-semibold text-brand-blue">
                          <Truck className="size-2.5 shrink-0" />
                          {assignedTeam}
                        </span>
                      )}
                      <span className="mt-0.5 block text-[10px] font-medium text-brand-muted">
                        {report.date} · {report.status}
                      </span>
                    </span>
                  </button>
                  {onMonitorReport && (
                    <button
                      type="button"
                      onClick={() => onMonitorReport(report)}
                      title="Route guidance and live monitor on map"
                      aria-label={`Route to ${report.id}`}
                      className={`mt-1 shrink-0 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                        isMonitored
                          ? 'border-[#1d4ed8] bg-[#1d4ed8] text-white'
                          : 'border-brand-line bg-white text-brand-blue hover:bg-brand-tint'
                      }`}
                    >
                      <Navigation className="size-3" aria-hidden="true" />
                      <span>{isMonitored ? 'Active' : 'Route'}</span>
                    </button>
                  )}
                </div>
              )
            })}

            {!isLoading && !loadError && visibleReports.length === 0 && (
              <div className="px-3 py-8 text-center text-xs text-brand-muted">
                {reports.length === 0
                  ? 'No resident reports yet. New reports appear here as soon as they are submitted.'
                  : 'No reports match the selected status filters.'}
              </div>
            )}
          </div>

          {(approximateCount > 0 || unmappedCount > 0) && (
            <div className="shrink-0 border-t border-brand-line p-3 text-[10px] leading-4 text-brand-muted">
              {approximateCount > 0 && (
                <p>{approximateCount} report{approximateCount === 1 ? '' : 's'} had no pin and are plotted at the barangay center.</p>
              )}
              {unmappedCount > 0 && (
                <p>{unmappedCount} report{unmappedCount === 1 ? '' : 's'} could not be placed on the map.</p>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="shrink-0 border-b border-brand-line p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-brand-ink">Field Teams (&quot;Aha na sila&quot;)</h2>
                <p className="text-[11px] text-brand-muted mt-0.5">
                  {mappedTeams.length} of {teams.length} teams transmitting live GPS
                </p>
              </div>
              <a
                href="/admin/teams"
                className="text-[11px] font-bold text-brand-blue hover:underline"
              >
                Manage &rarr;
              </a>
            </div>

            <div className="mt-3 space-y-2">
              <label className="flex items-center gap-2 text-[11px] font-semibold text-brand-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={showTeams}
                  onChange={(event) => setShowTeams(event.target.checked)}
                  className="size-3.5 rounded border-brand-line accent-brand-blue cursor-pointer"
                />
                Show field teams on map
              </label>
              <label className="flex items-center gap-2 text-[11px] font-semibold text-brand-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={showReports}
                  onChange={(event) => setShowReports(event.target.checked)}
                  className="size-3.5 rounded border-brand-line accent-brand-blue cursor-pointer"
                />
                Show incident report pins
              </label>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2">
            {teams.map((team) => {
              const hasGps = hasValidLocation(team)
              const teamJobs = activeReportsByTeam[team.id] || []
              const activeAssignments = teamJobs.length
              const isTracked = trackedTeamId === team.id
              const isActive = isTracked || flyTarget?.id === team.id
              const isDispatched = team.status === 'dispatched'
              const isAvailable = team.status === 'available'

              return (
                <div
                  key={team.id}
                  className={`pw-fade-up rounded-xl border p-3 transition-all duration-150 ${
                    isActive
                      ? 'border-brand-blue bg-[#e5e9f6]/60 shadow-xs'
                      : 'border-brand-line bg-white hover:bg-brand-paper/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-brand-navy flex items-center gap-1.5">
                        <Truck className="size-3.5 text-brand-blue" />
                        {team.name}
                      </h3>
                      {team.vehiclePlate && (
                        <span className="font-mono text-[10px] text-brand-muted mt-0.5 block">
                          Plate: {team.vehiclePlate}
                        </span>
                      )}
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

                  <div className="mt-2 text-[11px] text-brand-muted space-y-0.5">
                    <p className="flex items-center gap-1.5">
                      <HardHat className="size-3 text-amber-600" />
                      <span>Leader: <strong>{team.leaderName || 'None'}</strong> · {team.memberCount} crew</span>
                    </p>
                    {activeAssignments > 0 ? (
                      <p className="flex items-center gap-1.5 text-amber-800 font-semibold">
                        <AlertTriangle className="size-3" />
                        <span>{activeAssignments} active assignment{activeAssignments !== 1 ? 's' : ''}</span>
                      </p>
                    ) : (
                      <p className="flex items-center gap-1.5 text-emerald-700">
                        <CheckCircle2 className="size-3" />
                        <span>Standby / Ready</span>
                      </p>
                    )}
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-brand-line/60 flex items-center justify-between gap-2">
                    {hasGps ? (
                      <>
                        {(() => {
                          const teamGps = evaluateGpsState({
                            hasFix: true,
                            updatedAt: team.lastKnownLocation?.updated_at,
                            accuracy: team.lastKnownLocation?.accuracy,
                            nowMs,
                          })
                          return (
                            <span
                              className={`flex items-center gap-1 text-[10px] font-semibold ${
                                teamGps.state === 'stale' ? 'text-amber-700' : 'text-brand-blue'
                              }`}
                            >
                              <span
                                className={`size-2 rounded-full ${
                                  teamGps.state === 'stale' ? 'bg-amber-500' : 'bg-blue-500 animate-pulse'
                                }`}
                              />
                              {teamGps.state === 'stale'
                                ? `Stale (${formatMapPingAge(team.lastKnownLocation?.updated_at, nowMs)})`
                                : formatMapPingAge(team.lastKnownLocation?.updated_at, nowMs)}
                            </span>
                          )
                        })()}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onTrackTeam(team)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-blue hover:underline cursor-pointer"
                          >
                            <LocateFixed className="size-3" />
                            {isTracked
                              ? activeAssignments > 0
                                ? 'Reframe route'
                                : 'Center truck'
                              : 'Locate on map'}
                          </button>
                          {isTracked && (
                            <button
                              type="button"
                              onClick={onStopTracking}
                              className="inline-flex items-center gap-0.5 rounded-md border border-brand-line bg-white px-1.5 py-0.5 text-[10px] font-bold text-brand-muted hover:text-[#b42318] cursor-pointer"
                            >
                              <X className="size-2.5" />
                              Stop
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <span className="text-[10px] text-brand-muted italic">
                        No GPS ping yet (waiting for crew app)
                      </span>
                    )}
                  </div>
                </div>
              )
            })}

            {!isLoading && teams.length === 0 && (
              <div className="px-3 py-8 text-center text-xs text-brand-muted">
                No field teams registered yet.{' '}
                <a href="/admin/teams" className="text-brand-blue underline font-bold">
                  Create a field team
                </a>
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  )
}
