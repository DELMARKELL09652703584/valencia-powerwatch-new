import { useState } from 'react'
import {
  Clock,
  FileText,
  Flag,
  MapPin,
  Megaphone,
  Sparkles,
  Truck,
  Users as UsersIcon,
} from 'lucide-react'
import { sameIncident } from '../../../lib/incidents'
import { useLanguage } from '../../../lib/i18n'
import { getReportStageMeta } from '../../../lib/reports'
import { formatDateTime } from '../../../lib/formatters'
import { recommendDispatchAndEta } from '../../../lib/adminAiAssistant'
import {
  ReportDemoBadge,
  ReportPriorityBadge,
  ReportStatusBadge,
  ReportTimeline,
} from '../../resident/reportView'
import { RepairHistory } from '../../common/RepairActivity'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../ui/dialog'
import { Separator } from '../../ui/separator'
import { IncidentReview } from './IncidentReview'
import { RepairOrders } from './RepairOrders'
import { ReportDetailsGrid } from './ReportDetailsGrid'
import { ReportEvidenceForensics } from './ReportEvidenceForensics'
import { ReportEvidenceGallery } from './ReportEvidenceGallery'
import { ReportLocationMap } from './ReportLocationMap'
import { ReportReviewFooter } from './ReportReviewFooter'

export { ReportDetailsGrid }

function formatShortDateTime(value, fallback = '—') {
  return formatDateTime(value, { fallback })
}

