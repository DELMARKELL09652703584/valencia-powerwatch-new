import {
  AlertTriangle,
  ChevronRight,
  FileWarning,
  FilterX,
  Flag,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { ReportDemoBadge, ReportPriorityBadge, ReportStatusBadge } from '../../resident/reportView'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Skeleton } from '../../ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../ui/table'

export function ReportsTable({
  isLoading,
  loadError,
  reports,
  visibleReports,
  staffNames,
  teamNames = {},
  hasActiveFilters,
  access,
  detectedClusters = [],
  onReload,
  onClearFilters,
  onOpenReview,
}) {
  return (
    <>
    {isLoading && (
      <div role="status" className="space-y-3 bg-brand-paper/60 p-3 lg:hidden">
        <span className="sr-only">Loading reports…</span>
        {[0, 1, 2].map((index) => (
          <div key={index} className="rounded-2xl border border-brand-line bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-2">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-5 w-44" />
              </div>
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="mt-3 space-y-2">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3.5 w-48" />
            </div>
            <Skeleton className="mt-4 h-11 w-full rounded-xl" />
          </div>
        ))}
      </div>
    )}
    {!isLoading && loadError && <div role="alert" className="p-8 text-center lg:hidden"><p className="text-sm font-bold text-red-700">{loadError}</p><button type="button" onClick={onReload} className="mt-3 min-h-11 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white">Try again</button></div>}
    {!isLoading && !loadError && visibleReports.length === 0 && <div className="p-8 text-center lg:hidden"><FileWarning className="mx-auto size-8 text-brand-blue" aria-hidden="true" /><p className="mt-3 text-sm font-bold text-brand-navy">{reports.length === 0 ? 'No resident reports are visible to this account' : 'No resident reports match your filters'}</p><p className="mt-1 text-xs leading-5 text-brand-muted">{reports.length === 0 ? 'Reports will appear here when they are available.' : 'Try adjusting your search or filters.'}</p>{hasActiveFilters && reports.length > 0 && <button type="button" onClick={onClearFilters} className="mt-3 min-h-11 rounded-xl border border-brand-line px-4 text-sm font-bold text-brand-blue">Clear all filters</button>}</div>}
    {!isLoading && !loadError && visibleReports.length > 0 && (
      <div className="space-y-3 bg-brand-paper/60 p-3 lg:hidden" aria-label="Report list">
        {visibleReports.map((report) => {
          const assigned = report.masterReference || report.teamIds?.map(id => teamNames[id]).filter(Boolean).join(', ') || teamNames[report.assignedTeamId] || report.staffIds?.map(id => staffNames[id]).filter(Boolean).join(', ') || staffNames[report.assignedStaffId] || 'Unassigned'
          const suggestedDuplicate = detectedClusters.some((cluster) => cluster.duplicateIds?.includes(report.id))
          return (
            <article key={report.id} className="pw-fade-up rounded-2xl border border-brand-line bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold text-brand-muted">{report.id}</p>
                  <h3 className="mt-1 break-words text-base font-bold leading-snug text-brand-navy">{report.outageType}</h3>
                </div>
                <ReportStatusBadge tone={report.tone} status={report.status} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <ReportPriorityBadge priority={report.priority} />
                {report.isDemo && <ReportDemoBadge />}
                {report.isDuplicate && <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">Duplicate</Badge>}
                {!report.isDuplicate && suggestedDuplicate && <Badge variant="outline" className="border-amber-300 bg-amber-100 text-amber-900">AI Duplicate</Badge>}
              </div>
              <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-brand-muted">Resident</dt><dd className="break-words font-medium text-brand-ink">{report.residentName || 'Unknown'}</dd>
                <dt className="text-brand-muted">Barangay</dt><dd className="break-words font-medium text-brand-ink">{report.barangay ? `Brgy. ${report.barangay}` : '—'}</dd>
                <dt className="text-brand-muted">Noticed</dt><dd className="font-medium text-brand-ink">{report.startedTime || report.date || '—'}</dd>
                <dt className="text-brand-muted">Assigned</dt><dd className="break-words font-medium text-brand-ink">{assigned}</dd>
              </dl>
              <Button type="button" onClick={() => onOpenReview(report)} className="mt-4 min-h-11 w-full gap-1 rounded-xl bg-brand-blue font-bold text-white hover:bg-brand-navy">
                Review <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </article>
          )
        })}
      </div>
    )}
    <div className="hidden lg:block">
    <Table>
      <TableHeader className="[&_tr]:border-brand-line">
        <TableRow className="border-brand-line bg-brand-paper/90 hover:bg-brand-paper/90">
          <TableHead className="h-10 pl-4 pr-2 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            Report ID
          </TableHead>
          <TableHead className="h-10 px-2.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            Report
          </TableHead>
          <TableHead className="h-10 px-2.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            Priority
          </TableHead>
          <TableHead className="h-10 px-2.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            Resident
          </TableHead>
          <TableHead className="h-10 px-2.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            Barangay
          </TableHead>
          <TableHead className="h-10 px-2.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            Noticed
          </TableHead>
          <TableHead className="h-10 px-2.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            Status
          </TableHead>
          <TableHead className="hidden h-10 px-2.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted md:table-cell">
            Assigned Crew
          </TableHead>
          <TableHead className="h-10 pl-2 pr-4 text-right text-[11px] font-bold uppercase tracking-wider text-brand-muted">
            Action
          </TableHead>
        </TableRow>
      </TableHeader>

      <TableBody>
        {isLoading &&
          Array.from({ length: 5 }).map((_, index) => (
            <TableRow key={`skeleton-${index}`} className="hover:bg-transparent">
              <TableCell colSpan={9} className="px-5 py-3.5">
                <div className="flex items-center justify-between gap-4">
                  <Skeleton className="h-4 w-28 bg-slate-200" />
                  <Skeleton className="h-4 w-36 bg-slate-100" />
                  <Skeleton className="h-5 w-16 rounded-full bg-slate-200" />
                  <Skeleton className="h-4 w-24 bg-slate-100" />
                  <Skeleton className="h-4 w-24 bg-slate-100" />
                  <Skeleton className="h-6 w-20 rounded-full bg-slate-200" />
                  <Skeleton className="h-8 w-20 rounded-lg bg-slate-100" />
                </div>
              </TableCell>
            </TableRow>
          ))}

        {!isLoading && loadError && (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={9} className="py-12 text-center">
              <div className="mx-auto flex max-w-md flex-col items-center">
                <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-red-50 text-[#b42318]">
                  <AlertTriangle className="size-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-[#b42318]">{loadError}</p>
                <Button
                  type="button"
                  onClick={onReload}
                  className="mt-3 h-9 gap-1.5 rounded-lg bg-brand-blue px-4 text-xs font-bold text-white hover:bg-brand-navy cursor-pointer"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  Try again
                </Button>
              </div>
            </TableCell>
          </TableRow>
        )}

        {!isLoading && !loadError && visibleReports.length === 0 && (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={9} className="px-5 py-14 text-center">
              <div className="mx-auto flex max-w-md flex-col items-center">
                <div className="mb-3.5 grid size-14 place-items-center rounded-2xl bg-[#e5e9f6] text-brand-blue">
                  <FileWarning className="size-7" aria-hidden="true" />
                </div>
                <p className="text-base font-bold text-brand-navy">
                  {reports.length === 0
                    ? 'No resident reports are visible to this account'
                    : 'No resident reports match your filters'}
                </p>
                <p className="mt-1 text-xs leading-5 text-brand-muted">
                  {reports.length === 0
                    ? 'Once residents submit power interruption reports, they will appear here for verification and dispatch.'
                    : 'Try adjusting your search keywords, barangay filter, or selected status tab.'}
                </p>

                {hasActiveFilters && reports.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onClearFilters}
                    className="mt-4 h-9 gap-1.5 rounded-lg border-brand-line bg-white px-4 text-xs font-bold text-brand-navy hover:bg-brand-paper cursor-pointer"
                  >
                    <FilterX className="size-3.5 text-brand-blue" aria-hidden="true" />
                    Clear all filters
                  </Button>
                )}

                {reports.length === 0 && access && (
                  <p className="mx-auto mt-3 max-w-md rounded-xl border border-brand-line bg-brand-paper/60 p-3 text-xs leading-5 text-brand-muted">
                    {!access.signedIn ? (
                      <>
                        You are not signed in, so Supabase hides every report.{' '}
                        <a
                          className="font-bold text-brand-blue underline underline-offset-4"
                          href="/admin/login"
                        >
                          Sign in as an administrator
                        </a>
                        .
                      </>
                    ) : access.role !== 'admin' ? (
                      <>
                        This account does not have administrator access. Contact your system administrator to check your permissions.
                      </>
                    ) : (
                      <>
                        No reports were returned. If you expect to see reports, contact your system administrator to check access.
                      </>
                    )}
                  </p>
                )}
              </div>
            </TableCell>
          </TableRow>
        )}

        {!isLoading &&
          !loadError &&
          visibleReports.map((report) => {
            const assignedName = report.staffIds?.length
              ? report.staffIds.map((id) => staffNames[id]).filter(Boolean).join(', ')
              : staffNames[report.assignedStaffId]
            const rowStageKey = String(report.tone ?? 'submitted').toLowerCase()

            return (
              <TableRow
                key={report.id}
                onClick={() => onOpenReview(report)}
                className="group border-brand-line/70 transition-colors hover:bg-slate-50/90 cursor-pointer"
              >
                <TableCell className="py-3 pl-4 pr-2 font-mono text-xs font-semibold tabular-nums text-brand-navy">
                  {report.id}
                </TableCell>

                <TableCell className="px-2.5 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="max-w-[20ch] truncate text-sm font-semibold text-brand-navy transition-colors group-hover:text-brand-blue" title={report.outageType}>
                      {report.outageType}
                    </p>
                    {report.isDemo && <ReportDemoBadge />}
                    {report.isDuplicate ? (
                      <Badge
                        variant="outline"
                        className="h-auto gap-1 rounded-full border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800"
                      >
                        <Flag className="size-2.5" aria-hidden="true" />
                        Duplicate
                      </Badge>
                    ) : detectedClusters.some((c) => c.duplicateIds?.includes(report.id)) ? (
                      <Badge
                        variant="outline"
                        className="pw-fade-up h-auto gap-1 rounded-full border-amber-300 bg-amber-100/90 px-2 py-0.5 text-[10px] font-bold text-amber-900"
                        title="AI detected this report as a potential duplicate"
                      >
                        <Sparkles className="size-2.5 text-amber-700" aria-hidden="true" />
                        AI Duplicate
                      </Badge>
                    ) : null}
                  </div>
                </TableCell>

                <TableCell className="px-2.5">
                  <ReportPriorityBadge priority={report.priority} />
                </TableCell>

                <TableCell className="px-2.5 text-[13px] font-medium text-brand-ink">
                  <span
                    className="block max-w-[15ch] truncate"
                    title={report.residentName || undefined}
                  >
                    {report.residentName || 'Unknown'}
                  </span>
                </TableCell>

                <TableCell className="px-2.5 text-[13px] font-semibold text-brand-ink">
                  {report.barangay ? `Brgy. ${report.barangay}` : '—'}
                </TableCell>

                <TableCell className="px-2.5 text-xs font-medium whitespace-nowrap tabular-nums text-brand-muted">
                  {report.startedTime || report.date || '—'}
                </TableCell>

                <TableCell className="px-2.5">
                  <ReportStatusBadge tone={report.tone} status={report.status} />
                </TableCell>

                <TableCell className="hidden px-2.5 md:table-cell">
                  {report.masterReference || report.teamIds?.length > 1 ? (
                    <span className="text-xs font-semibold text-brand-blue">{report.masterReference || report.teamIds.map(id => teamNames[id]).join(', ')}</span>
                  ) : report.assignedTeamId && teamNames[report.assignedTeamId] ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800"
                      title={teamNames[report.assignedTeamId]}
                    >
                      {teamNames[report.assignedTeamId]}
                    </span>
                  ) : assignedName ? (
                    <span className="block max-w-[15ch] truncate text-[13px] font-semibold text-brand-ink" title={assignedName}>
                      {assignedName}
                    </span>
                  ) : rowStageKey === 'verified' ? (
                    <Badge
                      variant="outline"
                      className="h-auto rounded-full border-amber-300/80 bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900"
                    >
                      Needs dispatch
                    </Badge>
                  ) : (
                    <span className="text-xs font-medium text-brand-muted">
                      Unassigned
                    </span>
                  )}
                </TableCell>

                <TableCell
                  className="pl-2 pr-4 text-right"
                  onClick={(event) => event.stopPropagation()}
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenReview(report)}
                    className="h-8 gap-1 rounded-lg border-brand-line bg-white px-2.5 text-xs font-semibold text-brand-navy shadow-2xs hover:border-brand-blue hover:bg-brand-tint hover:text-brand-blue cursor-pointer"
                  >
                    <span>Review</span>
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            )
          })}
      </TableBody>
    </Table>
    </div>
    </>
  )
}
