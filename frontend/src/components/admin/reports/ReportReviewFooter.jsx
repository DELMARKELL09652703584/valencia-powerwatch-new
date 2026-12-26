import { AlertCircle, Check, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react'
import { useLanguage } from '../../../lib/i18n'
import { Button } from '../../ui/button'

/** Footer action bar for verifying/rejecting pending reports or displaying current dispatch state. */
export function ReportReviewFooter({
  selectedReport,
  statusKey,
  confirmingReject,
  setConfirmingReject,
  isSubmitting,
  related,
  staffNames,
  teamNames,
  resolvedByName,
  actionError,
  onVerify,
  onReject,
  onClose,
}) {
  const { t } = useLanguage()

  return (
    <footer className="shrink-0 border-t border-brand-line bg-brand-paper/80 px-5 py-3">
      {statusKey === 'pending' && !confirmingReject && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-brand-muted leading-tight text-center sm:text-left">
            Review incident evidence above, then verify to dispatch field crews.
          </p>
          <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto">
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirmingReject(true)}
              disabled={isSubmitting}
              className="pw-interactive h-9 flex-1 sm:flex-initial gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-bold text-[#b42318] hover:bg-red-100 cursor-pointer"
            >
              <XCircle className="size-4" aria-hidden="true" />
              Reject report
            </Button>
            <Button
              type="button"
              onClick={() => onVerify(related)}
              disabled={isSubmitting}
              className="pw-interactive h-9 flex-1 sm:flex-initial gap-1.5 rounded-xl bg-brand-blue px-5 text-xs font-bold text-white shadow-sm hover:bg-brand-navy cursor-pointer"
            >
              <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
              {related.length ? t('Verify and link ({count})', { count: related.length }) : t('Verify report')}
            </Button>
          </div>
        </div>
      )}

      {statusKey === 'pending' && confirmingReject && (
        <div className="pw-fade-up rounded-xl border border-red-200 bg-red-50/90 p-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-[#b42318]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#b42318]">
                Reject this outage report?
              </p>
              <p className="mt-0.5 text-[11px] text-red-900/80">
                Rejected reports are closed immediately and will not be dispatched to field staff.
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={onReject}
                  disabled={isSubmitting}
                  className="h-8 rounded-lg bg-[#b42318] px-3 text-xs font-bold text-white hover:bg-red-800 cursor-pointer"
                >
                  {isSubmitting ? 'Rejecting…' : 'Confirm rejection'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmingReject(false)}
                  disabled={isSubmitting}
                  className="h-8 rounded-lg border-red-200 bg-white px-3 text-xs font-bold text-brand-ink hover:bg-brand-paper cursor-pointer"
                >
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {statusKey === 'verified' && !selectedReport.masterReference && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {selectedReport.staffIds?.length && !selectedReport.assignedTeamId ? (
            <div className="flex items-center gap-2 text-xs font-semibold text-brand-navy">
              <span className="size-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
              <span>
                {t('Dispatched to')}{' '}
                <strong>
                  {selectedReport.staffIds.map((id) => staffNames[id]).filter(Boolean).join(', ')}
                </strong>
              </span>
            </div>
          ) : selectedReport.assignedStaffId && !selectedReport.assignedTeamId ? (
            <div className="flex items-center gap-2 text-xs font-semibold text-brand-navy">
              <span className="size-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
              <span>
                {t('Dispatched to')} <strong>{staffNames[selectedReport.assignedStaffId]}</strong>
              </span>
            </div>
          ) : selectedReport.assignedTeamId && teamNames[selectedReport.assignedTeamId] ? (
            <div className="flex items-center gap-2 text-xs font-semibold text-brand-navy">
              <span className="size-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
              <span>
                {t('Dispatched to')} <strong>{teamNames[selectedReport.assignedTeamId]}</strong>
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-medium text-amber-800">
              <AlertCircle className="size-4 text-amber-600 shrink-0" aria-hidden="true" />
              <span>{t('Awaiting dispatch — select a field team or technician above.')}</span>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="pw-interactive h-9 rounded-xl px-4 text-xs font-bold cursor-pointer"
          >
            {t('Close')}
          </Button>
        </div>
      )}

      {selectedReport.masterReference && statusKey === 'verified' && (
        <Button onClick={onClose}>{t('Close')}</Button>
      )}

      {statusKey === 'resolved' && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>
              Resolved
              {selectedReport.assignedTeamId && teamNames[selectedReport.assignedTeamId]
                ? ` by ${teamNames[selectedReport.assignedTeamId]}${resolvedByName ? ` (${resolvedByName})` : ''}`
                : resolvedByName
                ? ` by ${resolvedByName}`
                : ''}{' '}
              — power restored.
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="h-8.5 rounded-lg px-4 text-xs font-bold cursor-pointer"
          >
            Close
          </Button>
        </div>
      )}

      {statusKey === 'rejected' && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#b42318]">
            <XCircle className="size-4 shrink-0 text-[#b42318]" aria-hidden="true" />
            <span>Rejected — this report is closed and requires no dispatch.</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="h-8.5 rounded-lg px-4 text-xs font-bold cursor-pointer"
          >
            Close
          </Button>
        </div>
      )}

      {actionError && (
        <p
          role="alert"
          className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-[#b42318]"
        >
          {actionError}
        </p>
      )}
    </footer>
  )
}
