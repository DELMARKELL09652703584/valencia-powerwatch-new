import { Check, ChevronRight, CloudOff, Copy, FilePlus2, Flag, FlaskConical, RefreshCw } from 'lucide-react'
import { Badge } from '../ui/badge'
import { useLanguage } from '../../lib/i18n'
import { getReportStageMeta, priorityLabels } from '../../lib/reports'

const toneClasses = {
  submitted: 'bg-amber-100 text-amber-900 border-amber-300/80',
  pending: 'bg-amber-100 text-amber-900 border-amber-300/80',
  verified: 'bg-sky-50 text-sky-800 border-sky-200',
  dispatched: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  arrived: 'bg-teal-50 text-teal-800 border-teal-200',
  resolved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',
}

export function ReportOutageLink() {
  const { t } = useLanguage()
  return (
    <a
      href="/community/reports/new"
      className="group mb-4 flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-brand-yellow px-4 text-sm font-bold text-brand-navy no-underline shadow-[0_6px_18px_-4px_rgba(234,179,8,0.45)] transition-all hover:bg-[#f7cd00] active:scale-[0.99] sm:mb-5"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-navy/10">
          <FilePlus2 className="size-4.5" aria-hidden="true" />
        </span>
        <span>{t('Report an interruption')}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </a>
  )
}

export function ReportStatusBadge({ tone, status }) {
  const { t } = useLanguage()
  const meta = getReportStageMeta(tone ?? status)
  const label = status ?? meta.label
  const showCheck = meta.key === 'verified' || meta.key === 'arrived' || meta.key === 'resolved'

  return (
    <Badge
      variant="outline"
      className={`h-auto shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors duration-200 ${toneClasses[meta.key] ?? toneClasses[tone] ?? 'bg-[#e5e9f6] text-brand-muted border-brand-line'}`}
    >
      {showCheck && <Check className="mr-0.5 inline size-3" strokeWidth={3} aria-hidden="true" />}
      {t(label)}
    </Badge>
  )
}

export function ReportDemoBadge({ label = 'Sample / Demo' }) {
  const { t } = useLanguage()
  return (
    <Badge
      variant="outline"
      className="h-auto shrink-0 rounded-full border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-800"
    >
      <FlaskConical className="mr-0.5 inline size-2.5" strokeWidth={2.25} aria-hidden="true" />
      {t(label)}
    </Badge>
  )
}

export function ReportDuplicateBadge() {
  const { t } = useLanguage()
  return (
    <Badge
      variant="outline"
      className="h-auto shrink-0 rounded-full border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900"
    >
      <Copy className="mr-0.5 inline size-3" strokeWidth={2.25} aria-hidden="true" />
      {t('Duplicate')}
    </Badge>
  )
}

export function OfflinePendingBadge({ status = 'pending', label } = {}) {
  const { t } = useLanguage()
  const isFailed = status === 'failed'
  const isSyncing = status === 'syncing'
  const text = label ?? (isFailed ? 'Sync failed' : isSyncing ? 'Syncing…' : 'Pending sync')
  return (
    <Badge
      variant="outline"
      className={`h-auto shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
        isFailed
          ? 'border-[#f3c7c3] bg-[#fef3f2] text-[#b42318]'
          : isSyncing
            ? 'border-brand-blue/30 bg-[#eef3ff] text-brand-blue'
            : 'border-amber-300 bg-amber-50 text-amber-900'
      }`}
    >
      {isSyncing
        ? <RefreshCw className="mr-0.5 inline size-3 animate-spin" strokeWidth={2.25} aria-hidden="true" />
        : <CloudOff className="mr-0.5 inline size-3" strokeWidth={2.25} aria-hidden="true" />}
      {t(text)}
    </Badge>
  )
}

const priorityClasses = {
  high: 'bg-rose-50 text-rose-800 border-rose-200',
  medium: 'bg-amber-100 text-amber-900 border-amber-300/80',
  low: 'bg-slate-100 text-slate-700 border-slate-200',
}

export function ReportPriorityBadge({ priority = 'medium' }) {
  const { t } = useLanguage()
  const key = String(priority).toLowerCase()
  return (
    <Badge
      variant="outline"
      className={`h-auto shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${priorityClasses[key] ?? priorityClasses.medium}`}
    >
      {t(priorityLabels[key] ?? key)}
    </Badge>
  )
}

