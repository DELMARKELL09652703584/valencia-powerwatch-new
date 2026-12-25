import { OrderSummary } from '../../components/common/RepairActivity'
import {
  Check,
  ClipboardList,
  ExternalLink,
  MapPin,
  Navigation,
  X,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import {
  isVerifiedWorkflowStage,
  loadAssignedReports,
  stopStaffLiveSharing,
  updateReportStatusOrQueue,
} from '../../lib/reports'
import { formatErrorMessage } from '../../lib/errors'
import { isOnlineStatus } from '../../lib/offlineQueue'
import { getResilientSession, readRememberedOfflineAccount } from '../../lib/offlineSession'
import { supabase } from '../../lib/supabase'
import { useLanguage } from '../../lib/i18n'
import { OfflinePendingBadge, ReportDemoBadge, ReportPriorityBadge, ReportStatusBadge, ReportTimeline } from '../../components/resident/reportView'
import { ResolutionEvidenceInput } from '../../components/staff/evidenceInput'
import { StaffNotificationsButton } from '../../components/staff/notificationsModal'
import { StaffUpdateFields } from '../../components/staff/updateFields'
import { saveStaffPreference, staffPreferenceDefaults } from '../../lib/staffPreferences'
import { useAssignedReportRefresh } from '../../hooks/useAssignedReportRefresh'
import { Skeleton } from '../../components/ui/skeleton'

// Staff actions map onto the database workflow statuses while displaying the unified
// 5-stage progress lifecycle (Submitted -> Verified -> Dispatched -> Arrived -> Resolved).
const STATUS_OPTIONS = [
  { key: 'verified', label: 'In field (Dispatched / Arrived)', step: '3–4' },
  { key: 'resolved', label: 'Resolved', step: '5' },
]

export default function StaffHome() {
  const { t } = useLanguage()
  const [reports, setReports] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  useAssignedReportRefresh(setReloadKey)
  const [staffName, setStaffName] = useState(() => readRememberedOfflineAccount()?.fullName || '')
  const [userProfile, setUserProfile] = useState(() => {
    const remembered = readRememberedOfflineAccount()
    return remembered?.id
      ? { id: remembered.id, fullName: remembered.fullName || '', teamId: null, teamName: '' }
      : null
  })
  const [isOnDuty, setIsOnDuty] = useState(null)
  const [isSavingDuty, setIsSavingDuty] = useState(false)
  const [showStatusModal, setShowStatusModal] = useState(false)
  const [showNavModal, setShowNavModal] = useState(false)
  const [evidenceFiles, setEvidenceFiles] = useState([])
  const [updateForm, setUpdateForm] = useState({ remarks: '', eta: '' })
  const [selectedStatus, setSelectedStatus] = useState('verified')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [toastMessage, setToastMessage] = useState('')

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

    if (supabase) {
      getResilientSession(supabase).then(async ({ session }) => {
        const user = session?.user
        if (!user || !active) return
        const metaName = user.user_metadata?.full_name || ''
        if (metaName) setStaffName(metaName)
        if (!isOnlineStatus() || session?.isOfflineSession) return
        const { data } = await supabase
          .from('users')
          .select('id, full_name, team_id, teams:team_id(id, name), notification_preferences')
          .eq('id', user.id)
          .maybeSingle()
        if (data && active) {
          const resolvedName = data.full_name || metaName
          setStaffName(resolvedName)
          setIsOnDuty(data.notification_preferences?.staff?.onDuty ?? staffPreferenceDefaults.onDuty)
          setUserProfile({
            id: data.id,
            fullName: resolvedName,
            teamId: data.team_id,
            teamName: data.teams?.name || '',
          })
        }
      }).catch(() => {})
    }

    return () => {
      active = false
    }
  }, [reloadKey])

  const toggleDuty = async () => {
    if (isOnDuty === null || !userProfile?.id || isSavingDuty) return
    const next = !isOnDuty
    setIsSavingDuty(true)
    try {
      await saveStaffPreference(userProfile.id, 'onDuty', next)
      setIsOnDuty(next)
      showToast(next ? t('You are now marked ON DUTY') : t('You are now marked OFF DUTY'))
    } catch {
      showToast(t('Could not save the preference. Try again.'))
    } finally {
      setIsSavingDuty(false)
    }
  }

  // Hero card: the first in-field active job, else the newest submitted assignment.
  const currentJob = useMemo(
    () => reports.find((r) => isVerifiedWorkflowStage(r.tone)) ?? reports.find((r) => r.tone === 'submitted') ?? null,
    [reports],
  )
  const otherJobs = useMemo(
    () => reports.filter((r) => r.id !== currentJob?.id),
    [reports, currentJob],
  )

  const handleSetStatus = async (statusKey) => {
    if (isSubmitting || !currentJob) return
    setIsSubmitting(true)

    try {
      // Keep the job on this account (the RLS policy requires it anyway).
      const updateResult = await updateReportStatusOrQueue(
        currentJob.id,
        statusKey,
        currentJob.assignedStaffId,
        evidenceFiles.length > 0
          ? evidenceFiles.map((file) => ({ file, label: t('Repair evidence'), type: file.type }))
          : [],
        {
          orderId: currentJob.order?.id,
          staffRemarks: updateForm.remarks.trim(),
          restorationEta: updateForm.eta.trim(),
          staffName: userProfile?.fullName || staffName,
          teamName: userProfile?.teamName,
          assignedTeamId: currentJob.assignedTeamId,
        },
      )
      if (!updateResult.queued && statusKey === 'resolved') {
        await stopStaffLiveSharing()
      }
      setEvidenceFiles([])
      setUpdateForm({ remarks: '', eta: '' })
      setShowStatusModal(false)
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

  const currentDestination = currentJob
    ? currentJob.coordinates
      ? `${currentJob.coordinates.latitude},${currentJob.coordinates.longitude}`
      : `Valencia City Bukidnon Brgy. ${currentJob.barangay}`
    : ''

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

      {/* MAIN CONTENT CONTAINER */}
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-xl flex-1 px-4 pb-32 pt-5 md:pb-10">
        {/* USER GREETING */}
        <section className="mb-4">
          <h1 className="text-[clamp(1.35rem,4.8vw,1.75rem)] font-bold leading-tight tracking-[-0.02em] text-brand-navy">
            {t('Hello, {name}', { name: staffName || t('Crew') })}
          </h1>
          <p className="mt-0.5 text-xs font-medium text-brand-muted">Valencia City</p>
        </section>

        {/* ON DUTY STATUS CARD */}
        <section className="pw-card mb-5 flex items-center justify-between gap-3 p-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`size-2.5 rounded-full ${
                  isOnDuty
                    ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,.5)]'
                    : 'bg-brand-line'
                }`}
              />
              <span className="text-sm font-extrabold text-brand-navy">
                {isOnDuty === null ? t('Duty status') : isOnDuty ? t('On duty') : t('Off duty')}
              </span>
            </div>
            <p className="text-xs text-brand-muted font-medium mt-0.5">
              {t('Availability for field work')}
            </p>
          </div>

          {/* Switch Toggle */}
          <button
            type="button"
            role="switch"
            aria-label={t('On duty')}
            aria-checked={isOnDuty === true}
            disabled={isOnDuty === null || isSavingDuty}
            onClick={toggleDuty}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors after:absolute after:inset-x-0 after:-inset-y-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
              isOnDuty ? 'bg-brand-blue' : 'bg-brand-line'
            }`}
          >
            <span
              className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                isOnDuty ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </section>

        {/* CURRENT JOB HERO CARD */}
        {isLoading && (
          <section role="status" className="mb-6 rounded-3xl border border-brand-line bg-white p-5 shadow-xs">
            <span className="sr-only">{t('Loading your current job…')}</span>
            <div className="flex items-center justify-between">
              <Skeleton className="h-6 w-28 rounded-full" />
              <Skeleton className="h-4 w-20" />
            </div>
            <Skeleton className="mt-4 h-6 w-52" />
            <Skeleton className="mt-2 h-4 w-44" />
            <div className="mt-4 flex gap-2">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-24 rounded-full" />
            </div>
            <Skeleton className="mt-4 h-2 w-full rounded-full" />
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Skeleton className="h-11 rounded-2xl" />
              <Skeleton className="h-11 rounded-2xl" />
            </div>
          </section>
        )}

        {!isLoading && loadError && (
          <section className="pw-fade-up mb-6 rounded-3xl border border-brand-line bg-white p-8 text-center">
            <p className="text-sm font-bold text-[#b42318]">{t(loadError)}</p>
            <button type="button" onClick={reload} className="pw-interactive mt-2 text-xs font-bold text-brand-blue underline underline-offset-4 cursor-pointer">
              {t('Try again')}
            </button>
          </section>
        )}

        {!isLoading && !loadError && currentJob && (
          <section className="pw-fade-up relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-blue to-brand-navy p-5 text-white shadow-[0_12px_28px_-6px_rgba(20,38,92,0.34)]">
            {/* Top Badge & Reference Code */}
            <div className="relative z-10 flex items-center justify-between">
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-yellow px-2.5 py-1 text-xs font-bold text-brand-navy shadow-xs">
                <Zap className="size-3 fill-current" />
                <span>{t('Current job')}</span>
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-white/85 tracking-wide">
                {currentJob.id}
              </span>
            </div>

            {/* Job Title */}
            <h2 className="relative z-10 mt-3 text-xl font-bold leading-snug tracking-tight text-white max-w-[22ch]">
              {currentJob.outageType}
            </h2>

            {/* Location line */}
            <div className="relative z-10 mt-2 flex items-start gap-1.5 text-sm leading-5 text-brand-tint">
              <MapPin className="mt-0.5 size-4 shrink-0 text-brand-yellow" aria-hidden="true" />
              <span className="min-w-0 break-words">
                {currentJob.barangay ? t('Brgy. {barangay}', { barangay: currentJob.barangay }) : currentJob.location}
                {currentJob.pinnedLocation ? ` · ${currentJob.pinnedLocation}` : currentJob.landmark ? ` · ${currentJob.landmark}` : ''}
              </span>
            </div>

            {/* Priority + Status badges */}
            <div className="relative z-10 mt-3 flex flex-wrap items-center gap-1.5">
              {currentJob.hasPendingOfflineSync && <OfflinePendingBadge label="Pending sync" />}
              <ReportPriorityBadge priority={currentJob.priority} />
              {currentJob.isDemo && <ReportDemoBadge />}
              <ReportStatusBadge tone={currentJob.tone} status={currentJob.status} />
            </div>

            <OrderSummary report={currentJob} />
            <div className="relative z-10 mt-3">
              <ReportTimeline progress={currentJob.progress} tone={currentJob.tone} inverse />
            </div>

            {/* Action Buttons Row */}
            <div className="relative z-10 mt-6 grid grid-cols-2 gap-3">
              {/* Navigate Button */}
              <button
                type="button"
                onClick={() => setShowNavModal(true)}
                className="pw-interactive flex h-11 items-center justify-center gap-2 rounded-2xl bg-white text-xs sm:text-sm font-bold text-brand-blue shadow-xs hover:bg-brand-paper cursor-pointer"
              >
                <Navigation className="size-4 rotate-45" />
                <span>{t('Navigate')}</span>
              </button>

              {/* Update Status Button */}
              <button
                type="button"
                onClick={() => {
                  setUpdateForm({ remarks: '', eta: currentJob.restorationEta || '' })
                  setSelectedStatus(currentJob.tone === 'resolved' ? 'resolved' : 'verified')
                  setShowStatusModal(true)
                }}
                className="pw-interactive flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-brand-yellow text-xs sm:text-sm font-bold text-brand-navy shadow-xs hover:bg-[#f5cb00] cursor-pointer"
              >
                <span>{t('Update status')}</span>
              </button>
            </div>
          </section>
        )}

        {!isLoading && !loadError && !currentJob && (
          <section className="pw-card pw-fade-up mb-6 border-dashed p-8 text-center">
            <p className="text-sm font-bold text-brand-navy">{t('No active job right now')}</p>
            <p className="mt-1 text-xs text-brand-muted">
              {t('Assignments appear here the moment an administrator assigns a report to you.')}
            </p>
          </section>
        )}

        {/* ASSIGNED TO YOU SECTION */}
        <section>
          <div className="mb-2.5 flex items-center justify-between px-1">
            <h2 className="text-base font-bold text-brand-navy">{t('Assigned to you')}</h2>
            <span className="text-xs font-semibold tabular-nums text-brand-muted">{t('{count} jobs', { count: reports.length })}</span>
          </div>

          <div className="space-y-2.5">
            {otherJobs.map((report, index) => (
              <a
                key={report.id}
                href="/staff/jobs"
                style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }}
                className="pw-card pw-card-interactive pw-fade-up flex items-start gap-3 p-3.5 no-underline"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <ClipboardList className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold leading-snug text-brand-navy break-words">
                      {report.outageType}
                    </h3>
                    <ReportStatusBadge tone={report.tone} status={report.status} />
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-brand-muted truncate">
                    {report.barangay ? t('Brgy. {barangay}', { barangay: report.barangay }) : report.location} · {t('Noticed {time}', { time: report.startedTime || report.date })}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {report.hasPendingOfflineSync && <OfflinePendingBadge label="Pending sync" />}
                    {report.isDemo && <ReportDemoBadge />}
                    <ReportPriorityBadge priority={report.priority} />
                  </div>
                </div>
              </a>
            ))}

            {!isLoading && !loadError && otherJobs.length === 0 && reports.length > 0 && (
              <p className="px-1 text-xs text-brand-muted">{t("That's everything — your current job is the only one assigned to you.")}</p>
            )}

            {!isLoading && !loadError && reports.length === 0 && (
              <div className="rounded-3xl border border-dashed border-brand-line p-6 text-center text-xs text-brand-muted">
                {t('No jobs assigned to you yet.')}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* UPDATE STATUS MODAL */}
      {showStatusModal && currentJob && (
        <div className="pw-modal-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/40 p-0 sm:p-4 backdrop-blur-[2px]">
          <div
            className="pw-modal-panel max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl border border-brand-line bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="home-status-title"
          >
            <div className="flex items-center justify-between border-b border-brand-line pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
                  {currentJob.id}
                </span>
                <h3 id="home-status-title" className="text-base font-extrabold text-brand-navy">{t('Update Job Status')}</h3>
              </div>
              <button
                type="button"
                onClick={() => { setShowStatusModal(false); setEvidenceFiles([]) }}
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
                const current = selectedStatus === option.key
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
              {selectedStatus !== 'resolved' && !updateForm.remarks.trim() && (evidenceFiles.length > 0 || Boolean(currentJob.order)) && <p role="status" className="text-xs text-brand-muted">{t('Add remarks to document repair progress.')}</p>}
              <button type="button" onClick={() => handleSetStatus(selectedStatus)} disabled={isSubmitting || (selectedStatus !== 'resolved' && !updateForm.remarks.trim() && (evidenceFiles.length > 0 || Boolean(currentJob.order)))} className="pw-interactive flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-blue px-4 text-sm font-bold text-white hover:bg-brand-navy disabled:opacity-60 cursor-pointer">{t(isSubmitting ? 'Updating…' : 'Save update')}</button>
              {isSubmitting && (
                <p className="pt-1 text-center text-[11px] font-semibold text-brand-muted">{t('Updating…')}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NAVIGATION MODAL */}
      {showNavModal && currentJob && (
        <div className="pw-modal-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/40 p-0 sm:p-4 backdrop-blur-[2px]">
          <div
            className="pw-modal-panel max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl border border-brand-line bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-label={t('Directions to Site')}
          >
            <div className="flex items-center justify-between border-b border-brand-line pb-3">
              <h3 className="text-base font-extrabold text-brand-navy">{t('Directions to Site')}</h3>
              <button
                type="button"
                onClick={() => setShowNavModal(false)}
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
                  {currentJob.barangay ? t('Brgy. {barangay}', { barangay: currentJob.barangay }) : currentJob.location}
                  {currentJob.pinnedLocation ? ` · ${currentJob.pinnedLocation}` : ''}
                </p>
                <p className="text-brand-muted mt-1 font-medium">
                  {currentJob.coordinates
                    ? t('Using the GPS pin the resident captured{accuracy}.', {
                        accuracy: currentJob.coordinates.accuracy ? ` (±${Math.round(currentJob.coordinates.accuracy)} m)` : '',
                      })
                    : t('No GPS pin — directions search the barangay name.')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`/staff/map?job=${encodeURIComponent(currentJob.id)}`}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-brand-blue font-bold text-white shadow-xs hover:bg-brand-navy"
                >
                  <Navigation className="size-3.5" />
                  <span>{t('Navigate in app')}</span>
                </a>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(currentDestination)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-brand-line font-bold text-brand-ink hover:bg-brand-paper"
                >
                  <ExternalLink className="size-3.5" />
                  <span>{t('Google Maps')}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PERSISTENT BOTTOM NAVIGATION */}
      <PortalMobileNav role="staff" />
    </div>
  )
}
