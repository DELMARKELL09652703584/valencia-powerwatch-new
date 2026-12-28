import { Clock, MapPin, Truck, User, UserCheck, Users as UsersIcon } from 'lucide-react'
import { formatDateTime } from '../../../lib/formatters'
import { useLanguage } from '../../../lib/i18n'
import { getReportStageMeta } from '../../../lib/reports'

export function ReportDetailsGrid({
  report,
  assignedStaffName,
  assignedTeamName,
  resolvedByName,
}) {
  const { t } = useLanguage()
  const submittedFormatted = formatDateTime(report.createdAt, { fallback: report.date || t('Unknown') })
  const noticedText = report.startedTime || report.date || t('Not specified')
  const statusKey = String(report.rawStatus ?? getReportStageMeta(report).dbStatus).toLowerCase()
  const resolvedFormatted =
    statusKey === 'resolved' && report.resolvedAt
      ? formatDateTime(report.resolvedAt, { fallback: null })
      : null

  const isGps = report.pinSource === 'gps'
  const gpsAccuracy = report.coordinates?.accuracy ? Math.round(report.coordinates.accuracy) : null
  const responderLabel = resolvedByName || assignedStaffName

  return (
    <div className="@container overflow-hidden rounded-xl border border-brand-line bg-white shadow-2xs divide-y divide-brand-line/70">
      {/* Row 1: Reporter & Incident Timing */}
      <div className="grid grid-cols-1 divide-y divide-brand-line/60 @[420px]:grid-cols-2 @[420px]:divide-x @[420px]:divide-y-0">
        <div className="min-w-0 px-3 py-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-muted">
            <User className="size-3 shrink-0 text-brand-blue" aria-hidden="true" />
            <span>{t('Reported by')}</span>
          </div>
          <p className="mt-1 text-xs font-bold text-brand-navy break-words">
            {report.residentName || t('Unknown resident')}
          </p>
        </div>

        <div className="min-w-0 px-3 py-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-muted">
            <Clock className="size-3 shrink-0 text-brand-blue" aria-hidden="true" />
            <span>{t('Incident timing')}</span>
          </div>
          <dl className="mt-1 space-y-0.5 text-[11px]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <dt className="shrink-0 font-medium text-brand-muted">{t('First noticed')}</dt>
              <dd className="text-right font-semibold tabular-nums text-brand-navy">
                {noticedText}
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <dt className="shrink-0 font-medium text-brand-muted">{t('Submitted')}</dt>
              <dd className="text-right font-semibold tabular-nums text-brand-navy">
                {submittedFormatted}
              </dd>
            </div>
            {resolvedFormatted && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <dt className="shrink-0 font-medium text-emerald-700">{t('Resolved')}</dt>
                <dd className="text-right font-semibold tabular-nums text-emerald-800">
                  {resolvedFormatted}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {/* Row 2: Location & Pin Details */}
      <div className="divide-y divide-brand-line/60">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-brand-paper/45 px-3 py-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <MapPin className="size-3 shrink-0 text-brand-blue" aria-hidden="true" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
              {t('Location')}
            </span>
            <span className="text-brand-line" aria-hidden="true">·</span>
            <span className="truncate text-xs font-bold text-brand-navy">
              {report.barangay ? `Brgy. ${report.barangay}` : t('Barangay not specified')}
            </span>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${
              isGps
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            <span className={`size-1.5 shrink-0 rounded-full ${isGps ? 'bg-emerald-500' : 'bg-slate-400'}`} />
            {isGps
              ? gpsAccuracy
                ? t('GPS Verified (±{meters}m)', { meters: gpsAccuracy })
                : t('GPS Verified')
              : t('Manual Pin')}
          </span>
        </div>

        <dl className="grid grid-cols-1 divide-y divide-brand-line/60 text-[11px] @[420px]:grid-cols-2 @[420px]:divide-x @[420px]:divide-y-0">
          <div className="min-w-0 px-3 py-2">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
              {t('Purok / sitio')}
            </dt>
            <dd className={`mt-0.5 break-words font-medium ${report.purok ? 'text-brand-navy' : 'italic text-brand-muted'}`}>
              {report.purok || t('Not provided')}
            </dd>
          </div>
          <div className="min-w-0 px-3 py-2">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
              {t('Nearest landmark')}
            </dt>
            <dd className={`mt-0.5 break-words font-medium ${report.landmark ? 'text-brand-navy' : 'italic text-brand-muted'}`}>
              {report.landmark || t('None provided')}
            </dd>
          </div>
          <div className="min-w-0 px-3 py-2">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
              {t('Pinned address')}
            </dt>
            <dd className="mt-0.5 font-medium leading-snug text-brand-navy break-words">
              {report.pinnedLocation || t('Not provided')}
            </dd>
          </div>
        </dl>
      </div>

      {/* Row 3: Field Assignment & Responder */}
      <div className="grid grid-cols-1 divide-y divide-brand-line/60 @[420px]:grid-cols-2 @[420px]:divide-x @[420px]:divide-y-0">
        <div className="min-w-0 px-3 py-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-muted">
            <Truck className="size-3 shrink-0 text-brand-blue" aria-hidden="true" />
            <span>{t('Field team')}</span>
          </div>
          <div className="mt-1">
            {assignedTeamName ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-brand-blue/25 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-brand-blue">
                <UsersIcon className="size-3 shrink-0" aria-hidden="true" />
                <span>{assignedTeamName}</span>
              </span>
            ) : assignedStaffName ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-brand-paper px-2 py-0.5 text-[11px] font-semibold text-brand-muted">
                {t('Direct technician dispatch')}
              </span>
            ) : (
              <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                statusKey === 'rejected' || statusKey === 'pending'
                  ? 'border-slate-200 bg-brand-paper text-slate-600'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}>
                {statusKey === 'rejected'
                  ? t('Not dispatched')
                  : statusKey === 'pending'
                  ? t('Pending verification')
                  : t('Awaiting dispatch')}
              </span>
            )}
          </div>
        </div>

        <div className="min-w-0 px-3 py-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-muted">
            <UserCheck className="size-3 shrink-0 text-brand-blue" aria-hidden="true" />
            <span>{resolvedByName ? t('Resolved by') : t('Assigned technician')}</span>
          </div>
          <div className="mt-1">
            {responderLabel ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 break-words">
                {responderLabel}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md border border-slate-200 bg-brand-paper px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                {assignedTeamName
                  ? t('Team-wide dispatch')
                  : statusKey === 'rejected'
                  ? t('Closed')
                  : t('Unassigned')}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