export function ReportTimeline({ progress = 1, tone = '', inverse = false }) {
  const { t } = useLanguage()
  const steps = ['Submitted', 'Verified', 'Dispatched', 'Arrived', 'Resolved']
  const isRejected = tone === 'rejected' || progress <= 0

  if (isRejected) {
    return (
      <div className={`mt-4 border-t pt-3 ${inverse ? 'border-white/20' : 'border-brand-line'}`}>
        <div
          className={`flex items-center justify-between rounded-xl px-3 py-2 text-[11px] font-bold ${
            inverse ? 'bg-red-500/20 text-red-100' : 'bg-red-50 text-[#b42318]'
          }`}
        >
          <span>{t('Report closed')}</span>
          <span>{t('Rejected')}</span>
        </div>
      </div>
    )
  }

  const clampedProgress = Math.max(1, Math.min(steps.length, Number(progress) || 1))
  const fillPercent = ((clampedProgress - 1) / (steps.length - 1)) * 100

  return (
    <div className={`mt-4 border-t pt-3 ${inverse ? 'border-white/20' : 'border-brand-line'}`}>
      <div className="relative grid grid-cols-5 items-start">
        <div
          className={`absolute left-[10%] right-[10%] top-2.5 h-0.5 ${inverse ? 'bg-white/25' : 'bg-brand-line'}`}
          aria-hidden="true"
        >
          <div
            className={`h-full transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${inverse ? 'bg-brand-yellow' : 'bg-brand-blue'}`}
            style={{ width: `${fillPercent}%` }}
          />
        </div>
        {steps.map((step, index) => {
          const stepNum = index + 1
          const passed = stepNum < clampedProgress || (clampedProgress === steps.length && stepNum === steps.length)
          const current = stepNum === clampedProgress && clampedProgress < steps.length
          return (
            <div
              key={step}
              aria-current={current || (clampedProgress === steps.length && stepNum === steps.length) ? 'step' : undefined}
              className="relative z-10 flex min-w-0 flex-col items-center gap-1 px-0.5 text-center"
            >
              <span className="relative grid size-5 place-items-center">
                {current && (
                  <span
                    aria-hidden="true"
                    className={`pw-beacon absolute inset-0 rounded-full ${inverse ? 'bg-brand-yellow' : 'bg-brand-yellow/80'}`}
                  />
                )}
                <span
                  className={`relative grid size-5 place-items-center rounded-full border text-[10px] font-extrabold transition-all duration-300 ${
                    passed
                      ? inverse
                        ? 'border-brand-yellow bg-brand-yellow text-brand-navy'
                        : 'border-brand-blue bg-brand-blue text-white'
                      : current
                        ? inverse
                          ? 'border-brand-yellow bg-white text-brand-navy ring-2 ring-brand-yellow/40'
                          : 'border-brand-yellow bg-brand-yellow text-brand-navy ring-2 ring-brand-yellow/35'
                        : inverse
                          ? 'border-white/40 bg-brand-blue text-white/75'
                          : 'border-brand-line bg-white text-brand-muted'
                  }`}
                >
                  {passed ? <Check className="size-3" strokeWidth={3} aria-hidden="true" /> : stepNum}
                </span>
              </span>
              <span
                className={`w-full truncate text-[9px] leading-tight sm:text-[10px] ${
                  passed || current
                    ? inverse
                      ? 'font-extrabold text-white'
                      : 'font-bold text-brand-navy'
                    : inverse
                      ? 'font-semibold text-white/75'
                      : 'font-semibold text-brand-muted'
                }`}
              >
                {t(step)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function AlreadyReportedBadge() {
  const { t } = useLanguage()
  return (
    <Badge
      variant="outline"
      className="h-auto shrink-0 rounded-full border-red-300 bg-red-100 px-2.5 py-0.5 text-[10px] font-bold text-[#b42318]"
    >
      <Flag className="mr-0.5 inline size-3" strokeWidth={2.25} aria-hidden="true" />
      {t('Already reported')}
    </Badge>
  )
}

export function AlreadyReportedBanner({ match, fallbackReference = '', allowLocationChangeHint = false }) {
  const { t } = useLanguage()
  const report = match?.report
  const reference = report?.id || fallbackReference
  if (!reference) return null

  let message
  if (!report) {
    message = t('You already have an active report for this incident ({reference}). Duplicate submissions are blocked until your existing report is resolved or closed.', {
      reference,
    })
  } else if (allowLocationChangeHint && match.reason === 'same-barangay-type') {
    message = t('You already have an active {type} report in Brgy. {barangay} ({reference}). If this incident is in a different area, update the location in the next step.', {
      type: t(report.outageType),
      barangay: report.barangay,
      reference,
    })
  } else if (match.reason === 'nearby-pin') {
    message = t('This pin is within {distance} m of your active report ({reference} · {type} in Brgy. {barangay}). You can only report an incident once while your report is active.', {
      distance: match.distanceMeters ?? 0,
      reference,
      type: t(report.outageType),
      barangay: report.barangay,
    })
  } else {
    message = t('You already reported this {type} in Brgy. {barangay} ({reference}). You can only report an incident once while your report is active.', {
      type: t(report.outageType),
      barangay: report.barangay,
      reference,
    })
  }

  return (
    <div
      role="status"
      className="rounded-2xl border border-red-200 bg-red-50/90 p-3.5 text-red-950 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AlreadyReportedBadge />
        {report && <ReportStatusBadge tone={report.tone} status={report.status} />}
      </div>
      <p className="mt-2 text-xs font-medium leading-relaxed text-[#7f1d1d]">{message}</p>
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-red-200/80 pt-2">
        <span className="text-[11px] font-bold tracking-wide text-[#b42318]">{reference}</span>
        <a
          href={`/community/reports/${encodeURIComponent(reference)}`}
          className="inline-flex items-center gap-0.5 text-xs font-extrabold text-[#b42318] no-underline hover:underline"
        >
          {t('View existing report')}
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  )
}
