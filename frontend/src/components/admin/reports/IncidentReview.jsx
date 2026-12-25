import { IssueTags, DispatchPacket } from '../../common/IncidentFields'
import { useLanguage } from '../../../lib/i18n'
import { VerificationStatus } from '../../common/ResidentVerification'
import { Button } from '../../ui/button'
import { orderWindow } from '../../../lib/incidents'

export function IncidentReview({ report, candidates, related, setRelated, busy, onVerify, teamNames, staffNames }) {
  const { t, locale } = useLanguage()
  if (!report.managed) return null
  return <section className="space-y-2 rounded-xl border border-brand-line p-3 text-xs leading-5 text-brand-navy">
    <div className="flex flex-wrap justify-between gap-1">
      <VerificationStatus status={report.verification} />
      {report.needsReview && <strong className="text-amber-800">{t('Frequent submissions. Check for supporting evidence.')}</strong>}
    </div>
    {report.review?.flagged && <p className="font-bold text-amber-800">{t('Flagged for review')} · {report.review.reason}</p>}
    {report.forensicWarning && <p className="font-semibold text-amber-800">{t('Check the original evidence. An automated check raised a concern.')}</p>}
    {report.packet ? <DispatchPacket packet={report.packet} /> : <IssueTags value={report.issueTags} />}
    {report.masterReference && <strong>{t('Linked to incident {id}', { id: report.masterReference })}</strong>}
    {report.linkedRefs?.length > 0 && <p>{t('Linked reports')} · {report.linkedRefs.join(', ')}</p>}
    {report.orders?.map(j => <p key={j.id}>
      <strong>#{j.order_number}</strong> · {teamNames[j.team_id] || staffNames[j.staff_id] || report.barangay} · {
        j.state === 'completed' ? t('Work completed') : j.state === 'cancelled' ? t('Cancelled') :
          j.state === 'draft' ? t('Awaiting assignment') : orderWindow(j) || t('Immediate dispatch')
      }
    </p>)}
    {candidates.length > 0 && <fieldset disabled={busy}>
      <legend className="font-bold">{t('Review related reports')}</legend>
      <p className="mb-1 text-brand-muted">{t('Select only reports about the same outage. Each resident keeps their own evidence and reference.')}</p>
      <div className="max-h-52 overflow-y-auto">
        {candidates.map(row => <label className="flex cursor-pointer items-start gap-2 border-t border-brand-line py-2" key={row.id}>
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-brand-blue" checked={related.includes(row.id)}
            onChange={e => setRelated(e.target.checked ? [...related, row.id] : related.filter(id => id !== row.id))} />
          <span className="min-w-0 break-words">
            <strong>{row.id}</strong> · {new Date(row.createdAt).toLocaleString(locale)}<br />
            {row.landmark || row.pinnedLocation || row.barangay} · {row.outageType}
            {(!row.coordinates || !report.coordinates) && <strong className="block text-amber-800">{t('Check location manually. A pin is missing.')}</strong>}
            <span className="block text-brand-muted">{row.notes}</span>
          </span>
        </label>)}
      </div>
      {report.rawStatus === 'verified' && <Button type="button" disabled={!related.length || busy} onClick={() => onVerify(related)}>
        {t('Verify and link ({count})', { count: related.length })}
      </Button>}
    </fieldset>}
    {report.rawStatus === 'verified' && !report.masterReference && !report.isDemo &&
      <a href="/admin/announcements" className="block font-bold text-brand-blue underline">{t('Review incident announcements')}</a>}
  </section>
}
