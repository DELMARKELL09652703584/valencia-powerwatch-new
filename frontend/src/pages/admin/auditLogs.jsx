import {
  Download,
  Eye,
  FileSearch,
  Filter,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import AdminNavbar from '../../components/admin/navbar'
import AdminSidebar from '../../components/admin/sidebar'
import PageHeader from '../../components/common/pageHeader'
import Pagination from '../../components/common/pagination'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Skeleton } from '../../components/ui/skeleton'
import { SidebarInset, SidebarProvider } from '../../components/ui/sidebar'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table'
import { downloadCsv } from '../../lib/adminUsers'
import { loadAuditLogs } from '../../lib/auditLogs'
import { formatDateTime, formatRelativeTime as formatSharedRelativeTime } from '../../lib/formatters'
import { computeFieldDiff, summarizeDiff } from '../../components/admin/auditLogs/auditLogUtils'
import { ActionBadge, AuditLogDetailDialog } from '../../components/admin/auditLogs/AuditLogModals'

const entityOptions = [
  { value: 'All entities', label: 'All Entities' },
  { value: 'reports', label: 'Incident Reports' },
  { value: 'schedules', label: 'Outage Schedules' },
  { value: 'announcements', label: 'Public Announcements' },
  { value: 'barangays', label: 'Barangays' },
  { value: 'users', label: 'Users & Personnel' },
  { value: 'feedback', label: 'Citizen Feedback' },
  { value: 'system_settings', label: 'System Settings' },
  { value: 'role_permissions', label: 'Role Permissions' },
  { value: 'report_categories', label: 'Report Categories' },
]

function formatRelativeTime(dateString) {
  return formatSharedRelativeTime(dateString, { maxDays: 7 })
}

function formatFullDate(value) {
  return formatDateTime(value, { fallback: '' })
}

