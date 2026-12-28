import { OrderSummary, RepairHistory } from '../../components/common/RepairActivity'
import {
  AlertTriangle,
  Check,
  ExternalLink,
  MapPin,
  Navigation,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import {
  getReportStageMeta,
  isActiveReportStage,
  isVerifiedWorkflowStage,
  loadAssignedReports,
  priorityLabels,
  stopStaffLiveSharing,
  updateReportStatusOrQueue,
} from '../../lib/reports'
import { formatErrorMessage } from '../../lib/errors'
import { isOnlineStatus } from '../../lib/offlineQueue'
import { getResilientSession, readRememberedOfflineAccount } from '../../lib/offlineSession'
import { supabase } from '../../lib/supabase'
import { useLanguage } from '../../lib/i18n'
import { ResolutionEvidenceInput } from '../../components/staff/evidenceInput'
import { StaffNotificationsButton } from '../../components/staff/notificationsModal'
import { StaffUpdateFields } from '../../components/staff/updateFields'
import { EvidenceGallery, LinkedReports, StaffActivityRecord } from '../../components/staff/jobDetails'
import { OfflinePendingBadge, ReportDemoBadge, ReportPriorityBadge, ReportStatusBadge, ReportTimeline } from '../../components/resident/reportView'
import { Dialog, DialogContent, DialogTitle } from '../../components/ui/dialog'
import { useAssignedReportRefresh } from '../../hooks/useAssignedReportRefresh'
import { Skeleton } from '../../components/ui/skeleton'

const STATUS_OPTIONS = [
  { key: 'verified', label: 'In field (Dispatched / Arrived)', step: '3–4' },
  { key: 'resolved', label: 'Resolved', step: '5' },
]

const jobDialogClass = 'block max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-3xl border border-brand-line bg-white p-5 shadow-2xl sm:max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none'

export default function StaffJobs() {
  const { t } = useLanguage()
  const [reports, setReports] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  useAssignedReportRefresh(setReloadKey)
  const [filter, setFilter] = useState('all') // 'all' | 'new' | 'active' | 'done'
  const [reviewJob, setReviewJob] = useState(null)
  const [statusJob, setStatusJob] = useState(null)
  const [navJob, setNavJob] = useState(null)
  const [evidenceFiles, setEvidenceFiles] = useState([])
  const [updateForm, setUpdateForm] = useState({ remarks: '', eta: '' })
  const [selectedStatus, setSelectedStatus] = useState('verified')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [toastMessage, setToastMessage] = useState('')
  const [userProfile, setUserProfile] = useState(() => {
    const remembered = readRememberedOfflineAccount()
    return remembered?.id
      ? { id: remembered.id, fullName: remembered.fullName || '', teamId: null, teamName: '' }
      : null
  })

  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(''), 3000)
  }

  const reload = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  useEffect(() => {
    let active = true

    loadAssignedReports()
      .then((rows) => {
        if (active) { setReports(rows); setLoadError('') }
      })
      .catch(() => {
        if (active) {
          setReports([])
          setLoadError('We could not load your assigned reports. Check your connection and try again.')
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
    if (!supabase) return undefined
    let active = true

    getResilientSession(supabase).then(async ({ session }) => {
      const user = session?.user
      if (!user || !active) return
      const metaName = user.user_metadata?.full_name || ''
      if (!isOnlineStatus() || session?.isOfflineSession) return
      const { data } = await supabase
        .from('users')
        .select('id, full_name, team_id, teams:team_id(id, name)')
        .eq('id', user.id)
        .maybeSingle()

      if (data && active) {
        setUserProfile({
          id: data.id,
          fullName: data.full_name || metaName,
          teamId: data.team_id,
          teamName: data.teams?.name || '',
        })
      }
    }).catch(() => {})

    return () => {
      active = false
    }
  }, [])

  const counts = useMemo(() => {
    const newCount = reports.filter((r) => r.tone === 'submitted').length
    const activeCount = reports.filter((r) => isVerifiedWorkflowStage(r.tone)).length
    const doneCount = reports.filter((r) => r.tone === 'resolved').length
    return { all: newCount + activeCount, new: newCount, active: activeCount, done: doneCount }
  }, [reports])

  const filteredJobs = useMemo(() => {
    const byFilter = {
      all: reports.filter((r) => isActiveReportStage(r.tone)),
      new: reports.filter((r) => r.tone === 'submitted'),
      active: reports.filter((r) => isVerifiedWorkflowStage(r.tone)),
      done: reports.filter((r) => r.tone === 'resolved'),
    }
    return byFilter[filter] ?? reports
  }, [reports, filter])

  const handleSetStatus = async (report, statusKey) => {
    if (isSubmitting) return
    setIsSubmitting(true)

    try {
      // Keep the job on this account (the RLS policy requires it anyway).
      const updateResult = await updateReportStatusOrQueue(
        report.id,
        statusKey,
        report.assignedStaffId,
        evidenceFiles.length > 0
          ? evidenceFiles.map((file) => ({ file, label: t('Repair evidence'), type: file.type }))
          : [],
        {
          orderId: report.order?.id,
          staffRemarks: updateForm.remarks.trim(),
          restorationEta: updateForm.eta.trim(),
          staffName: userProfile?.fullName,
          teamName: userProfile?.teamName,
          assignedTeamId: report.assignedTeamId,
        },
      )
      if (!updateResult.queued && statusKey === 'resolved') {
        await stopStaffLiveSharing()
      }
      setEvidenceFiles([])
      setUpdateForm({ remarks: '', eta: '' })
      setStatusJob(null)
      reload()
      showToast(
        updateResult.queued
          ? t('Update saved offline — will sync automatically when connected.')
          : statusKey === 'resolved'
            ? t('Work completed. Live location sharing stopped.')
            : t('Status updated: In field.'),
      )
    } catch (error) {
      showToast(t(formatErrorMessage(error, 'We could not update this report. Check your connection and try again.')))
    } finally {
      setIsSubmitting(false)
    }
  }

  const jobs = filteredJobs
  const openStatus = (report) => {
    setUpdateForm({ remarks: '', eta: report.restorationEta || '' })
    setSelectedStatus(report.tone === 'resolved' ? 'resolved' : 'verified')
    setStatusJob(report)
  }
  const destination = (report) =>
    report.coordinates
      ? `${report.coordinates.latitude},${report.coordinates.longitude}`
      : `Valencia City Bukidnon Brgy. ${report.barangay}`

  return (
    <div className="min-h-screen overflow-x-clip bg-brand-paper text-brand-navy flex flex-col justify-between">
      {/* Toast Notice */}
      {toastMessage && (
        <div className="pointer-events-none fixed inset-x-0 top-4 z-[1000] flex justify-center px-4">
          <div className="pw-toast flex items-center gap-2 rounded-xl bg-brand-navy px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
            <Check className="size-4 text-brand-yellow" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* TOP HEADER */}
      <PortalHeader role="staff">
        <StaffNotificationsButton assignedReports={reports} />
      </PortalHeader>

      {/* MAIN CONTENT AREA */}
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-xl flex-1 px-4 pb-32 pt-5 md:pb-10">
        {/* Page Heading */}
        <section className="mb-4">
          <h1 className="portal-title">{t('Jobs')}</h1>
          <p className="text-xs font-semibold text-brand-muted mt-0.5">{t('Your assigned work orders.')}</p>
        </section>

        {/* Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 mb-5 scrollbar-none">
          {[
            { key: 'all', label: 'All', count: counts.all },
            { key: 'new', label: 'Submitted', count: counts.new },
            { key: 'active', label: 'In field', count: counts.active },
            { key: 'done', label: 'Resolved', count: counts.done },
          ].map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setFilter(option.key)}
              aria-pressed={filter === option.key}
              className={`pw-interactive rounded-full px-4 py-1.5 text-xs font-extrabold shadow-sm cursor-pointer whitespace-nowrap ${
                filter === option.key
                  ? 'bg-brand-blue text-white'
                  : 'bg-white border border-brand-line text-brand-navy hover:bg-brand-paper'
              }`}
            >
              {t(option.label)} {option.count}
            </button>
          ))}
        </div>

        {/* JOBS LIST */}
        <div className="space-y-4">
          {isLoading && (
            <div role="status" className="space-y-4">
              <span className="sr-only">{t('Loading your assigned jobs…')}</span>
              {[0, 1].map((index) => (
                <div key={index} className="pw-card min-w-0 p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <Skeleton className="h-5 w-44" />
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </div>
                  <Skeleton className="mt-2.5 h-3.5 w-52" />
                  <Skeleton className="mt-4 h-2 w-full rounded-full" />
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <Skeleton className="h-11 rounded-2xl" />
                    <Skeleton className="h-11 rounded-2xl" />
                    <Skeleton className="h-11 rounded-2xl" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!isLoading && loadError && (
            <div className="pw-fade-up rounded-3xl border border-brand-line bg-white p-8 text-center">
              <p className="text-sm font-bold text-[#b42318]">{t(loadError)}</p>
              <button type="button" onClick={reload} className="pw-interactive mt-2 text-xs font-bold text-brand-blue underline underline-offset-4 cursor-pointer">
                {t('Try again')}
              </button>
            </div>
          )}

          {!isLoading && !loadError && jobs.map((report, index) => {
            const isDone = report.tone === 'resolved' || report.tone === 'rejected'
            const stageMeta = getReportStageMeta(report)

            return (
              <article
                key={report.id}
                style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }}
                className="pw-card pw-fade-up min-w-0 p-4 sm:p-5"
              >
                {/* Header: Title + Priority + Status Badge */}
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 text-base font-bold leading-snug text-brand-navy break-words">
                    {report.outageType}
                  </h2>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                    {report.hasPendingOfflineSync && <OfflinePendingBadge label="Pending sync" />}
                    {report.isDemo && <ReportDemoBadge />}
                    <ReportPriorityBadge priority={report.priority} />
                    <ReportStatusBadge tone={report.tone} status={report.status} />
                  </div>
                </div>

                {/* Location Line */}
                <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-brand-muted">
                  <MapPin className="size-3.5 shrink-0 text-brand-blue" />
                  <span className="truncate">
                    {report.barangay ? t('Brgy. {barangay}', { barangay: report.barangay }) : report.location}
                    {report.pinnedLocation ? ` · ${report.pinnedLocation}` : report.landmark ? ` · ${report.landmark}` : ''}
                  </span>
                </div>

                {/* Order ID & Report Time */}
                <div className="mt-1 flex items-center text-xs font-medium text-brand-muted">
                  <span>
                    {report.id} · {t('Noticed {time}', { time: report.startedTime || report.date })}
                  </span>
                </div>

                <OrderSummary report={report} />
                <ReportTimeline progress={report.progress} tone={report.tone} />

                {/* Step Subtitle Caption */}
                <p className="mt-2 text-[11px] font-semibold text-brand-muted">{t(stageMeta.staffCaption)}</p>

                {/* Action Buttons Row */}
                {isDone ? (
                  <button
                    type="button"
                    onClick={() => setReviewJob(report)}
                    className="pw-interactive mt-4 flex h-10 w-full items-center justify-center rounded-xl border border-brand-line bg-white text-xs font-bold text-brand-muted hover:bg-brand-paper cursor-pointer"
                  >
                    {t('View resolution summary')}
                  </button>
                ) : (
                  <div className="mt-4 grid grid-cols-3 gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => setReviewJob(report)}
                      className="pw-interactive flex h-11 min-w-0 items-center justify-center rounded-2xl border border-brand-line bg-white px-1.5 text-[11px] font-bold text-brand-ink shadow-xs hover:bg-brand-paper cursor-pointer sm:text-xs"
                    >
                      <span className="truncate">{t('Details')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNavJob(report)}
                      className="pw-interactive flex h-11 min-w-0 items-center justify-center gap-1 rounded-2xl border border-brand-line bg-white px-1.5 text-[11px] font-bold text-brand-blue shadow-xs hover:bg-brand-paper cursor-pointer sm:text-xs"
                    >
                      <Navigation className="size-3.5 shrink-0 rotate-45" />
                      <span className="truncate">{t('Navigate')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openStatus(report)}
                      className="pw-interactive flex h-11 min-w-0 items-center justify-center rounded-2xl bg-brand-blue px-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer sm:text-xs"
                    >
                      <span className="truncate">{t('Update status')}</span>
                    </button>
                  </div>
                )}
              </article>
            )
          })}

          {!isLoading && !loadError && jobs.length === 0 && (
            <div className="rounded-3xl border border-dashed border-brand-line p-8 text-center text-xs text-brand-muted">
              {reports.length === 0
                ? t('Nothing assigned to you yet. Reports appear here once an administrator assigns them.')
                : t('No jobs found under this filter.')}
            </div>
          )}
        </div>
      </main>

      {/* REVIEW / DETAILS MODAL */}
      {reviewJob && (
        <Dialog open onOpenChange={(open) => { if (!open) setReviewJob(null) }}>
          <DialogContent className={jobDialogClass} showCloseButton={false}>
            <div className="flex items-start justify-between border-b border-brand-line pb-3">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
                  {reviewJob.id}
                </span>
                <DialogTitle className="text-base font-extrabold text-brand-navy">{reviewJob.outageType}</DialogTitle>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <ReportPriorityBadge priority={reviewJob.priority} />
                  <ReportStatusBadge tone={reviewJob.tone} status={reviewJob.status} />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReviewJob(null)}
                aria-label={t('Close')}
                className="grid size-8 shrink-0 place-items-center rounded-full text-brand-muted hover:bg-[#e5e9f6] cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <dl className="grid gap-3 pt-4 text-xs">
              {[
                ['Reported by', reviewJob.residentName || t('Unknown resident')],
                ['Barangay', reviewJob.barangay ? t('Brgy. {barangay}', { barangay: reviewJob.barangay }) : '—'],
                ['Purok / sitio', reviewJob.purok || t('Not provided')],
                ['Landmark', reviewJob.landmark || '—'],
                ['Pinned location', reviewJob.pinnedLocation || '—'],
                ['Priority', t(priorityLabels[reviewJob.priority] ?? 'Medium')],
                ['Noticed', reviewJob.startedTime || reviewJob.date || '—'],
                ['Submitted', reviewJob.date || '—'],
              ].map(([label, value]) => (
                <div key={label} className="grid grid-cols-[110px_1fr] gap-2">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-brand-muted pt-0.5">{t(label)}</dt>
                  <dd className="font-semibold text-brand-muted break-words">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 border-t border-brand-line pt-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">{t('Resident notes')}</span>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-brand-muted">
                {reviewJob.notes || t('No notes were added.')}
              </p>
            </div>

            {reviewJob.staffArrivedAt && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{t('Arrival confirmed')}</p>}

            {!reviewJob.coordinates && (
              <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-[#fff1a8] p-3 text-[11px] font-semibold text-brand-warning">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                {t('No GPS pin was captured — navigate by the barangay and landmark.')}
              </p>
            )}

            <EvidenceGallery photos={reviewJob.photos} />
            <StaffActivityRecord report={reviewJob} />
            <RepairHistory report={reviewJob} />
            <LinkedReports report={reviewJob} reports={reports} />

            {reviewJob.tone !== 'resolved' && (
              <button
                type="button"
                onClick={() => {
                  openStatus(reviewJob)
                  setReviewJob(null)
                }}
                className="mt-4 flex h-10 w-full items-center justify-center rounded-xl bg-brand-blue text-xs font-bold text-white hover:bg-brand-navy cursor-pointer"
              >
                {t('Update status')}
              </button>
            )}
          </DialogContent>
        </Dialog>
      )}

      {/* UPDATE STATUS MODAL */}
      {statusJob && (
        <Dialog open onOpenChange={(open) => {
          if (open || isSubmitting) return
          setStatusJob(null)
          setEvidenceFiles([])
        }}>
          <DialogContent className={jobDialogClass} showCloseButton={false}>
            <div className="flex items-center justify-between border-b border-brand-line pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
                  {statusJob.id}
                </span>
                <DialogTitle className="text-base font-extrabold text-brand-navy">{t('Update Job Status')}</DialogTitle>
              </div>
              <button
                type="button"
                onClick={() => { setStatusJob(null); setEvidenceFiles([]) }}
                aria-label={t('Close')}
                disabled={isSubmitting}
                className="grid size-8 place-items-center rounded-full text-brand-muted hover:bg-[#e5e9f6] cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-2 pt-4">
              <StaffUpdateFields value={updateForm} onChange={setUpdateForm} disabled={isSubmitting} />
              <p className="text-xs font-bold text-brand-muted">{t('Choose a status, then save your update.')}</p>
              {STATUS_OPTIONS.map((option) => {
                const current = option.key === selectedStatus
                return (
                  <button
                    key={option.key}
                    type="button"
                    disabled={isSubmitting}
                    aria-pressed={current}
                    onClick={() => setSelectedStatus(option.key)}
                    className={`flex w-full items-center justify-between rounded-xl p-3 text-xs font-bold transition-all cursor-pointer border disabled:opacity-60 ${
                      current
                        ? 'border-brand-blue bg-[#e5e9f6] text-brand-blue'
                        : 'border-brand-line bg-white text-brand-ink hover:bg-brand-paper'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={`grid min-w-6 px-1 h-6 place-items-center rounded-full text-[11px] font-extrabold ${
                          current ? 'bg-brand-blue text-white' : 'bg-[#e5e9f6] text-brand-muted'
                        }`}
                      >
                        {option.step}
                      </span>
                      <span>{t(option.label)}</span>
                    </span>
                    {current && <Check className="size-4 text-brand-blue" />}
                  </button>
                )
              })}
              <ResolutionEvidenceInput files={evidenceFiles} onChange={setEvidenceFiles} disabled={isSubmitting} />
              {selectedStatus !== 'resolved' && !updateForm.remarks.trim() && (evidenceFiles.length > 0 || Boolean(statusJob.order)) && <p role="status" className="text-xs text-brand-muted">{t('Add remarks to document repair progress.')}</p>}
              <button type="button" onClick={() => handleSetStatus(statusJob, selectedStatus)} disabled={isSubmitting || (selectedStatus !== 'resolved' && !updateForm.remarks.trim() && (evidenceFiles.length > 0 || Boolean(statusJob.order)))} className="flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-blue px-4 text-sm font-bold text-white disabled:opacity-60">{t(isSubmitting ? 'Updating…' : 'Save update')}</button>
              {isSubmitting && (
                <p className="pt-1 text-center text-[11px] font-semibold text-brand-muted">{t('Updating…')}</p>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* NAVIGATION MODAL */}
      {navJob && (
        <Dialog open onOpenChange={(open) => { if (!open) setNavJob(null) }}>
          <DialogContent className={jobDialogClass} showCloseButton={false}>
            <div className="flex items-center justify-between border-b border-brand-line pb-3">
              <DialogTitle className="text-base font-extrabold text-brand-navy">{t('Directions to Site')}</DialogTitle>
              <button
                type="button"
                onClick={() => setNavJob(null)}
                aria-label={t('Close')}
                className="grid size-8 place-items-center rounded-full text-brand-muted hover:bg-[#e5e9f6] cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="pt-4 space-y-3 text-xs">
              <div className="rounded-2xl border border-brand-line bg-brand-paper p-3.5">
                <span className="text-[10px] font-bold uppercase text-brand-muted">{t('Destination')}</span>
                <p className="font-extrabold text-brand-navy text-sm mt-0.5">
                  {navJob.barangay ? t('Brgy. {barangay}', { barangay: navJob.barangay }) : navJob.location}
                  {navJob.pinnedLocation ? ` · ${navJob.pinnedLocation}` : ''}
                </p>
                <p className="text-brand-muted mt-1 font-medium">
                  {navJob.coordinates
                    ? t('Using the GPS pin the resident captured{accuracy}.', {
                        accuracy: navJob.coordinates.accuracy ? ` (±${Math.round(navJob.coordinates.accuracy)} m)` : '',
                      })
                    : t('No GPS pin — directions search the barangay name.')}
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <a
                  href={`/staff/map?job=${encodeURIComponent(navJob.id)}`}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-brand-blue py-2.5 font-bold text-white shadow-xs hover:bg-brand-navy"
                >
                  <Navigation className="size-3.5" />
                  <span>{t('Navigate in app')}</span>
                </a>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination(navJob))}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-brand-line py-2.5 font-bold text-brand-ink hover:bg-brand-paper"
                >
                  <ExternalLink className="size-3.5" />
                  <span>{t('Google Maps')}</span>
                </a>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* PERSISTENT BOTTOM NAVIGATION */}
      <PortalMobileNav role="staff" />
    </div>
  )
}
