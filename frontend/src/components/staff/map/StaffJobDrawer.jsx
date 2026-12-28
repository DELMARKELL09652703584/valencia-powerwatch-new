import { Navigation } from 'lucide-react'
import { useLanguage } from '../../../lib/i18n'
import {
  OfflinePendingBadge,
  ReportDemoBadge,
  ReportStatusBadge,
  ReportTimeline,
} from '../../resident/reportView'
import { ResolutionEvidenceInput } from '../evidenceInput'
import { EvidenceGallery } from '../jobDetails'

/** Bottom sheet drawer summarizing the selected field job, details, evidence upload, and navigation trigger. */
export function StaffJobDrawer({
  cardJob,
  evidenceFiles,
  setEvidenceForJob,
  isSubmitting,
  startNavigation,
  handleMarkResolved,
  destination,
}) {
  const { t } = useLanguage()

  return (
    <aside
      aria-label={t('Job navigation summary')}
      className="absolute inset-x-0 bottom-(--portal-map-inset) z-[510] px-2.5 sm:px-4 pointer-events-none"
    >
      <div className="mx-auto w-full min-w-0 max-w-md pointer-events-auto">
        <div className="pw-fade-up max-h-[min(34dvh,17rem)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl border border-brand-line bg-white/98 p-3 shadow-[0_12px_32px_rgba(20,38,92,0.16)] backdrop-blur-md sm:p-3.5">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <h2 className="min-w-0 flex-1 break-words text-sm font-bold tracking-tight text-brand-navy leading-snug">
              {cardJob.outageType}
            </h2>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
              {cardJob.hasPendingOfflineSync && <OfflinePendingBadge label="Pending sync" />}
              {cardJob.isDemo && <ReportDemoBadge />}
              <ReportStatusBadge tone={cardJob.tone} status={cardJob.status} />
            </div>
          </div>

          <p className="mt-1 line-clamp-2 break-words text-[11px] leading-snug text-brand-muted">
            {cardJob.id} · {cardJob.barangay ? t('Brgy. {barangay}', { barangay: cardJob.barangay }) : cardJob.location} ·{' '}
            {t('Noticed {time}', { time: cardJob.startedTime || cardJob.date })}
          </p>
          <ReportTimeline progress={cardJob.progress} tone={cardJob.tone} />
          {cardJob.tone !== 'resolved' && !cardJob.coordinates && (
            <p className="mt-2 break-words text-[11px] font-semibold text-brand-warning">
              {t('This report has no GPS pin — navigation uses the barangay center.')}
            </p>
          )}

          {cardJob.staffArrivedAt && <p className="mt-2 text-xs font-bold text-emerald-700">{t('Arrival confirmed')}</p>}
          <details className="mt-2 min-w-0 rounded-xl border border-brand-line px-2.5 py-2 text-xs text-brand-ink">
            <summary className="cursor-pointer font-bold text-brand-blue">{t('Report details')}</summary>
            <div className="mt-1.5 space-y-1 break-words select-text">
              <p><strong>{t('Barangay')}:</strong> {cardJob.barangay || '—'}</p>
              <p><strong>{t('Purok / sitio')}:</strong> {cardJob.purok || t('Not provided')}</p>
              <p><strong>{t('Pinned location')}:</strong> {cardJob.pinnedLocation || t('Not provided')}</p>
              <p><strong>{t('Landmark')}:</strong> {cardJob.landmark || t('Not provided')}</p>
              <p><strong>{t('Coordinates')}:</strong> {cardJob.coordinates ? `${cardJob.coordinates.latitude}, ${cardJob.coordinates.longitude}` : t('Not provided')}</p>
              <p className="whitespace-pre-wrap"><strong>{t('Resident notes')}:</strong> {cardJob.notes || t('No notes were added.')}</p>
              <EvidenceGallery photos={cardJob.photos} />
            </div>
          </details>

          {cardJob.tone !== 'resolved' ? (
            <>
              <ResolutionEvidenceInput files={evidenceFiles} onChange={setEvidenceForJob} disabled={isSubmitting} compact />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => startNavigation(cardJob)}
                  className="pw-interactive flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-brand-blue px-3 text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer"
                >
                  <Navigation className="size-4 rotate-45" />
                  <span>{t('Navigate')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleMarkResolved}
                  disabled={isSubmitting}
                  className="pw-interactive flex h-11 items-center justify-center rounded-2xl bg-brand-yellow px-3 text-xs font-bold text-brand-navy shadow-xs hover:bg-[#f5cb00] disabled:opacity-60 cursor-pointer"
                >
                  {cardJob.order ? t('Complete work order') : t('Mark resolved')}
                </button>
              </div>

              <p className="mt-1.5 text-[10px] leading-4 text-brand-muted">
                {t('Directions send your current location and destination to the routing service.')}
              </p>

              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination(cardJob))}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] font-bold text-brand-blue underline underline-offset-4"
              >
                {t('Open in Google Maps')}
              </a>
            </>
          ) : (
            <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-700">
              {t('Resolved — this job needs no further action.')}
            </p>
          )}
        </div>
      </div>
    </aside>
  )
}
