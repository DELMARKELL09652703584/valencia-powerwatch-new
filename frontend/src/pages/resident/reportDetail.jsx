import { IssueTags } from '../../components/common/IncidentFields'
import { ResidentWork } from '../../components/common/RepairActivity'
import { useIncidentRefresh } from '../../lib/useIncidentRefresh'
import { ChevronLeft, Copy, Image as ImageIcon, MapPin, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Skeleton } from '../../components/ui/skeleton'
import { OfflineSyncBanner } from '../../components/common/OfflineSyncBanner'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { useLanguage } from '../../lib/i18n'
import { OFFLINE_SYNC_COMPLETE_EVENT } from '../../lib/offlineQueue'
import { navigateTo } from '../../lib/offlineSession'
import { getReportStageMeta, isVerifiedWorkflowStage, loadReport } from '../../lib/reports'
import {
  OfflinePendingBadge,
  ReportDemoBadge,
  ReportDuplicateBadge,
  ReportPriorityBadge,
  ReportStatusBadge,
  ReportTimeline,
} from '../../components/resident/reportView'
import StaffTrackingMap from '../../components/resident/StaffTrackingMap'

function submittedAt(report, locale, t) {
  if (report.createdAt) {
    return new Date(report.createdAt).toLocaleString(locale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  }

  return report.date || t('Unknown')
}

function pinLabel(report, t) {
  if (report.pinSource !== 'gps') return t('Placed manually')
  const accuracy = report.coordinates?.accuracy
  return accuracy ? t('GPS, about {meters} m', { meters: Math.round(accuracy) }) : t('GPS')
}

export default function ResidentReportDetail({ reportId }) {
  const { t, locale } = useLanguage()
  const [report, setReport] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useIncidentRefresh(report?.managed ? reportId : null, async () => {
    const latest = await loadReport(reportId)
    if (latest?.id === reportId) setReport(previous => previous?.id === latest.id ? latest : previous)
  })
  useEffect(() => {
    let active = true

    loadReport(reportId)
      .then((savedReport) => {
        if (active) setReport(savedReport)
      })
      .catch(() => {
        if (active) {
          setReport(null)
          setLoadError('We could not load this report. Check your connection and try again.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reportId, reloadKey])

  useEffect(() => {
    const onSynced = (event) => {
      const synced = event?.detail?.syncedItems?.find(
        (entry) => entry.kind === 'resident_report' && entry.offlineReference === reportId && entry.reference,
      )
      if (synced?.reference) {
        navigateTo(`/community/reports/${synced.reference}`, { replace: true })
      }
    }
    window.addEventListener(OFFLINE_SYNC_COMPLETE_EVENT, onSynced)
    return () => window.removeEventListener(OFFLINE_SYNC_COMPLETE_EVENT, onSynced)
  }, [reportId])

  const retryLoad = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  const photos = (report?.photos ?? []).filter((photo) => photo.dataUrl)

  return (
    <div className="min-h-screen overflow-x-clip bg-brand-paper text-brand-navy">
      <header className="sticky top-0 z-20 border-b border-brand-line/90 bg-white/95 px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur-lg sm:px-5">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
          <a href="/community/reports" className="pw-interactive grid size-9 place-items-center rounded-xl border border-brand-line/80 bg-white text-brand-navy hover:bg-brand-paper" aria-label={t('Back to reports')}>
            <ChevronLeft className="size-4.5" aria-hidden="true" />
          </a>
          <h1 className="text-[15px] font-bold tracking-tight text-brand-navy">{t('Report details')}</h1>
          <a href="/community" className="pw-interactive grid size-9 place-items-center rounded-xl border border-brand-line/80 bg-white text-brand-muted hover:bg-brand-paper hover:text-brand-navy" aria-label={t('Close')}>
            <X className="size-4.5" aria-hidden="true" />
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-3.5 pb-32 pt-5 sm:px-5 sm:pt-7 md:pb-10">
        <OfflineSyncBanner compact className="mb-3" />
        {isLoading && (
          <div role="status" aria-busy="true" className="pw-card space-y-3 p-5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="mt-4 h-10 w-full rounded-xl" />
            <span className="sr-only">{t('Loading report…')}</span>
          </div>
        )}

        {!isLoading && !report && (
          <div className="pw-fade-up rounded-2xl border border-dashed border-brand-line bg-white px-5 py-10 text-center">
            <ImageIcon className="mx-auto size-8 text-brand-muted" aria-hidden="true" />
            <p className="mt-3 text-sm font-bold text-brand-muted">{loadError ? t(loadError) : t('This report could not be found.')}</p>
            {loadError ? (
              <button type="button" className="mt-2 text-xs font-bold text-brand-blue underline underline-offset-4" onClick={retryLoad}>{t('Try again')}</button>
            ) : (
              <a href="/community/reports" className="mt-2 inline-block text-xs font-bold text-brand-blue underline underline-offset-4">{t('Back to my reports')}</a>
            )}
          </div>
        )}

        {!isLoading && report && (
          <div className="pw-fade-up space-y-3.5 sm:space-y-4">
            <article className="pw-card p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold tracking-[.03em] text-brand-muted tabular-nums">{report.id}</span>
                  <h2 className="mt-1 text-base font-bold leading-snug text-brand-navy sm:text-lg">
                    {t('{type} in Brgy. {barangay}', { type: t(report.outageType), barangay: report.barangay })}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-brand-muted">
                    <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-brand-blue" aria-hidden="true" />{t('Brgy. {barangay}', { barangay: report.barangay })}</span>
                    <span>·</span>
                    <span>{new Date(report.createdAt).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                  {report.isOfflinePending && <OfflinePendingBadge status={report.offlineStatus} />}
                  <ReportPriorityBadge priority={report.priority} />
                  {report.isDemo && <ReportDemoBadge />}
                  {report.isDuplicate && <ReportDuplicateBadge />}
                  <ReportStatusBadge tone={report.tone} status={report.status} />
                </div>
              </div>
              <p className="mt-3 max-w-[60ch] text-xs leading-5 text-brand-muted sm:text-sm sm:leading-6">
                {t('Reported at {time}. {summary}', {
                  time: new Date(report.createdAt).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }),
                  summary: t(getReportStageMeta(report).summary),
                })}
              </p>
              <ReportTimeline progress={report.progress ?? 1} tone={report.tone} />
              {report.staffArrivedAt && (
                <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  {t('A field staff member confirmed arrival at the reported pin.')}
                </p>
              )}
              {report.masterReference && (
                <div
                  role="note"
                  className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-950"
                >
                  <Copy className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <div className="min-w-0 text-[11px] leading-4 sm:text-xs sm:leading-5">
                    <p className="font-bold">{t('Linked to incident {id}', { id: report.masterReference })}</p>
                    <p className="mt-0.5 text-amber-900/90">
                      {t('An administrator linked this report to an existing incident in the same area so field crews can coordinate a single response. Updates on the incident still apply here.')}
                    </p>
                  </div>
                </div>
              )}
            </article>
            <ResidentWork report={report} />
            {!report.masterReference && isVerifiedWorkflowStage(report.tone) && <StaffTrackingMap report={report} />}

            <section className="pw-card p-4 sm:p-5" aria-labelledby="report-info-heading">
              <h2 id="report-info-heading" className="text-sm font-bold text-brand-navy">{t('What you reported')}</h2>
              <IssueTags value={report.issueTags} />
              <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                {[
                  [t('Type'), t(report.outageType)],
                  [t('Noticed'), report.startedTime],
                  [t('Barangay'), report.barangay ? t('Brgy. {barangay}', { barangay: report.barangay }) : null],
                  [t('Pinned location'), report.pinnedLocation || null],
                  [t('Landmark'), report.landmark || t('Not provided')],
                  [t('Location pin'), pinLabel(report, t)],
                  [t('Submitted'), submittedAt(report, locale, t)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-brand-paper/55 px-3 py-2">
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">{label}</dt>
                    <dd className="mt-0.5 font-semibold text-brand-navy break-words">{value || t('Not provided')}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="pw-card p-4 sm:p-5" aria-labelledby="report-notes-heading">
              <h2 id="report-notes-heading" className="text-sm font-bold text-brand-navy">{t('Notes')}</h2>
              <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-brand-muted sm:text-sm sm:leading-6">{report.notes || t('No additional notes.')}</p>
            </section>

            <section className="pw-card p-4 sm:p-5" aria-labelledby="report-evidence-heading">
              <h2 id="report-evidence-heading" className="text-sm font-bold text-brand-navy">{t('Evidence')}</h2>
              {(report.photos ?? []).length === 0 ? (
                <p className="mt-2 text-xs text-brand-muted sm:text-sm">{t('No evidence was attached.')}</p>
              ) : photos.length === 0 ? (
                <p className="mt-2 text-xs text-brand-muted sm:text-sm">{t('Evidence could not be loaded.')}</p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {photos.map((photo, index) => (
                    photo.kind === 'video' ? (
                      <video
                        key={photo.id}
                        src={photo.dataUrl}
                        controls
                        playsInline
                        preload="metadata"
                        aria-label={photo.label || t('Report video {number}', { number: index + 1 })}
                        className="h-40 w-auto max-w-full rounded-xl border border-brand-line bg-black"
                      />
                    ) : (
                      <img key={photo.id} src={photo.dataUrl} alt={photo.label || t('Report photo {number}', { number: index + 1 })} className="size-24 rounded-xl border border-brand-line object-cover" />
                    )
                  ))}
                </div>
              )}
            </section>

            <div className="grid gap-2.5 pt-1">
              <a href="/community/reports/new" className="pw-interactive flex min-h-12 items-center justify-center rounded-2xl bg-brand-blue px-4 text-sm font-bold text-white no-underline shadow-[0_6px_16px_-4px_rgba(36,68,154,0.34)] hover:bg-brand-navy">
                {t('Report another interruption')}
              </a>

              {report.status === 'Resolved' && (
                <a href={`/community/feedback?report=${encodeURIComponent(report.id)}`} className="pw-interactive flex min-h-12 items-center justify-center rounded-2xl bg-brand-yellow px-4 text-sm font-extrabold text-brand-navy no-underline shadow-[0_6px_16px_-4px_rgba(234,179,8,0.45)] hover:bg-[#f5cb00]">
                  {t('Rate this response')}
                </a>
              )}
            </div>
          </div>
        )}
      </main>

      <PortalMobileNav role="resident" />
    </div>
  )
}
