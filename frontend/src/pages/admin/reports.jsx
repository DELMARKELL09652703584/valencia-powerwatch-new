import { useLanguage } from '../../lib/i18n'
import { useIncidentRefresh } from '../../lib/useIncidentRefresh'
import { wakeAlertQueue } from '../../lib/pushAlerts'
import { saveOrders } from '../../lib/workOrders'
import { supabase } from '../../lib/supabase'
import { Check, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import AdminNavbar from '../../components/admin/navbar'
import { ReportReviewDialog } from '../../components/admin/reports/ReportReviewDialog'
import { ReportsFilterBar } from '../../components/admin/reports/ReportsFilterBar'
import { ReportsTable } from '../../components/admin/reports/ReportsTable'
import AdminSidebar from '../../components/admin/sidebar'
import PageHeader from '../../components/common/pageHeader'
import Pagination from '../../components/common/pagination'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { SidebarInset, SidebarProvider } from '../../components/ui/sidebar'
import {
  dispatchReportToTeam,
  getAdminAccess,
  loadAllReports,
  refreshReview,
  loadStaff,
  setReportDemoFlag,
  setReportDuplicateFlag,
  updateReportStatus,
} from '../../lib/reports'
import { formatErrorMessage } from '../../lib/errors'
import { loadTeams } from '../../lib/teams'
import { detectDuplicateClusters } from '../../lib/adminAiAssistant'

export default function AdminReports() {
  const { t } = useLanguage()
  const [reports, setReports] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [filter, setFilter] = useState('All')
  const [demoFilter, setDemoFilter] = useState('all') // 'all' | 'live' | 'demo'
  const [priorityFilter, setPriorityFilter] = useState('All')
  const [barangayFilter, setBarangayFilter] = useState('All')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [selectedReport, setSelectedReport] = useState(null)
  const [confirmingReject, setConfirmingReject] = useState(false)
  const [staff, setStaff] = useState([])
  const [staffId, setStaffId] = useState('')
  const [teams, setTeams] = useState([])
  const [teamId, setTeamId] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [actionError, setActionError] = useState('')
  const [toastMessage, setToastMessage] = useState('')
  const [access, setAccess] = useState(null)
  const [isScanningDuplicates, setIsScanningDuplicates] = useState(false)
  const [detectedClusters, setDetectedClusters] = useState([])
  const [isFlaggingBatch, setIsFlaggingBatch] = useState(false)

  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(''), 3200)
  }

  const handleScanDuplicates = async () => {
    if (isScanningDuplicates || reports.length < 2) return
    setIsScanningDuplicates(true)
    try {
      const clusters = await detectDuplicateClusters({ reports })
      setDetectedClusters(clusters)
      if (clusters.length === 0) {
        showToast('AI scan complete: No duplicate clusters detected.')
      } else {
        const totalDups = clusters.reduce((acc, c) => acc + (c.duplicateIds?.length || 0), 0)
        showToast(`AI detected ${clusters.length} outage cluster(s) with ${totalDups} duplicate(s).`)
      }
    } catch {
      showToast('Could not complete AI duplicate scan.')
    } finally {
      setIsScanningDuplicates(false)
    }
  }

  const handleBatchFlagDuplicates = async (cluster) => {
    if (isFlaggingBatch || !cluster.duplicateIds?.length) return
    setIsFlaggingBatch(true)
    try {
      for (const id of cluster.duplicateIds) {
        await setReportDuplicateFlag(id, true)
      }
      setReports((current) =>
        current.map((r) =>
          cluster.duplicateIds.includes(r.id) ? { ...r, isDuplicate: true } : r
        )
      )
      setDetectedClusters((prev) => prev.filter((c) => c.masterReportId !== cluster.masterReportId))
      showToast(`Flagged ${cluster.duplicateIds.length} duplicate report(s).`)
    } catch {
      showToast('Error flagging duplicate batch.')
    } finally {
      setIsFlaggingBatch(false)
    }
  }

  useIncidentRefresh(selectedReport?.managed ? selectedReport.id : null, async () => {
    if (isSubmitting) return
    const latest = await refreshReview(selectedReport.id)
    const merge = row => row?.id === latest.id && Date.parse(latest.updatedAt) >= Date.parse(row.updatedAt)
      ? { ...row, ...latest } : row
    setSelectedReport(merge)
    setReports(rows => rows.map(merge))
  })

  const reload = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  useEffect(() => {
    let active = true
    loadAllReports({ review: true })
      .then((savedReports) => {
        if (active) {
          setReports(savedReports)
          setSelectedReport(current => current ? savedReports.find(row => row.id === current.id) || current : null)
          setDetectedClusters([])
          // AUTOMATIC DUPLICATE DETECTION: scans as soon as reports load
          if (savedReports && savedReports.length >= 2) {
            setIsScanningDuplicates(true)
            detectDuplicateClusters({ reports: savedReports })
              .then((clusters) => {
                if (active) setDetectedClusters(clusters || [])
              })
              .catch(() => {})
              .finally(() => {
                if (active) setIsScanningDuplicates(false)
              })
          }
        }
      })
      .catch(() => {
        if (active) {
          setReports([])
          setLoadError('We could not load resident reports. Check your connection and try again.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  useEffect(() => {
    getAdminAccess().then(setAccess).catch(() => setAccess(null))
  }, [reloadKey])

  useEffect(() => {
    loadStaff().then(setStaff)
    loadTeams().then(setTeams).catch(() => {})
  }, [reloadKey])

  const staffNames = useMemo(
    () => Object.fromEntries(staff.map((member) => [member.id, member.full_name || member.email])),
    [staff],
  )

  const teamNames = useMemo(
    () => Object.fromEntries(teams.map((t) => [t.id, t.name])),
    [teams],
  )

  const barangayOptions = useMemo(() => {
    const unique = new Set()
    reports.forEach((r) => {
      if (r.barangay) unique.add(r.barangay)
    })
    return ['All', ...Array.from(unique).sort((a, b) => a.localeCompare(b))]
  }, [reports])

  const demoReportsCount = useMemo(
    () => reports.filter((report) => report.isDemo).length,
    [reports],
  )

  const counts = useMemo(() => {
    const summary = {
      All: reports.length,
      Submitted: 0,
      Verified: 0,
      Dispatched: 0,
      Arrived: 0,
      Resolved: 0,
      Rejected: 0,
      'Flagged duplicates': 0,
      unassignedVerified: 0,
      highPriorityOpen: 0,
    }
    reports.forEach((report) => {
      const stageKey = String(report.tone ?? 'submitted').toLowerCase()
      if (stageKey === 'submitted' || stageKey === 'pending') summary.Submitted += 1
      else if (stageKey === 'verified') {
        summary.Verified += 1
        if (!report.masterReference) summary.unassignedVerified += 1
      } else if (stageKey === 'dispatched') summary.Dispatched += 1
      else if (stageKey === 'arrived') summary.Arrived += 1
      else if (stageKey === 'resolved') summary.Resolved += 1
      else if (stageKey === 'rejected') summary.Rejected += 1

      if (report.isDuplicate) summary['Flagged duplicates'] += 1
      if (
        !report.masterReference && String(report.priority ?? '').toLowerCase() === 'high' &&
        stageKey !== 'resolved' &&
        stageKey !== 'rejected'
      ) {
        summary.highPriorityOpen += 1
      }
    })
    return summary
  }, [reports])

  const visibleReports = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return reports.filter((report) => {
      if (demoFilter === 'live' && report.isDemo) return false
      if (demoFilter === 'demo' && !report.isDemo) return false

      const stageKey = String(report.tone ?? 'submitted').toLowerCase()
      const matchesFilter =
        filter === 'All' ||
        (filter === 'Flagged duplicates'
          ? Boolean(report.isDuplicate)
          : stageKey === filter.toLowerCase())
      const matchesPriority =
        priorityFilter === 'All' ||
        String(report.priority ?? 'medium').toLowerCase() === priorityFilter.toLowerCase()
      const matchesBarangay =
        barangayFilter === 'All' || report.barangay === barangayFilter
      const assignedName = staffNames[report.assignedStaffId] ?? ''
      const assignedTeam = report.teamIds?.map(id => teamNames[id]).join(' ') || teamNames[report.assignedTeamId] || ''
      const matchesQuery =
        !normalizedQuery ||
        [
          report.id,
          report.title,
          report.outageType,
          report.residentName,
          report.barangay,
          report.location,
          report.status,
          assignedName,
          assignedTeam,
        ].some((value) => value?.toLowerCase().includes(normalizedQuery))
      return matchesFilter && matchesPriority && matchesBarangay && matchesQuery
    })
  }, [barangayFilter, demoFilter, filter, priorityFilter, query, reports, staffNames, teamNames])

  const hasActiveFilters =
    filter !== 'All' || demoFilter !== 'all' || priorityFilter !== 'All' || barangayFilter !== 'All' || query.trim() !== ''

  const pageCount = Math.max(1, Math.ceil(visibleReports.length / pageSize))
  const safePage = Math.min(page, pageCount)

  const paginatedReports = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return visibleReports.slice(start, start + pageSize)
  }, [pageSize, safePage, visibleReports])

  const clearFilters = () => {
    setFilter('All')
    setDemoFilter('all')
    setPriorityFilter('All')
    setBarangayFilter('All')
    setQuery('')
    setPage(1)
  }

  const openReview = (report) => {
    setSelectedReport(report)
    setStaffId(report.assignedStaffId ?? '')
    setTeamId(report.assignedTeamId ?? '')
    setConfirmingReject(false)
    setActionError('')
  }

  const applyUpdate = async (status, assignedStaffId) => {
    if (!selectedReport) return null
    setIsSubmitting(true)
    setActionError('')
    try {
      return await updateReportStatus(selectedReport.id, status, assignedStaffId)
    } catch (error) {
      setActionError(formatErrorMessage(error, 'We could not update this report. Check your connection and try again.'))
      return null
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleVerify = async (related = []) => {
    if (selectedReport.managed) {
      setIsSubmitting(true)
      setActionError('')
      try {
        const { data, error } = await supabase.rpc('verify_incident', { p_reference: selectedReport.id, p_related: related })
        if (error) throw error
        if (!selectedReport.isDemo) wakeAlertQueue()
        setSelectedReport({
          ...selectedReport,
          ...(selectedReport.rawStatus === 'pending' ? { stage: 'verified', tone: 'verified', status: t('Verified'), progress: 2, rawStatus: 'verified' } : {}),
          isDuplicate: data.is_duplicate,
          updatedAt: data.updated_at,
          linkedRefs: [...selectedReport.linkedRefs, ...related],
        })
        reload()
        showToast(t('Verified. Review the repair orders and announcement status.'))
      } catch {
        setActionError(t('Review changed. Refresh and check the selected reports.'))
      } finally { setIsSubmitting(false) }
      return
    }
    const updated = await applyUpdate('verified', selectedReport?.assignedStaffId)
    if (!updated) return
    setSelectedReport((current) => ({ ...current, ...updated }))
    reload()
    showToast('Report verified. Assign a staff member to dispatch it.')
  }

  const handleReject = async () => {
    const updated = await applyUpdate('rejected', selectedReport.managed ? undefined : null)
    if (!updated) return
    setConfirmingReject(false)
    setSelectedReport(null)
    reload()
    showToast('Report rejected.')
  }

  const handleOrders = async orders => {
    setIsSubmitting(true)
    setActionError('')
    try {
      await saveOrders(selectedReport, orders, t)
      setSelectedReport(null)
      reload()
      showToast(t('Repair orders updated.'))
    } catch (error) {
      setActionError(error.message?.includes('Schedule conflict') ? t('This crew already has work during that window.') : t('Refresh and check the selected crews and times.'))
    } finally { setIsSubmitting(false) }
  }

  const handleDispatchTeam = async () => {
    if (!teamId || !selectedReport) return
    setIsSubmitting(true)
    setActionError('')
    try {
      await dispatchReportToTeam(selectedReport.id, teamId)
      setSelectedReport(null)
      reload()
      showToast(`Report dispatched to ${teamNames[teamId] || 'team'}.`)
    } catch (error) {
      setActionError(formatErrorMessage(error, 'Could not dispatch team. Try again.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleAssignStaff = async () => {
    if (!staffId) return
    const updated = await applyUpdate('verified', staffId)
    if (!updated) return
    setSelectedReport(null)
    reload()
    showToast('Staff assigned to this report.')
  }

  const handleToggleDuplicateFlag = async () => {
    if (!selectedReport || isSubmitting) return
    const nextFlagged = !selectedReport.isDuplicate
    setIsSubmitting(true)
    setActionError('')
    try {
      await setReportDuplicateFlag(selectedReport.id, nextFlagged)
      setSelectedReport((current) =>
        current ? { ...current, isDuplicate: nextFlagged } : current,
      )
      setReports((current) =>
        current.map((row) =>
          row.id === selectedReport.id ? { ...row, isDuplicate: nextFlagged } : row,
        ),
      )
      showToast(nextFlagged ? 'Report flagged as duplicate.' : 'Duplicate flag removed.')
    } catch (error) {
      setActionError(formatErrorMessage(error, 'We could not update the duplicate flag. Try again.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleDemoFlag = async () => {
    if (!selectedReport || isSubmitting) return
    const nextDemo = !selectedReport.isDemo
    setIsSubmitting(true)
    setActionError('')
    try {
      await setReportDemoFlag(selectedReport.id, nextDemo)
      setSelectedReport((current) =>
        current ? { ...current, isDemo: nextDemo } : current,
      )
      setReports((current) =>
        current.map((row) =>
          row.id === selectedReport.id ? { ...row, isDemo: nextDemo } : row,
        ),
      )
      showToast(nextDemo ? 'Marked as demo/sample record.' : 'Removed demo/sample tag.')
    } catch (error) {
      setActionError(formatErrorMessage(error, 'We could not update the demo marker. Check that the security SQL script was applied.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <SidebarProvider>
      <AdminSidebar activePath="/admin/reports" />
      <SidebarInset className="min-h-screen bg-brand-paper">
        <AdminNavbar title="Reports" section="Outage reports" />

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="pw-toast fixed top-5 right-5 z-[100] flex items-center gap-2.5 rounded-2xl bg-brand-navy px-4 py-3 text-xs font-bold text-white shadow-xl"
          >
            <Check className="size-4 text-brand-yellow" aria-hidden="true" />
            <span>{toastMessage}</span>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1400px] space-y-6">
            <PageHeader
              title="Outage reports"
              description="Verify resident-submitted power interruptions, flag duplicates, and dispatch field staff."
              actions={
                <Button
                  type="button"
                  onClick={handleScanDuplicates}
                  disabled={isScanningDuplicates || reports.length < 2}
                  className="h-10 gap-2 bg-brand-blue hover:bg-brand-navy px-4 font-semibold text-white shadow-xs rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className={`size-4 text-brand-yellow ${isScanningDuplicates ? 'animate-spin' : ''}`} />
                  <span>{isScanningDuplicates ? 'Scanning Duplicates…' : 'AI Duplicate Scanner'}</span>
                </Button>
              }
            />

            {detectedClusters.length > 0 && (
              <div className="pw-fade-up rounded-2xl border border-brand-yellow/60 bg-amber-50/70 p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-brand-navy">
                    <Sparkles className="size-4 text-amber-600" />
                    <span>AI Outage Clusters Detected ({detectedClusters.length})</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setDetectedClusters([])}
                    className="text-[11px] text-brand-muted hover:text-brand-navy cursor-pointer"
                  >
                    Dismiss
                  </Button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {detectedClusters.map((cluster) => (
                    <div key={cluster.masterReportId} className="rounded-xl border border-amber-200 bg-white p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-brand-navy">Brgy. {cluster.barangay}</span>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800">
                          {cluster.confidence == null ? t('Suggested match') : Math.round(cluster.confidence * 100) + '%'} · {cluster.duplicateIds.length} duplicate(s)
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-brand-muted">
                        {cluster.reason || t('Review the nearby reports before linking them.')}
                      </p>
                      <div className="flex items-center justify-between pt-1 border-t border-brand-line/50">
                        <button type="button" className="cursor-pointer text-xs font-bold text-brand-blue underline" onClick={() => openReview(reports.find(r => r.id === cluster.masterReportId))}>
                          {t('Review incident')} · {cluster.masterReportId}
                        </button>
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => handleBatchFlagDuplicates(cluster)}
                          disabled={isFlaggingBatch}
                          className="rounded-lg bg-amber-600 px-2.5 text-[10px] font-bold text-white hover:bg-amber-700 cursor-pointer"
                        >
                          Flag {cluster.duplicateIds.length} as Duplicate
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pw-card pw-fade-up flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-brand-muted mr-1">Dataset view:</span>
                {[
                  ['all', `All (${reports.length})`],
                  ['live', `Real / Live (${reports.length - demoReportsCount})`],
                  ['demo', `Sample / Demo (${demoReportsCount})`],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={demoFilter === key}
                    onClick={() => { setDemoFilter(key); setPage(1) }}
                    className={`pw-interactive rounded-full px-3 py-1 font-semibold cursor-pointer ${
                      demoFilter === key
                        ? key === 'demo'
                          ? 'bg-purple-700 text-white shadow-xs'
                          : 'bg-brand-blue text-white shadow-xs'
                        : 'bg-brand-paper text-brand-ink hover:bg-brand-tint/60'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {demoReportsCount > 0 && demoFilter === 'all' && (
                <span className="text-[11px] font-medium text-purple-800">
                  {demoReportsCount} sample/demo record{demoReportsCount === 1 ? '' : 's'} clearly tagged below
                </span>
              )}
            </div>

            <Card className="pw-card pw-fade-up pw-stagger-1 gap-0 overflow-hidden py-0">
              <ReportsFilterBar
                query={query}
                onQueryChange={(val) => {
                  setQuery(val)
                  setPage(1)
                }}
                barangayFilter={barangayFilter}
                onBarangayChange={(val) => {
                  setBarangayFilter(val)
                  setPage(1)
                }}
                barangayOptions={barangayOptions}
                priorityFilter={priorityFilter}
                onPriorityChange={(val) => {
                  setPriorityFilter(val)
                  setPage(1)
                }}
                filter={filter}
                onFilterChange={(val) => {
                  setFilter(val)
                  setPage(1)
                }}
                counts={counts}
                hasActiveFilters={hasActiveFilters}
                onClearFilters={clearFilters}
                visibleCount={visibleReports.length}
                totalCount={reports.length}
              />

              <ReportsTable
                isLoading={isLoading}
                loadError={loadError}
                reports={reports}
                visibleReports={paginatedReports}
                staffNames={staffNames}
                teamNames={teamNames}
                hasActiveFilters={hasActiveFilters}
                access={access}
                detectedClusters={detectedClusters}
                onReload={reload}
                onClearFilters={clearFilters}
                onOpenReview={openReview}
              />

              {!isLoading && !loadError && visibleReports.length > 0 && (
                <Pagination
                  page={safePage}
                  pageSize={pageSize}
                  total={visibleReports.length}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size)
                    setPage(1)
                  }}
                />
              )}
            </Card>
          </div>
        </main>

        <ReportReviewDialog
          key={selectedReport?.id + '-' + selectedReport?.linkedRefs?.length + '-' + selectedReport?.orders?.map(j => j.id + j.state + j.changed_at).join()}
          reports={reports}
          onOrders={handleOrders}
          selectedReport={selectedReport}
          onClose={() => {
            setConfirmingReject(false)
            setSelectedReport(null)
          }}
          staff={staff}
          staffNames={staffNames}
          staffId={staffId}
          setStaffId={setStaffId}
          teams={teams}
          teamNames={teamNames}
          teamId={teamId}
          setTeamId={setTeamId}
          isSubmitting={isSubmitting}
          actionError={actionError}
          confirmingReject={confirmingReject}
          setConfirmingReject={setConfirmingReject}
          detectedClusters={detectedClusters}
          onVerify={handleVerify}
          onReject={handleReject}
          onAssignStaff={handleAssignStaff}
          onDispatchTeam={handleDispatchTeam}
          onToggleDuplicateFlag={handleToggleDuplicateFlag}
          onToggleDemoFlag={handleToggleDemoFlag}
        />
      </SidebarInset>
    </SidebarProvider>
  )
}
