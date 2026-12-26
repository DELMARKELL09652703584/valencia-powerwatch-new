import {
  calculateDurationHours,
  formatDateTime,
} from '../../../lib/formatters'
import {
  ReportDemoBadge,
  ReportPriorityBadge,
  ReportStatusBadge,
} from '../../resident/reportView'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../ui/table'

/** Tabbed ledger tables for Incidents, Barangay Reliability, Staff Workload, and Maintenance Schedules. */
export function AnalyticsDataTables({ activeTab, paginatedItems, staffMap }) {
  return (
    <div className="relative w-full overflow-x-auto">
      {activeTab === 'incidents' && (
        <Table>
          <TableHeader className="bg-brand-paper/80 border-b border-brand-line">
            <TableRow>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted pl-4">
                Reference
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Barangay
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Outage Type
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Priority
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Status
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Reported
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Duration
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted pr-4">
                Assigned Lineman
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-brand-line">
            {paginatedItems.length > 0 ? (
              paginatedItems.map((r) => (
                <TableRow key={r.id || r.reference} className="hover:bg-brand-paper/50">
                  <TableCell className="font-mono font-bold text-brand-blue pl-4">
                    {r.reference || r.id}
                  </TableCell>
                  <TableCell className="font-semibold text-brand-navy">
                    Brgy. {r.barangay}
                    {r.landmark && (
                      <p className="text-[11px] text-brand-muted font-normal truncate max-w-[180px]">
                        {r.landmark}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-brand-ink">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{r.outageType}</span>
                      {r.isDemo && <ReportDemoBadge />}
                    </div>
                  </TableCell>
                  <TableCell>
                    <ReportPriorityBadge priority={r.priority} />
                  </TableCell>
                  <TableCell>
                    <ReportStatusBadge tone={r.tone} status={r.status} />
                  </TableCell>
                  <TableCell className="text-xs text-brand-muted">
                    {formatDateTime(r.createdAt)}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-brand-navy">
                    {calculateDurationHours(r.createdAt, r.resolvedAt)}
                  </TableCell>
                  <TableCell className="text-xs text-brand-muted pr-4">
                    {staffMap[r.assignedStaffId] || (
                      <span className="text-brand-muted">Unassigned</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-xs text-brand-muted">
                  No incident reports matched your filter.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}

      {activeTab === 'barangays' && (
        <Table>
          <TableHeader className="bg-brand-paper/80 border-b border-brand-line">
            <TableRow>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted pl-4">
                Barangay
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Total Reports
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Active (Open)
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Resolved
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Resolution Rate
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted pr-4">
                Primary Failure Mode
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-brand-line">
            {paginatedItems.length > 0 ? (
              paginatedItems.map((b) => (
                <TableRow key={b.barangay} className="hover:bg-brand-paper/50">
                  <TableCell className="font-bold text-brand-navy pl-4">
                    Brgy. {b.barangay}
                  </TableCell>
                  <TableCell className="font-mono font-semibold text-brand-ink">
                    {b.total}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {b.active > 0 ? (
                      <span className="inline-flex rounded-md bg-amber-50 px-2 py-0.5 font-bold text-amber-800 border border-amber-200">
                        {b.active} active
                      </span>
                    ) : (
                      <span className="text-brand-muted">0 active</span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-emerald-700 font-semibold">
                    {b.resolved}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-navy">
                        {b.resolutionRate}%
                      </span>
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-brand-paper border border-brand-line">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${b.resolutionRate}%` }}
                        />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-brand-muted pr-4">
                    {b.primaryCause}
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-xs text-brand-muted">
                  No barangay data matched your filter.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}

      {activeTab === 'staff' && (
        <Table>
          <TableHeader className="bg-brand-paper/80 border-b border-brand-line">
            <TableRow>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted pl-4">
                Staff Member
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Email
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Total Assigned Jobs
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Completed Restorations
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                In Progress
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted pr-4">
                Completion Rate
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-brand-line">
            {paginatedItems.length > 0 ? (
              paginatedItems.map((s) => (
                <TableRow key={s.id} className="hover:bg-brand-paper/50">
                  <TableCell className="font-bold text-brand-navy pl-4">
                    {s.name}
                  </TableCell>
                  <TableCell className="text-xs text-brand-muted font-mono">
                    {s.email}
                  </TableCell>
                  <TableCell className="font-mono font-semibold text-brand-ink">
                    {s.assigned}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-emerald-700 font-semibold">
                    {s.resolved}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-amber-700 font-semibold">
                    {s.inProgress}
                  </TableCell>
                  <TableCell className="pr-4">
                    <span className="font-mono text-xs font-bold text-brand-navy">
                      {s.completionRate}%
                    </span>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-xs text-brand-muted">
                  No staff dispatch records matched your search.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}

      {activeTab === 'schedules' && (
        <Table>
          <TableHeader className="bg-brand-paper/80 border-b border-brand-line">
            <TableRow>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted pl-4">
                Maintenance Title
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Target Barangay
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Scheduled Date
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Time Window
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Type
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-brand-muted pr-4">
                Scope / Description
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-brand-line">
            {paginatedItems.length > 0 ? (
              paginatedItems.map((s) => (
                <TableRow key={s.id} className="hover:bg-brand-paper/50">
                  <TableCell className="font-bold text-brand-navy pl-4">
                    {s.title}
                  </TableCell>
                  <TableCell className="font-semibold text-brand-navy text-xs">
                    {s.barangay ? `Brgy. ${s.barangay}` : 'All Valencia City'}
                  </TableCell>
                  <TableCell className="text-xs text-brand-muted font-mono">
                    {s.date}
                  </TableCell>
                  <TableCell className="text-xs text-brand-ink">
                    {s.startTime && s.endTime ? `${s.startTime} – ${s.endTime}` : 'All day'}
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex rounded-md bg-[#e5e9f6] px-2 py-0.5 text-[10px] font-bold text-brand-blue">
                      {s.type || 'Maintenance'}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs text-brand-muted pr-4 truncate max-w-[240px]">
                    {s.description || 'Routine preventive maintenance'}
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-xs text-brand-muted">
                  No maintenance schedules found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
