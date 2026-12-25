import { AlertTriangle, CheckCircle2, ClipboardList, Link2, Megaphone, ShieldCheck, XCircle } from 'lucide-react'
import { IssueTags, DispatchPacket } from '../../common/IncidentFields'
import { useLanguage } from '../../../lib/i18n'
import { VerificationStatus } from '../../common/ResidentVerification'
import { Button } from '../../ui/button'
import { orderWindow } from '../../../lib/incidents'

function orderStatePill(job, t) {
  if (job.state === 'completed') {
    return {
      label: t('Work completed'),
      cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      Icon: CheckCircle2
    }
  }
  if (job.state === 'cancelled') {
    return {
      label: t('Cancelled'),
      cls: 'border-slate-200 bg-slate-100 text-slate-600',
      Icon: XCircle
    }
  }
  if (job.state === 'draft') {
    return {
      label: t('Awaiting assignment'),
      cls: 'border-amber-200 bg-amber-50 text-amber-800',
      Icon: null
    }
  }
  return {
    label: orderWindow(job) || t('Immediate dispatch'),
    cls: 'border-brand-blue/25 bg-blue-50 text-brand-blue',
    Icon: null
  }
}

export function IncidentReview({ report, candidates, related, setRelated, busy, onVerify, teamNames, staffNames }) {
  const { t, locale } = useLanguage()
  if (!report.managed) return null

  return (
    <section className="space-y-3 rounded-2xl border border-brand-line bg-white p-4 text-xs leading-5 text-brand-navy shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-line/70 pb-3">
        <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-brand-muted uppercase">
          <ShieldCheck size={14} className="text-brand-blue" aria-hidden="true" />
          <span>{t('Verification & Review')}</span>
        </div>
        <VerificationStatus status={report.verification} showLabel />
      </div>

      {report.needsReview && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
          <strong className="font-semibold">{t('Frequent submissions. Check for supporting evidence.')}</strong>
        </div>
      )}

      {report.review?.flagged && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <strong className="font-bold">{t('Flagged for review')}</strong>
            {report.review.reason ? <span className="text-amber-800"> · {report.review.reason}</span> : null}
          </div>
        </div>
      )}

      {report.forensicWarning && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
          <p className="font-semibold">{t('Check the original evidence. An automated check raised a concern.')}</p>
        </div>
      )}

      {report.packet ? <DispatchPacket packet={report.packet} compact /> : <IssueTags value={report.issueTags} />}

      {(report.masterReference || report.linkedRefs?.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-2 text-brand-navy">
          <Link2 size={14} className="shrink-0 text-brand-blue" aria-hidden="true" />
          {report.masterReference && <strong>{t('Linked to incident {id}', { id: report.masterReference })}</strong>}
          {report.linkedRefs?.length > 0 && (
            <span className="text-brand-muted">
              <strong className="text-brand-navy">{t('Linked reports')}:</strong> {report.linkedRefs.join(', ')}
            </span>
          )}
        </div>
      )}

      {report.orders?.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-brand-muted uppercase">
            <ClipboardList size={13} className="text-brand-blue" aria-hidden="true" />
            <span>{t('Work order status')}</span>
          </div>
          <div className="space-y-1.5">
            {report.orders.map(j => {
              const pill = orderStatePill(j, t)
              const PillIcon = pill.Icon
              const assignee = teamNames[j.team_id] || staffNames[j.staff_id] || report.barangay
              return (
                <div
                  key={j.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-line bg-brand-paper/70 px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-extrabold text-brand-navy ring-1 ring-brand-line">
                      #{j.order_number}
                    </span>
                    <span className="font-semibold text-brand-navy">{assignee}</span>
                  </div>
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${pill.cls}`}>
                    {PillIcon && <PillIcon size={12} aria-hidden="true" />}
                    {pill.label}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {candidates.length > 0 && (
        <fieldset disabled={busy} className="space-y-2 rounded-xl border border-brand-line bg-brand-paper/50 p-3">
          <legend className="px-1 text-xs font-bold text-brand-navy">{t('Review related reports')}</legend>
          <p className="text-[11px] text-brand-muted">
            {t('Select only reports about the same outage. Each resident keeps their own evidence and reference.')}
          </p>
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {candidates.map(row => (
              <label
                key={row.id}
                className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-brand-line bg-white p-2.5 transition-colors hover:border-brand-blue/40 has-checked:border-brand-blue has-checked:bg-blue-50/40"
              >
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 rounded accent-brand-blue"
                  checked={related.includes(row.id)}
                  onChange={e => setRelated(e.target.checked ? [...related, row.id] : related.filter(id => id !== row.id))}
                />
                <span className="min-w-0 flex-1 break-words">
                  <span className="flex flex-wrap items-center justify-between gap-1">
                    <strong className="font-bold text-brand-navy">{row.id}</strong>
                    <span className="text-[11px] text-brand-muted">{new Date(row.createdAt).toLocaleString(locale)}</span>
                  </span>
                  <span className="mt-0.5 block font-medium text-brand-navy/90">
                    {row.landmark || row.pinnedLocation || row.barangay} · {row.outageType}
                  </span>
                  {(!row.coordinates || !report.coordinates) && (
                    <strong className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      <AlertTriangle size={11} aria-hidden="true" />
                      {t('Check location manually. A pin is missing.')}
                    </strong>
                  )}
                  {row.notes && <span className="mt-1 block text-brand-muted">{row.notes}</span>}
                </span>
              </label>
            ))}
          </div>
          {report.rawStatus === 'verified' && (
            <Button
              type="button"
              className="pw-interactive mt-1 h-9 rounded-xl bg-brand-blue px-4 text-xs font-bold text-white hover:bg-brand-navy disabled:bg-slate-200 disabled:text-slate-500 cursor-pointer"
              disabled={!related.length || busy}
              onClick={() => onVerify(related)}
            >
              {t('Verify and link ({count})', { count: related.length })}
            </Button>
          )}
        </fieldset>
      )}

      {report.rawStatus === 'verified' && !report.masterReference && !report.isDemo && (
        <div className="pt-1">
          <a
            href="/admin/announcements"
            className="pw-interactive inline-flex items-center gap-1.5 rounded-xl border border-brand-blue/25 bg-blue-50/70 px-3 py-2 text-xs font-bold text-brand-blue hover:bg-blue-100/70"
          >
            <Megaphone size={14} aria-hidden="true" />
            <span>{t('Review incident announcements')}</span>
          </a>
        </div>
      )}
    </section>
  )
}

