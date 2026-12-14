import { useState } from 'react'
import { AlertTriangle, LocateFixed, Radio, WifiOff } from 'lucide-react'
import { evaluateGpsState, formatGpsAge, formatGpsTimestamp } from '../../lib/gpsStatus'
import { useLanguage } from '../../lib/i18n'

const STATE_STYLES = {
  active: {
    container: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    inverseContainer: 'border-emerald-300/40 bg-emerald-500/20 text-white',
    dot: 'bg-emerald-500',
  },
  stale: {
    container: 'border-amber-200 bg-amber-50 text-amber-900',
    inverseContainer: 'border-amber-300/40 bg-amber-500/20 text-amber-100',
    dot: 'bg-amber-500',
  },
  unavailable: {
    container: 'border-red-200 bg-red-50 text-red-900',
    inverseContainer: 'border-red-300/40 bg-red-500/25 text-red-100',
    dot: 'bg-red-500',
  },
  denied: {
    container: 'border-red-200 bg-red-50 text-red-900',
    inverseContainer: 'border-red-300/40 bg-red-500/25 text-red-100',
    dot: 'bg-red-500',
  },
  acquiring: {
    container: 'border-brand-line bg-[#e5e9f6] text-brand-navy',
    inverseContainer: 'border-white/25 bg-white/15 text-white',
    dot: 'bg-brand-yellow animate-pulse',
  },
  idle: {
    container: 'border-brand-line bg-brand-paper text-brand-muted',
    inverseContainer: 'border-white/20 bg-white/10 text-brand-line',
    dot: 'bg-slate-400',
  },
}

/**
 * Compact shared GPS status card showing fix status (active/stale/no signal/blocked),
 * exact timestamp, and accuracy in metres across mobile and desktop portals.
 */
export function GpsStatusBanner({
  hasFix = false,
  accuracy = null,
  updatedAt = null,
  errorState = '',
  isLocating = false,
  nowMs = null,
  inverse = false,
  showIdle = false,
  compact = false,
}) {
  const { t, locale } = useLanguage()
  const [fallbackNow] = useState(() => Date.now())
  const effectiveNow = nowMs ?? fallbackNow
  const status = evaluateGpsState({
    hasFix,
    accuracy,
    updatedAt,
    errorState,
    isLocating,
    nowMs: effectiveNow,
  })

  if (status.state === 'idle' && !showIdle) return null

  const style = STATE_STYLES[status.state] ?? STATE_STYLES.idle
  const Icon =
    status.state === 'unavailable' || status.state === 'denied'
      ? WifiOff
      : status.state === 'stale'
        ? AlertTriangle
        : status.state === 'active'
          ? Radio
          : LocateFixed

  const timeText = status.timeMs ? formatGpsTimestamp(status.timeMs, locale) : ''
  const ageText = status.timeMs ? formatGpsAge(status.timeMs, effectiveNow) : ''

  return (
    <div
      role="status"
      className={`pw-fade-up min-w-0 rounded-xl border transition-colors duration-200 ${compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'} ${
        inverse ? style.inverseContainer : style.container
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-bold">
          <span className={`size-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{t(status.badge)}</span>
        </span>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-semibold tabular-nums opacity-90">
          {status.accuracyMeters !== null && (
            <span>{t('±{meters} m', { meters: status.accuracyMeters })}</span>
          )}
          {timeText && (
            <span>
              {t('Updated {time}', { time: timeText })}
              {ageText ? ` (${ageText})` : ''}
            </span>
          )}
        </div>
      </div>
      {(status.state === 'stale' ||
        status.state === 'unavailable' ||
        status.state === 'denied' ||
        status.isWeak) && (
        <p className="mt-0.5 text-[10px] leading-snug opacity-90 break-words">
          {t(status.detail)}
        </p>
      )}
    </div>
  )
}