export default function AdminAuditLogs() {
  const [logs, setLogs] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [entityFilter, setEntityFilter] = useState('All entities')
  const [actionFilter, setActionFilter] = useState('all') // 'all' | 'insert' | 'update' | 'delete'
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // Inspector modal state
  const [selectedLog, setSelectedLog] = useState(null)
  const [modalTab, setModalTab] = useState('diff') // 'diff' | 'raw'
  const [hasCopiedJson, setHasCopiedJson] = useState(false)

  const reload = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  useEffect(() => {
    let active = true

    loadAuditLogs({
      limit: 300,
      entityType: entityFilter === 'All entities' ? '' : entityFilter,
      search,
    })
      .then((rows) => {
        if (active) setLogs(rows)
      })
      .catch(() => {
        if (active) {
          setLogs([])
          setLoadError('We could not load audit logs. Run supabase/audit_log.sql once, then try again.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey, entityFilter, search])

  // Filter logs by action client-side
  const visibleLogs = useMemo(() => {
    if (actionFilter === 'all') return logs
    return logs.filter((log) => String(log.action || '').toLowerCase() === actionFilter.toLowerCase())
  }, [logs, actionFilter])

  const totalPages = Math.max(1, Math.ceil(visibleLogs.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginatedLogs = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return visibleLogs.slice(start, start + pageSize)
  }, [visibleLogs, safePage, pageSize])

  const handleCopyJson = (payload) => {
    if (!payload) return
    navigator.clipboard.writeText(JSON.stringify(payload, null, 2))
    setHasCopiedJson(true)
    setTimeout(() => setHasCopiedJson(false), 2000)
  }

  // Enhanced forensic CSV export
  const exportCsv = () => {
    if (visibleLogs.length === 0) return

    const headers = [
      'Log ID',
      'Timestamp (ISO 8601)',
      'Timestamp (Local PH)',
      'Actor Email',
      'Actor ID',
      'Action Type',
      'Entity Module',
      'Entity ID',
      'Changed Fields',
      'Change Summary',
      'Previous State (JSON)',
      'New State (JSON)',
    ]

    const rows = visibleLogs.map((log) => {
      const diffs = computeFieldDiff(log.metadata, log.action)
      const changedKeys = diffs.map((d) => d.key).join('; ')
      const summaryText = summarizeDiff(log.metadata, log.action)
      const oldJson = log.metadata?.old ? JSON.stringify(log.metadata.old) : ''
      const newJson = log.metadata?.new ? JSON.stringify(log.metadata.new) : ''

      return [
        log.id,
        log.createdAt || '',
        formatFullDate(log.createdAt),
        log.actorEmail || 'System',
        log.actorId || '',
        String(log.action || '').toUpperCase(),
        log.entityType,
        log.entityId || '',
        changedKeys,
        summaryText,
        oldJson,
        newJson,
      ]
    })

    const stamp = new Date().toISOString().slice(0, 10)
    downloadCsv(`valencia-powerwatch-audit-log-${stamp}.csv`, [headers, ...rows])
  }

  const hasActiveFilters = entityFilter !== 'All entities' || actionFilter !== 'all' || search.trim() !== ''

  const clearFilters = () => {
    setEntityFilter('All entities')
    setActionFilter('all')
    setSearch('')
    setPage(1)
  }

  const selectedDiffs = useMemo(() => {
    if (!selectedLog) return []
    return computeFieldDiff(selectedLog.metadata, selectedLog.action)
  }, [selectedLog])

  return (
    <SidebarProvider>
      <AdminSidebar activePath="/admin/audit-logs" />
      <SidebarInset className="min-h-screen bg-brand-paper">
        <AdminNavbar title="Administration" section="Audit logs" />
        <main id="main-content" tabIndex={-1} className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1400px] space-y-6">
            {/* Header with Exact Buttons matching barangay.jsx */}
            <PageHeader
              title="System Audit Logs"
              description="Forensic trail of administrative actions, user role elevations, status overrides, and system configuration updates across Valencia City."
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={reload}
                    disabled={isLoading}
                    className="h-10 gap-2 rounded-lg border border-brand-line bg-white px-3.5 text-xs font-semibold text-brand-navy hover:bg-brand-paper transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`size-4 text-brand-muted ${isLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </Button>

                  <Button
                    type="button"
                    onClick={exportCsv}
                    disabled={isLoading || visibleLogs.length === 0}
                    className="h-10 gap-2 rounded-lg bg-brand-blue hover:bg-brand-navy px-4 font-semibold text-white shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Download className="size-4" />
                    <span>Export CSV ({visibleLogs.length})</span>
                  </Button>
                </div>
              }
            />

            {/* Main Forensic Table Card matching barangay.jsx */}
            <section className="pw-card pw-fade-up pw-stagger-1 overflow-hidden">
              {/* Filter Toolbar matching reports.jsx & barangay.jsx */}
              <div className="border-b border-brand-line p-4 space-y-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  {/* Search Input */}
                  <div className="relative min-w-0 flex-1 lg:max-w-md">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-brand-muted" />
                    <Input
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value)
                        setPage(1)
                      }}
                      placeholder="Search actor email, action, entity ID, or change..."
                      className="h-10 rounded-lg border-brand-line bg-white pl-9 pr-8 text-xs sm:text-sm text-brand-ink placeholder:text-brand-muted focus:border-brand-blue focus:ring-1 focus:ring-brand-blue"
                      aria-label="Search audit records"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('')
                          setPage(1)
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-brand-muted hover:text-brand-navy cursor-pointer p-0.5 rounded"
                        aria-label="Clear search"
                      >
                        <X className="size-4" />
                      </button>
                    )}
                  </div>

                  {/* Entity Dropdown Filter */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-brand-muted">
                      <Filter className="size-3.5" />
                      <span>Entity:</span>
                    </div>
                    <select
                      value={entityFilter}
                      onChange={(event) => {
                        setEntityFilter(event.target.value)
                        setPage(1)
                      }}
                      aria-label="Filter by entity"
                      className="h-10 rounded-lg border border-brand-line bg-white px-3 text-xs sm:text-sm font-semibold text-brand-navy outline-none focus:border-brand-blue focus:ring-1 focus:ring-brand-blue cursor-pointer"
                    >
                      {entityOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="h-10 px-3 text-xs font-semibold text-brand-blue hover:text-brand-navy underline underline-offset-4 cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                </div>

                {/* Action Filter Tabs (All, INSERT, UPDATE, DELETE) */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-xs font-medium text-brand-muted mr-1">Action:</span>
                  {[
                    { id: 'all', label: 'All Actions' },
                    { id: 'insert', label: 'INSERT (New)' },
                    { id: 'update', label: 'UPDATE (Modified)' },
                    { id: 'delete', label: 'DELETE (Removed)' },
                  ].map((tab) => {
                    const isActive = actionFilter === tab.id
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActionFilter(tab.id)
                          setPage(1)
                        }}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-brand-navy text-white shadow-xs'
                            : 'border border-brand-line bg-brand-paper/50 text-brand-muted hover:bg-white hover:text-brand-navy'
                        }`}
                      >
                        {tab.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Table Data States */}
              {isLoading ? (
                <div role="status" className="space-y-3 p-5">
                  <span className="sr-only">Loading system audit records…</span>
                  {[0, 1, 2, 3, 4].map((index) => (
                    <div key={index} className="flex items-center justify-between gap-4 border-b border-brand-line/50 pb-3 last:border-b-0 last:pb-0">
                      <Skeleton className="h-4 w-28" />
                      <Skeleton className="h-5 w-20 rounded-full" />
                      <Skeleton className="h-4 w-44" />
                      <Skeleton className="hidden h-4 w-36 md:block" />
                      <Skeleton className="h-8 w-16 rounded-lg" />
                    </div>
                  ))}
                </div>
              ) : loadError ? (
                <div className="p-12 text-center">
                  <p className="text-sm font-bold text-[#b42318]">{loadError}</p>
                  <button
                    type="button"
                    onClick={reload}
                    className="mt-2 text-xs font-bold text-brand-blue underline underline-offset-4 cursor-pointer"
                  >
                    Try again
                  </button>
                </div>
              ) : visibleLogs.length === 0 ? (
                <div className="flex min-h-[300px] flex-col items-center justify-center p-8 text-center">
                  <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-[#e5e9f6] text-brand-blue">
                    <FileSearch className="size-7" />
                  </div>
                  <h2 className="font-bold text-brand-navy">No audit activity found</h2>
                  <p className="mt-1 max-w-sm text-sm text-brand-muted">
                    {hasActiveFilters
                      ? 'No records match your current filter parameters. Try clearing filters.'
                      : 'Changes to users, reports, schedules, announcements, barangays, and settings will appear here.'}
                  </p>
                  {hasActiveFilters && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={clearFilters}
                      className="mt-4 rounded-lg cursor-pointer"
                    >
                      Clear all filters
                    </Button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-brand-paper/60">
                      <TableRow className="border-b border-brand-line hover:bg-transparent">
                        <TableHead className="h-11 px-5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                          TIMESTAMP
                        </TableHead>
                        <TableHead className="h-11 px-5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                          ACTOR
                        </TableHead>
                        <TableHead className="h-11 px-5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                          ACTION
                        </TableHead>
                        <TableHead className="h-11 px-5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                          TARGET ENTITY
                        </TableHead>
                        <TableHead className="h-11 px-5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                          CHANGE SUMMARY
                        </TableHead>
                        <TableHead className="h-11 px-5 text-[11px] font-bold uppercase tracking-wider text-brand-muted text-right">
                          INSPECT
                        </TableHead>
                      </TableRow>
                    </TableHeader>

                    <TableBody>
                      {paginatedLogs.map((log) => {
                        const summary = summarizeDiff(log.metadata, log.action)
                        const relativeTime = formatRelativeTime(log.createdAt)
                        const fullTime = formatFullDate(log.createdAt)

                        return (
                          <TableRow
                            key={log.id}
                            className="border-b border-brand-line hover:bg-brand-paper/60 transition-colors"
                          >
                            {/* Timestamp */}
                            <TableCell className="px-5 py-3.5">
                              <div className="font-semibold text-xs text-brand-navy">{relativeTime}</div>
                              <div className="text-[11px] text-brand-muted truncate max-w-[140px]">{fullTime}</div>
                            </TableCell>

                            {/* Actor */}
                            <TableCell className="px-5 py-3.5">
                              <div className="flex items-center gap-2">
                                <span className="grid size-6 place-items-center rounded-full bg-[#e5e9f6] text-[10px] font-bold text-brand-blue uppercase">
                                  {log.actorEmail ? log.actorEmail.charAt(0) : 'S'}
                                </span>
                                <div className="min-w-0">
                                  <div className="font-semibold text-xs text-brand-ink truncate max-w-[200px]">
                                    {log.actorEmail || 'System Trigger'}
                                  </div>
                                  {log.actorId && (
                                    <div className="font-mono text-[10px] text-brand-muted truncate max-w-[120px]">
                                      {log.actorId.slice(0, 8)}…
                                    </div>
                                  )}
                                </div>
                              </div>
                            </TableCell>

                            {/* Action Badge */}
                            <TableCell className="px-5 py-3.5">
                              <ActionBadge action={log.action} />
                            </TableCell>

                            {/* Target Entity & ID */}
                            <TableCell className="px-5 py-3.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="rounded-md bg-[#e5e9f6] px-2 py-0.5 text-[11px] font-bold text-brand-blue">
                                  {log.entityType}
                                </span>
                                {log.entityId && (
                                  <span className="font-mono text-xs tabular-nums text-brand-muted">
                                    #{log.entityId.length > 20 ? `${log.entityId.slice(0, 8)}…` : log.entityId}
                                  </span>
                                )}
                              </div>
                            </TableCell>

                            {/* Change Summary */}
                            <TableCell className="px-5 py-3.5">
                              <p className="max-w-[380px] text-xs text-brand-ink line-clamp-2 leading-relaxed">
                                {summary}
                              </p>
                            </TableCell>

                            {/* Inspect Details Button */}
                            <TableCell className="px-5 py-3.5 text-right">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedLog(log)
                                  setModalTab('diff')
                                  setHasCopiedJson(false)
                                }}
                                className="h-8 gap-1 rounded-lg border-brand-line px-2.5 text-xs font-semibold text-brand-navy hover:bg-brand-paper hover:text-brand-blue cursor-pointer"
                                aria-label={`Inspect audit log for ${log.entityType} ${log.entityId}`}
                              >
                                <Eye className="size-3.5" />
                                <span>Inspect</span>
                              </Button>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}

              {/* Reusable Pagination matching reports.jsx & barangay.jsx */}
              {!isLoading && !loadError && visibleLogs.length > 0 && (
                <Pagination
                  page={safePage}
                  pageSize={pageSize}
                  total={visibleLogs.length}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size)
                    setPage(1)
                  }}
                />
              )}
            </section>
          </div>
        </main>
      </SidebarInset>

      <AuditLogDetailDialog
        selectedLog={selectedLog}
        onClose={() => setSelectedLog(null)}
        modalTab={modalTab}
        setModalTab={setModalTab}
        selectedDiffs={selectedDiffs}
        hasCopiedJson={hasCopiedJson}
        onCopyJson={handleCopyJson}
        formatFullDate={formatFullDate}
      />
    </SidebarProvider>
  )
}
