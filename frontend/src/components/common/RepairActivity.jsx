import { CalendarClock, CheckCircle2, ChevronDown, Clock, Image, Video, Wrench } from 'lucide-react'
import { DispatchPacket } from './IncidentFields'
import { useLanguage } from '../../lib/i18n'
import { orderWindow } from '../../lib/incidents'

export function OrderSummary({ report }) {
  const { t } = useLanguage()
  if (!report.order) return null
  const windowLabel = orderWindow(report.order) || t('Immediate dispatch')
  return (
    <div className="relative mt-2.5 space-y-2 rounded-xl border border-brand-line bg-brand-paper/80 p-3 text-xs text-brand-navy">
      <div className="flex flex-wrap items-center gap-2 font-semibold">
        <span className="inline-flex items-center gap-1.5 text-brand-navy">
          <CalendarClock size={15} className="shrink-0 text-brand-blue" aria-hidden="true" />
          <strong>{t('Work order #{number}', { number: report.order.order_number })}</strong>
        </span>
        <span className="rounded-full border border-brand-blue/25 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-blue">
          {windowLabel}
        </span>
        {report.orderOnly && (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
            <CheckCircle2 size={12} aria-hidden="true" />
            {t('Your work is complete. Other crews are still working.')}
          </span>
        )}
      </div>
      <DispatchPacket packet={report.packet} />
    </div>
  )
}

export function ResidentWork({ report }) {
  const { t } = useLanguage()
  if (!report.orders?.length && !report.updates?.length) return null
  return (
    <section className="pw-card p-4 text-xs text-brand-navy" aria-live="polite">
      <div className="mb-3 flex items-center gap-2">
        <span className="inline-flex size-7 items-center justify-center rounded-lg bg-brand-blue/10 text-brand-blue">
          <Wrench size={15} aria-hidden="true" />
        </span>
        <h2 className="text-sm font-bold text-brand-navy">{t('Repair orders')}</h2>
      </div>
      {report.orders?.length > 0 && (
        <div className="space-y-1.5">
          {report.orders.map(job => {
            const done = job.state === 'completed'
            return (
              <div
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-line bg-brand-paper/70 px-3 py-2"
              >
                <strong className="font-bold text-brand-navy">{t('Work order #{number}', { number: job.order_number })}</strong>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  done ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-brand-blue/25 bg-blue-50 text-brand-blue'
                }`}>
                  {done && <CheckCircle2 size={12} aria-hidden="true" />}
                  {done ? t('Work completed') : orderWindow(job) || t('Immediate dispatch')}
                </span>
              </div>
            )
          })}
        </div>
      )}
      <RepairHistory report={report} expanded />
    </section>
  )
}

export function RepairHistory({ report, expanded }) {
  const { t, locale } = useLanguage()
  if (!report.updates?.length) return null
  return (
    <details open={expanded} className="group mt-3 rounded-2xl border border-brand-line bg-brand-paper/70 p-3.5 text-xs text-brand-navy">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-bold text-brand-navy select-none [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-2">
          <Clock size={14} className="text-brand-blue" aria-hidden="true" />
          <span>{t('Repair history')} ({report.updates.length})</span>
        </span>
        <ChevronDown size={15} className="shrink-0 text-brand-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ol className="relative mt-3 max-h-64 space-y-3 overflow-auto border-l-2 border-brand-line pl-4">
        {report.updates.map(entry => {
          const job = report.orders.find(j => j.id === entry.order_id)
          return (
            <li key={entry.id} className="relative rounded-xl border border-brand-line bg-white p-3">
              <span
                aria-hidden="true"
                className={`absolute -left-[22px] top-3.5 size-2.5 rounded-full ring-2 ring-white ${
                  entry.finished ? 'bg-emerald-500' : 'bg-brand-blue'
                }`}
              />
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  entry.finished ? 'bg-emerald-50 text-emerald-800' : 'bg-blue-50 text-brand-blue'
                }`}>
                  {entry.finished ? t('Work completed') : t('Repair in progress')}
                </span>
                <span className="text-[11px] text-brand-muted">{new Date(entry.created_at).toLocaleString(locale)}</span>
              </div>
              {job && (
                <p className="mt-1.5 text-[11px] font-semibold text-brand-muted">
                  {t('Work order #{number}', { number: job.order_number })}
                </p>
              )}
              <p className="mt-1 break-words whitespace-pre-wrap text-brand-navy">{entry.remarks}</p>
              {entry.eta && (
                <p className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-brand-paper px-2 py-0.5 text-[11px] font-semibold text-brand-navy">
                  <Clock size={11} className="text-brand-blue" aria-hidden="true" />
                  {t('Estimated restoration')} · {entry.eta}
                </p>
              )}
              {entry.evidence?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {entry.evidence.map(file => {
                    const photo = file.dataUrl ? file : report.photos.find(p => p.id === file.path)
                    const isVideo = file.kind === 'video'
                    const Icon = isVideo ? Video : Image
                    return photo?.dataUrl && (
                      <a
                        key={file.path}
                        href={photo.dataUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-brand-line bg-brand-paper px-2.5 py-1 text-[11px] font-semibold text-brand-blue hover:bg-blue-50"
                      >
                        <Icon size={12} aria-hidden="true" />
                        {isVideo ? t('Video') : t('Photo')}
                      </a>
                    )
                  })}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </details>
  )
}

