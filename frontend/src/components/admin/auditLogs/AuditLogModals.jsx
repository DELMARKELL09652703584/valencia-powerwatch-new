import { Check, Copy, PlusCircle, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '../../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog'
import { formatValue } from './auditLogUtils'

/** Visual badge indicating INSERT, UPDATE, or DELETE audit event. */
export function ActionBadge({ action }) {
  const act = String(action || '').toLowerCase()
  if (act === 'insert') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
        <PlusCircle className="size-3" />
        INSERT
      </span>
    )
  }
  if (act === 'delete') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
        <Trash2 className="size-3" />
        DELETE
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-brand-blue">
      <RefreshCw className="size-3" />
      UPDATE
    </span>
  )
}

/** Forensic modal displaying field-level value diffs or raw JSON metadata payload. */
export function AuditLogDetailDialog({
  selectedLog,
  onClose,
  modalTab,
  setModalTab,
  selectedDiffs,
  hasCopiedJson,
  onCopyJson,
  formatFullDate,
}) {
  return (
    <Dialog open={Boolean(selectedLog)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 overflow-hidden rounded-2xl bg-white shadow-2xl">
        {selectedLog && (
          <>
            <DialogHeader className="border-b border-brand-line p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
                <div className="flex items-center gap-2">
                  <ActionBadge action={selectedLog.action} />
                  <span className="rounded-md bg-[#e5e9f6] px-2 py-0.5 text-xs font-bold text-brand-blue">
                    {selectedLog.entityType}
                  </span>
                  {selectedLog.entityId && (
                    <span className="font-mono text-xs font-semibold text-brand-muted">
                      ID: #{selectedLog.entityId}
                    </span>
                  )}
                </div>
                <div className="text-xs text-brand-muted">
                  {formatFullDate(selectedLog.createdAt)}
                </div>
              </div>
              <DialogTitle className="mt-2 text-base font-bold text-brand-navy">
                Forensic Activity Record
              </DialogTitle>
              <DialogDescription className="text-xs text-brand-muted">
                Executed by{' '}
                <strong className="text-brand-ink">{selectedLog.actorEmail || 'System Trigger'}</strong>
                {selectedLog.actorId ? ` (${selectedLog.actorId})` : ''}
              </DialogDescription>

              <div className="mt-4 flex items-center gap-2 border-b border-brand-line pt-2">
                <button
                  type="button"
                  onClick={() => setModalTab('diff')}
                  className={`pb-2 text-xs font-bold transition-all cursor-pointer ${
                    modalTab === 'diff'
                      ? 'border-b-2 border-brand-blue text-brand-blue'
                      : 'text-brand-muted hover:text-brand-navy'
                  }`}
                >
                  Field Changes ({selectedDiffs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab('raw')}
                  className={`pb-2 text-xs font-bold transition-all cursor-pointer ${
                    modalTab === 'raw'
                      ? 'border-b-2 border-brand-blue text-brand-blue'
                      : 'text-brand-muted hover:text-brand-navy'
                  }`}
                >
                  Raw Payload (JSON)
                </button>
              </div>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto p-5">
              {modalTab === 'diff' ? (
                <div>
                  {selectedDiffs.length > 0 ? (
                    <div className="rounded-xl border border-brand-line overflow-hidden">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="bg-brand-paper border-b border-brand-line text-[11px] font-bold text-brand-muted uppercase">
                          <tr>
                            <th className="px-4 py-2.5">Field</th>
                            <th className="px-4 py-2.5">Previous Value</th>
                            <th className="px-4 py-2.5">New Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-brand-line">
                          {selectedDiffs.map((diff) => (
                            <tr key={diff.key} className="hover:bg-brand-paper/40">
                              <td className="px-4 py-2.5 font-bold text-brand-navy font-mono">
                                {diff.key}
                              </td>
                              <td className="px-4 py-2.5 max-w-[200px] break-all">
                                {diff.type === 'added' ? (
                                  <span className="text-brand-muted italic">none</span>
                                ) : (
                                  <span className="rounded bg-rose-50 border border-rose-200 px-1.5 py-0.5 font-mono text-[11px] text-rose-700">
                                    {formatValue(diff.oldVal)}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 max-w-[200px] break-all">
                                {diff.type === 'removed' ? (
                                  <span className="text-rose-600 italic">removed</span>
                                ) : (
                                  <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 font-mono text-[11px] text-emerald-700">
                                    {formatValue(diff.newVal)}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-brand-muted">
                      No individual field discrepancies recorded in this payload.
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-brand-navy">Metadata Payload:</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onCopyJson(selectedLog.metadata)}
                      className="gap-1 text-xs cursor-pointer"
                    >
                      {hasCopiedJson ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                      <span>{hasCopiedJson ? 'Copied' : 'Copy JSON'}</span>
                    </Button>
                  </div>
                  <pre className="max-h-[360px] overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-slate-100 leading-relaxed">
                    {JSON.stringify(selectedLog.metadata, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="border-t border-brand-line p-4 flex items-center justify-between bg-brand-paper/50">
              <span className="font-mono text-[11px] text-brand-muted">
                Log ID: {selectedLog.id}
              </span>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                className="rounded-lg text-xs font-semibold cursor-pointer"
              >
                Close
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