export function ReportReviewDialog({
  reports = [],
  onOrders,
  selectedReport,
  onClose,
  staff,
  staffNames,
  staffId,
  setStaffId,
  teams = [],
  teamNames = {},
  teamId = '',
  setTeamId,
  isSubmitting,
  actionError,
  confirmingReject,
  setConfirmingReject,
  detectedClusters = [],
  onVerify,
  onReject,
  onAssignStaff,
  onDispatchTeam,
  onToggleDuplicateFlag,
}) {
  const { t } = useLanguage()
  const [related, setRelated] = useState([])
  const [isGeneratingDispatch, setIsGeneratingDispatch] = useState(false)
  const [dispatchRecommendation, setDispatchRecommendation] = useState(null)

  if (!selectedReport) return null

  const statusKey = String(
    selectedReport.rawStatus ?? getReportStageMeta(selectedReport).dbStatus,
  ).toLowerCase()
  const candidates = reports.filter(row => sameIncident(selectedReport, row))
  const matchedCluster = detectedClusters.find(
    (c) => c.masterReportId === selectedReport.id || c.duplicateIds?.includes(selectedReport.id),
  )
  const isMaster = matchedCluster?.masterReportId === selectedReport.id

  const resolvedByName =
    (selectedReport.resolvedByStaffId && staffNames[selectedReport.resolvedByStaffId]) ||
    selectedReport.photos?.find((photo) => photo.uploadedBy === 'staff' && photo.uploadedByName)
      ?.uploadedByName ||
    null

  const handleGetAiDispatch = async () => {
    if (isGeneratingDispatch || !selectedReport) return
    setIsGeneratingDispatch(true)
    try {
      const rec = await recommendDispatchAndEta({ report: selectedReport, availableStaff: staff })
      if (rec) {
        setDispatchRecommendation(rec)
        if (rec.recommendedStaffId && !staffId) {
          setStaffId(rec.recommendedStaffId)
        }
      }
    } catch {
      // Graceful fallback
    } finally {
      setIsGeneratingDispatch(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="w-[calc(100%-1rem)] sm:max-w-[94vw] md:max-w-[1240px] lg:max-w-[1300px] h-[min(780px,92dvh)] max-h-[calc(100dvh-1rem)] p-0 gap-0 overflow-hidden rounded-2xl border border-brand-line bg-white shadow-2xl ring-0 flex flex-col">
        <div className="grid h-full min-h-0 w-full flex-1 grid-cols-1 grid-rows-[minmax(8rem,25dvh)_minmax(0,1fr)] md:grid-rows-1 md:grid-cols-[55%_45%] lg:grid-cols-[60%_40%] overflow-hidden">
          {/* Left Column: Interactive Map & Incident Geolocation */}
          <div className="relative z-0 h-full min-h-0 w-full overflow-hidden border-b border-brand-line bg-[#e5e9f6] md:border-b-0 md:border-r">
            <ReportLocationMap report={selectedReport} teams={teams} fill />
          </div>

          {/* Right Column: Incident Dossier, Operations & Dispatch Console */}
          <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-white">
            {/* Header: Core Ticket Identity & Status Lifecycle */}
            <header className="shrink-0 border-b border-brand-line bg-brand-paper/40 px-5 py-3.5 pr-12">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant="outline"
                    className="h-auto rounded-md border-brand-line bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-brand-navy"
                  >
                    {selectedReport.id}
                  </Badge>
                  <ReportPriorityBadge priority={selectedReport.priority} />
                  {selectedReport.isDemo && <ReportDemoBadge />}
                  <ReportStatusBadge
                    tone={selectedReport.tone}
                    status={selectedReport.status}
                  />
                  {selectedReport.isDuplicate && (
                    <Badge
                      variant="outline"
                      className="h-auto gap-1 rounded-full border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800"
                    >
                      <Flag className="size-2.5" aria-hidden="true" />
                      Duplicate
                    </Badge>
                  )}
                </div>

                <DialogTitle className="mt-2 text-xl font-bold leading-tight tracking-[-0.02em] text-brand-navy">
                  {selectedReport.outageType}
                </DialogTitle>
                <DialogDescription className="mt-1 flex items-center gap-1.5 text-xs font-medium text-brand-muted">
                  <MapPin className="size-3.5 shrink-0 text-brand-blue" aria-hidden="true" />
                  <span className="truncate">
                    {selectedReport.location} · First noticed{' '}
                    {selectedReport.startedTime || selectedReport.date}
                  </span>
                </DialogDescription>

                <div className="mt-1">
                  <ReportTimeline
                    progress={selectedReport.progress ?? 1}
                    tone={selectedReport.tone}
                  />
                </div>
              </div>
            </header>

            {/* Scrollable Dossier Body */}
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {/* Duplicate Cluster Banner */}
              {matchedCluster && (
                <div className="pw-fade-up rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-bold text-amber-900 text-xs">
                      <Sparkles className="size-3.5 text-amber-600" aria-hidden="true" />
                      {t('Suggested match')} {matchedCluster.confidence != null && Math.round(matchedCluster.confidence * 100) + '%'}
                    </span>
                    <Badge className="bg-amber-200 text-amber-900 border-0 text-[10px] font-bold">
                      {isMaster ? 'Master Incident' : 'Duplicate Candidate'}
                    </Badge>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-800">
                    {matchedCluster.reason}
                  </p>
                  {!selectedReport.isDuplicate && !isMaster && (
                    <div className="flex items-center justify-between pt-1.5 border-t border-amber-200/60">
                      <span className="font-mono text-[10px] text-amber-700">
                        Primary Incident: #{matchedCluster.masterReportId}
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        onClick={onToggleDuplicateFlag}
                        disabled={isSubmitting || Boolean(selectedReport.masterReference)}
                        className="h-6 rounded-md bg-amber-600 px-2.5 text-[10px] font-bold text-white hover:bg-amber-700 cursor-pointer"
                      >
                        Flag as Duplicate
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Section 1: Report Summary Metadata */}
              <section>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                    <FileText className="size-3.5 text-brand-blue" aria-hidden="true" />
                    <span>{t('Report Summary')}</span>
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={onToggleDuplicateFlag}
                      disabled={isSubmitting || Boolean(selectedReport.masterReference)}
                      className={`pw-interactive h-7.5 gap-1 rounded-xl px-2.5 text-[11px] font-bold cursor-pointer ${
                        selectedReport.isDuplicate
                          ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-brand-line bg-white text-brand-muted hover:bg-brand-paper hover:text-brand-ink'
                      }`}
                    >
                      <Flag className="size-3" aria-hidden="true" />
                      {selectedReport.isDuplicate
                        ? t('Remove duplicate flag')
                        : t('Flag as duplicate')}
                    </Button>
                  </div>
                </div>
                <div className="mt-2.5">
                  <ReportDetailsGrid
                    report={selectedReport}
                    assignedStaffName={
                      selectedReport.staffIds?.length
                        ? selectedReport.staffIds.map((id) => staffNames[id]).filter(Boolean).join(', ')
                        : staffNames[selectedReport.assignedStaffId]
                    }
                    assignedTeamName={
                      selectedReport.teamIds?.length
                        ? selectedReport.teamIds.map((id) => teamNames[id]).filter(Boolean).join(', ')
                        : teamNames[selectedReport.assignedTeamId]
                    }
                    resolvedByName={resolvedByName}
                  />
                </div>
              </section>

              <Separator className="bg-brand-line" />

              <IncidentReview teamNames={teamNames} staffNames={staffNames} report={selectedReport} candidates={candidates} related={related} setRelated={setRelated} busy={isSubmitting} onVerify={onVerify} />
              <RepairHistory report={selectedReport} />
              {/* Section 2: Resident Description & Notes */}
              <section>
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                  Resident Description & Notes
                </h3>
                {selectedReport.notes ? (
                  <div className="mt-2 rounded-xl border border-brand-line/80 bg-brand-paper/35 p-3.5 text-xs font-medium leading-relaxed text-brand-ink whitespace-pre-wrap">
                    {selectedReport.notes}
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-brand-muted italic">
                    No additional notes or description were provided by the resident.
                  </p>
                )}
              </section>

              {/* Section 3: Field Staff Updates (If Present) */}
              {selectedReport.staffArrivedAt && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  Staff confirmed arrival at the reported pin · {formatShortDateTime(selectedReport.staffArrivedAt)}
                </div>
              )}
              {(selectedReport.staffRemarks || selectedReport.restorationEta) && (
                <>
                  <Separator className="bg-brand-line" />
                  <section>
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                      Field Staff Updates
                    </h3>
                    <div className="mt-2.5 rounded-xl border border-brand-blue/20 bg-[#e5e9f6]/50 p-3.5 space-y-1.5 text-xs">
                      {selectedReport.restorationEta && (
                        <p className="font-bold text-brand-navy">
                          Estimated Restoration: {selectedReport.restorationEta}
                        </p>
                      )}
                      {selectedReport.staffRemarks && (
                        <p className="whitespace-pre-wrap font-medium leading-relaxed text-brand-ink">
                          {selectedReport.staffRemarks}
                        </p>
                      )}
                    </div>
                  </section>
                </>
              )}

              {/* Section 4: Field Operations & Dispatch Command (When Verified) */}
              {statusKey === 'verified' && !selectedReport.masterReference && (
                <>
                  <Separator className="bg-brand-line" />
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                        <Truck className="size-3.5 text-brand-blue" aria-hidden="true" />
                        Field Operations & Dispatch Command
                      </h3>
                      {selectedReport.assignedTeamId && teamNames[selectedReport.assignedTeamId] && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-blue">
                          <span className="size-2 rounded-full bg-brand-blue animate-pulse" />
                          Assigned to {teamNames[selectedReport.assignedTeamId]}
                        </span>
                      )}
                    </div>

                    {/* AI Dispatch Guidance (compact bar, expands on analysis) */}
                    <div className="rounded-xl border border-amber-200/90 bg-amber-50/70 px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-brand-navy">
                          <Sparkles className="size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                          <span>AI Dispatch Guidance</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={`/admin/announcements?barangay=${encodeURIComponent(selectedReport.barangay || '')}&cause=${encodeURIComponent(selectedReport.outageType || '')}`}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-brand-blue/25 bg-white px-2.5 text-[11px] font-bold text-brand-blue hover:bg-blue-50"
                          >
                            <Megaphone className="size-3" aria-hidden="true" />
                            Draft Advisory
                          </a>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={handleGetAiDispatch}
                            disabled={isGeneratingDispatch}
                            className="h-7 gap-1 rounded-lg border-amber-300 bg-white px-2.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer shadow-2xs"
                          >
                            <Sparkles className={`size-3 ${isGeneratingDispatch ? 'animate-spin' : ''}`} aria-hidden="true" />
                            {isGeneratingDispatch ? 'Analyzing…' : dispatchRecommendation ? 'Re-analyze' : 'Analyze Dispatch'}
                          </Button>
                        </div>
                      </div>

                      {dispatchRecommendation && (
                        <div className="pw-fade-up mt-2 space-y-1.5 border-t border-amber-200/70 pt-2 text-xs">
                          <div className="flex items-center gap-1.5 font-semibold text-brand-navy">
                            <Clock className="size-3.5 text-brand-blue" aria-hidden="true" />
                            <span>Suggested Repair ETA: <strong className="text-amber-900">{dispatchRecommendation.suggestedEta}</strong></span>
                          </div>
                          <div className="rounded-lg border border-amber-200/60 bg-white/85 p-2 text-brand-ink leading-relaxed">
                            <p className="font-semibold text-brand-navy text-[11px]">Recommended Lineman Instructions:</p>
                            <p className="mt-0.5 text-xs text-brand-ink">{dispatchRecommendation.suggestedRemarks}</p>
                          </div>
                          <p className="text-[11px] text-brand-muted italic">
                            {dispatchRecommendation.reasoning}
                          </p>
                        </div>
                      )}
                    </div>

                    {selectedReport.managed ? (
                      <RepairOrders report={selectedReport} staff={staff} teams={teams} busy={isSubmitting} save={onOrders} />
                    ) : (
                    <div className="rounded-xl border border-brand-line bg-brand-paper/30 p-4 space-y-3">
                      <div>
                        <label
                          htmlFor="assign-team-select"
                          className="block text-xs font-bold text-brand-navy"
                        >
                          {selectedReport.assignedTeamId ? 'Reassign Field Team' : 'Dispatch Field Team (Recommended)'}
                        </label>
                        <p className="mt-0.5 text-[11px] text-brand-muted">
                          Every technician in the assigned team will receive this dispatch, view route guidance, and submit resolution photos.
                        </p>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <select
                          id="assign-team-select"
                          value={teamId}
                          onChange={(event) => setTeamId(event.target.value)}
                          className="h-10 min-w-0 flex-1 rounded-xl border border-brand-line bg-white px-3 text-xs font-semibold text-brand-ink shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue cursor-pointer"
                        >
                          <option value="">Select a field crew team…</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.memberCount || 0} crew · {t.activeJobCount || 0} active jobs)
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          onClick={onDispatchTeam}
                          disabled={isSubmitting || !teamId || teams.length === 0}
                          className="h-10 shrink-0 gap-1.5 rounded-xl bg-brand-blue px-5 text-xs font-bold text-white shadow-sm hover:bg-brand-navy cursor-pointer transition-colors"
                        >
                          <UsersIcon className="size-4" aria-hidden="true" />
                          <span>{selectedReport.assignedTeamId ? 'Reassign Team' : 'Dispatch Team'}</span>
                        </Button>
                      </div>

                      {/* Secondary: Individual staff assignment override */}
                      <div className="pt-2 border-t border-brand-line/60">
                        <details className="group">
                          <summary className="text-[11px] font-semibold text-brand-muted hover:text-brand-navy cursor-pointer select-none">
                            Or assign to a specific individual lineman
                          </summary>
                          <div className="mt-2.5 flex flex-col sm:flex-row gap-2">
                            <select
                              id="assign-staff-select"
                              value={staffId}
                              onChange={(event) => setStaffId(event.target.value)}
                              className="h-9 min-w-0 flex-1 rounded-lg border border-brand-line bg-white px-2.5 text-xs font-medium text-brand-ink cursor-pointer"
                            >
                              <option value="">Select individual staff…</option>
                              {staff.map((member) => (
                                <option key={member.id} value={member.id}>
                                  {member.full_name || member.email}
                                </option>
                              ))}
                            </select>
                            <Button
                              type="button"
                              size="sm"
                              onClick={onAssignStaff}
                              disabled={isSubmitting || !staffId}
                              className="h-9 rounded-lg text-xs font-bold cursor-pointer"
                            >
                              Assign Staff
                            </Button>
                          </div>
                        </details>
                      </div>
                    </div>
                    )}
                  </section>
                </>
              )}

              {/* Section 5: Attached Evidence */}
              <Separator className="bg-brand-line" />
              <section>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                    Attached Evidence ({selectedReport.photos?.length ?? 0})
                  </h3>
                  {(selectedReport.photos?.length ?? 0) > 0 && (
                    <span className="text-[11px] font-medium text-brand-muted">
                      Click photo to enlarge
                    </span>
                  )}
                </div>
                <ReportEvidenceGallery key={selectedReport.id} report={selectedReport} />
              </section>

              {/* Section 6: AI Evidence Security & Forensics */}
              {selectedReport.aiVerification && (
                <>
                  <Separator className="bg-brand-line" />
                  <ReportEvidenceForensics aiVerification={selectedReport.aiVerification} />
                </>
              )}
            </div>

            <ReportReviewFooter
              selectedReport={selectedReport}
              statusKey={statusKey}
              confirmingReject={confirmingReject}
              setConfirmingReject={setConfirmingReject}
              isSubmitting={isSubmitting}
              related={related}
              staffNames={staffNames}
              teamNames={teamNames}
              resolvedByName={resolvedByName}
              actionError={actionError}
              onVerify={onVerify}
              onReject={onReject}
              onClose={onClose}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
