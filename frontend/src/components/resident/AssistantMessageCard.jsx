import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  Megaphone,
  ShieldAlert,
} from 'lucide-react'

const STAGE_STEPS = ['Submitted', 'Verified', 'Dispatched', 'Arrived', 'Resolved']

/** Structured card rendered below assistant replies (safety checklists, trackers, quick-fill, outages, advisories). */
export function AssistantMessageCard({ card, t, onNavigate }) {
  if (!card) return null

  if (card.type === 'safety_alert') {
    return (
      <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50/90 p-2.5 text-[11px] text-rose-950">
        <div className="flex items-center gap-1.5 font-extrabold text-rose-800">
          <ShieldAlert className="size-3.5 shrink-0 text-rose-600" aria-hidden="true" />
          <span className="truncate">{card.title}</span>
        </div>
        {Array.isArray(card.checklist) && card.checklist.length > 0 && (
          <ul className="mt-1.5 space-y-1 text-[11px] leading-snug text-rose-900">
            {card.checklist.map((step) => (
              <li key={step} className="flex items-start gap-1.5">
                <span className="mt-1 size-1 shrink-0 rounded-full bg-rose-500" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  if (card.type === 'report_tracker') {
    const currentStep = Math.min(5, Math.max(1, Number(card.progress) || 1))
    const isRejected = card.tone === 'rejected'
    return (
      <div className="mt-2.5 rounded-xl border border-brand-line bg-brand-paper/80 p-2.5 text-[11px] text-brand-ink">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-extrabold text-brand-navy">{card.id}</span>
          <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[10px] font-bold text-brand-blue">
            {t(card.status)}
          </span>
        </div>
        <p className="mt-0.5 truncate text-[11px] font-semibold text-brand-muted">
          Brgy. {card.barangay} · {card.outageType}
        </p>

        {!isRejected && (
          <div className="mt-2">
            <div className="grid grid-cols-5 gap-1">
              {STAGE_STEPS.map((label, idx) => {
                const done = idx + 1 <= currentStep
                return (
                  <div key={label} className="flex flex-col items-center gap-1">
                    <span
                      className={`h-1.5 w-full rounded-full ${
                        done ? 'bg-brand-blue' : 'bg-slate-200'
                      }`}
                    />
                    <span
                      className={`text-[9px] font-semibold ${
                        idx + 1 === currentStep ? 'text-brand-navy' : 'text-brand-muted'
                      }`}
                    >
                      {t(label)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {(card.restorationEta || card.isOfflinePending || card.staffRemarks) && (
          <div className="mt-2 space-y-1 border-t border-brand-line/70 pt-1.5 text-[10px] text-brand-muted">
            {card.isOfflinePending && (
              <p className="flex items-center gap-1 font-bold text-amber-700">
                <Clock className="size-3 shrink-0" aria-hidden="true" />
                <span>{t('Pending sync · Auto-retry')}</span>
              </p>
            )}
            {card.restorationEta && (
              <p className="font-semibold text-brand-navy">
                ETA: {card.restorationEta}
              </p>
            )}
            {card.staffRemarks && <p className="line-clamp-2">{card.staffRemarks}</p>}
          </div>
        )}
      </div>
    )
  }

  if (card.type === 'triage_action') {
    return (
      <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/75 p-2.5 text-[11px] text-brand-ink">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 font-extrabold text-brand-navy">
            <AlertTriangle className="size-3.5 text-amber-600" aria-hidden="true" />
            <span>{card.typeLabel}</span>
          </span>
          {card.barangay && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-brand-navy">
              <MapPin className="size-2.5 text-brand-blue" aria-hidden="true" />
              {card.barangay}
            </span>
          )}
        </div>
        {card.existingCount > 0 && (
          <p className="mt-1 text-[10px] font-semibold text-amber-900">
            {card.existingCount} active report(s) already tracked in this barangay.
          </p>
        )}
        <a
          href={card.prefillHref}
          onClick={onNavigate}
          className="pw-interactive mt-2 inline-flex w-full items-center justify-center rounded-lg bg-brand-navy px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-brand-blue no-underline"
        >
          {card.barangay
            ? `${t('Quick-fill')}: ${card.typeLabel} (${card.barangay})`
            : `${t('Quick-fill')}: ${card.typeLabel}`}
        </a>
      </div>
    )
  }

  if (card.type === 'outages_summary' && Array.isArray(card.items)) {
    return (
      <div className="mt-2.5 space-y-1.5 rounded-xl border border-brand-line bg-brand-paper/80 p-2.5 text-[11px]">
        <p className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
          {card.scope}
        </p>
        {card.items.map((item, idx) => (
          <div
            key={`${item.barangay}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 border border-brand-line/70"
          >
            <div className="min-w-0">
              <p className="truncate font-bold text-brand-navy">Brgy. {item.barangay}</p>
              <p className="truncate text-[10px] text-brand-muted">{item.outageType}</p>
            </div>
            <span className="shrink-0 rounded-full bg-brand-tint px-2 py-0.5 text-[10px] font-bold text-brand-blue">
              {t(item.status)}
            </span>
          </div>
        ))}
      </div>
    )
  }

  if (card.type === 'schedule_preview' && Array.isArray(card.items)) {
    return (
      <div className="mt-2.5 space-y-1.5 rounded-xl border border-brand-line bg-brand-paper/80 p-2.5 text-[11px]">
        {card.items.map((item, idx) => (
          <div
            key={`${item.title}-${idx}`}
            className="flex items-start gap-2 rounded-lg bg-white px-2.5 py-1.5 border border-brand-line/70"
          >
            <CalendarDays className="mt-0.5 size-3.5 shrink-0 text-brand-blue" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate font-bold text-brand-navy">{item.title}</p>
              <p className="truncate text-[10px] text-brand-muted">
                Brgy. {item.barangay} · {item.dateLabel} · {item.timeLabel}
              </p>
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (card.type === 'advisory_preview') {
    return (
      <div className="mt-2.5 rounded-xl border border-brand-line bg-brand-paper/80 p-2.5 text-[11px]">
        <div className="flex items-center gap-1.5 font-extrabold text-brand-navy">
          <Megaphone className="size-3.5 shrink-0 text-brand-blue" aria-hidden="true" />
          <span className="truncate">{card.title}</span>
        </div>
        <p className="mt-1 line-clamp-3 text-[10px] leading-relaxed text-brand-muted">
          {card.barangay ? `Brgy. ${card.barangay} — ` : ''}
          {card.excerpt}
        </p>
      </div>
    )
  }

  if (card.type === 'tips_card') {
    return (
      <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] text-emerald-950">
        <div className="flex items-center gap-1.5 font-extrabold text-emerald-900">
          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{card.title}</span>
        </div>
        {Array.isArray(card.bullets) && (
          <ul className="mt-1.5 space-y-1 text-[10px] leading-snug text-emerald-900">
            {card.bullets.map((line) => (
              <li key={line}>• {line}</li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return null
}
