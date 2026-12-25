import { DispatchPacket } from './IncidentFields'
import { CalendarClock } from 'lucide-react'
import { useLanguage } from '../../lib/i18n'
import { orderWindow } from '../../lib/incidents'

export function OrderSummary({ report }) {
  const { t } = useLanguage()
  if (!report.order) return null
  return <div className="relative mt-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
    <CalendarClock size={15} />
    {t('Work order #{number}', { number: report.order.order_number })}
    <span>{orderWindow(report.order) || t('Immediate dispatch')}</span>
    {report.orderOnly && <span>{t('Your work is complete. Other crews are still working.')}</span>}
    <DispatchPacket packet={report.packet} />
  </div>
}

export function ResidentWork({ report }) {
  const { t } = useLanguage()
  if (!report.orders?.length && !report.updates?.length) return null
  return <section className="pw-card p-4 text-xs text-brand-navy" aria-live="polite">
    <h2 className="mb-2 text-sm font-bold">{t('Repair orders')}</h2>
    {report.orders.map(job => <div className="flex flex-wrap justify-between gap-1 border-t border-brand-line py-2" key={job.id}>
      <strong>{t('Work order #{number}', { number: job.order_number })}</strong>
      {job.state === 'completed' ? t('Work completed') : orderWindow(job) || t('Immediate dispatch')}
    </div>)}
    <RepairHistory report={report} expanded />
  </section>
}

export function RepairHistory({ report, expanded }) {
  const { t, locale } = useLanguage()
  if (!report.updates?.length) return null
  return <details open={expanded} className="mt-3 rounded-xl border border-brand-line bg-brand-paper p-3 text-xs text-brand-navy">
    <summary className="cursor-pointer font-bold">{t('Repair history')} ({report.updates.length})</summary>
    <ol className="mt-2 max-h-60 space-y-3 overflow-auto">
      {report.updates.map(entry => {
        const job = report.orders.find(j => j.id === entry.order_id)
        return <li key={entry.id} className="border-l-2 border-brand-blue pl-2">
          <p className="font-bold">{entry.finished ? t('Work completed') : t('Repair in progress')} · {new Date(entry.created_at).toLocaleString(locale)}</p>
          {job && <p>{t('Work order #{number}', { number: job.order_number })}</p>}
          <p className="break-words whitespace-pre-wrap">{entry.remarks}</p>
          {entry.eta && <p>{t('Estimated restoration')} · {entry.eta}</p>}
          {entry.evidence.map(file => {
            const photo = file.dataUrl ? file : report.photos.find(p => p.id === file.path)
            return photo?.dataUrl && <a key={file.path} href={photo.dataUrl} target="_blank" rel="noreferrer" className="mr-3 text-brand-blue underline">
              {file.kind === 'video' ? t('Video') : t('Photo')}
            </a>
          })}
        </li>
      })}
    </ol>
  </details>
}
