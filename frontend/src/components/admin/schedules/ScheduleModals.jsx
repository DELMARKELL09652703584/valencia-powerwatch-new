import { AreaSelection } from '../AreaSelection'
import { Button } from '../../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog'
import { Input } from '../../ui/input'

/** Modal dialog for creating or editing a scheduled power outage notice. */
export function ScheduleFormDialog({
  open,
  onOpenChange,
  editingId,
  form,
  formError,
  updateForm,
  setForm,
  saveNotice,
  isSubmitting,
  workTypes,
  barangays,
  barangayError,
  isBarangayLoading,
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden rounded-2xl border border-brand-line bg-white p-0 shadow-2xl ring-0 sm:max-w-[540px]">
        <DialogHeader className="border-b border-brand-line px-6 py-5">
          <DialogTitle className="text-lg font-bold tracking-[-0.02em] text-brand-navy">
            {editingId ? 'Edit outage schedule' : 'Create outage schedule'}
          </DialogTitle>
          <DialogDescription className="text-xs leading-5 text-brand-muted">
            {editingId
              ? 'Update the interruption details shown to residents while this schedule is pinned.'
              : 'Prepare a planned interruption notice before field work begins.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={saveNotice}>
          <div className="max-h-[calc(85vh-140px)] space-y-4 overflow-y-auto px-6 py-5">
            {formError && (
              <p
                role="alert"
                className="rounded-xl border border-[#f3c7c3] bg-red-50/80 px-3.5 py-2.5 text-xs font-semibold text-[#b42318]"
              >
                {formError}
              </p>
            )}

            <div className="space-y-1.5">
              <label htmlFor="schedule-title" className="block text-xs font-semibold text-brand-ink">
                Notice title
              </label>
              <Input
                id="schedule-title"
                name="title"
                value={form.title}
                onChange={updateForm}
                placeholder="Example: Planned feeder maintenance along Sayre Highway"
                required
                className="h-10 rounded-xl border-brand-line !bg-white px-3.5 text-sm text-brand-ink placeholder:text-brand-muted focus-visible:border-brand-blue"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <AreaSelection
                  value={form.barangay}
                  areas={barangays}
                  locked={false}
                  onChange={(barangay) => setForm((current) => ({ ...current, barangay }))}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="schedule-type" className="block text-xs font-semibold text-brand-ink">
                  Work category
                </label>
                <select
                  id="schedule-type"
                  name="type"
                  value={form.type}
                  onChange={updateForm}
                  className="h-10 w-full rounded-xl border border-brand-line bg-white px-3 text-sm text-brand-ink outline-none transition-colors focus:border-brand-blue cursor-pointer"
                >
                  {workTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {barangayError && <p className="text-xs text-[#b42318]">{barangayError}</p>}
            {!isBarangayLoading && !barangayError && barangays.length === 0 && (
              <p className="text-xs text-brand-warning">
                To target a single barangay, register it first in the{' '}
                <a href="/admin/barangay" className="font-semibold underline underline-offset-4">
                  barangay directory
                </a>
                .
              </p>
            )}

            {form.type === 'Other' && (
              <div className="space-y-1.5">
                <label htmlFor="schedule-custom-type" className="block text-xs font-semibold text-brand-ink">
                  Specify work type
                </label>
                <Input
                  id="schedule-custom-type"
                  name="customType"
                  value={form.customType}
                  onChange={updateForm}
                  placeholder="Example: Primary pole replacement"
                  required
                  className="h-10 rounded-xl border-brand-line bg-white px-3.5 text-sm text-brand-ink placeholder:text-brand-muted focus-visible:border-brand-blue"
                />
              </div>
            )}

            <div className="rounded-xl border border-brand-line bg-brand-paper/60 p-3.5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label htmlFor="schedule-date" className="block text-xs font-semibold text-brand-ink">
                    Outage date
                  </label>
                  <Input
                    id="schedule-date"
                    name="date"
                    type="date"
                    value={form.date}
                    onChange={updateForm}
                    required
                    className="h-10 rounded-xl border-brand-line bg-white px-3 text-sm tabular-nums text-brand-ink focus-visible:border-brand-blue"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="schedule-start" className="block text-xs font-semibold text-brand-ink">
                    Start time
                  </label>
                  <Input
                    id="schedule-start"
                    name="startTime"
                    type="time"
                    value={form.startTime}
                    onChange={updateForm}
                    required
                    className="h-10 rounded-xl border-brand-line bg-white px-3 text-sm tabular-nums text-brand-ink focus-visible:border-brand-blue"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="schedule-end" className="block text-xs font-semibold text-brand-ink">
                    End time
                  </label>
                  <Input
                    id="schedule-end"
                    name="endTime"
                    type="time"
                    value={form.endTime}
                    onChange={updateForm}
                    required
                    className="h-10 rounded-xl border-brand-line bg-white px-3 text-sm tabular-nums text-brand-ink focus-visible:border-brand-blue"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="schedule-description" className="text-xs font-semibold text-brand-ink">
                  Advisory details <span className="font-normal text-brand-muted">(optional)</span>
                </label>
                <span className="text-[11px] tabular-nums text-brand-muted">
                  {form.description.length}/500
                </span>
              </div>
              <textarea
                id="schedule-description"
                name="description"
                value={form.description}
                onChange={updateForm}
                rows={3}
                maxLength={500}
                placeholder="Affected streets, safety reminders, or expected restoration notes for residents…"
                className="w-full resize-none rounded-xl border border-brand-line bg-white px-3.5 py-2.5 text-sm leading-relaxed text-brand-ink placeholder:text-brand-muted outline-none transition-colors focus:border-brand-blue"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-brand-line bg-brand-paper/60 px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
              className="h-10 rounded-xl border-brand-line bg-white px-4 text-xs font-semibold text-brand-ink hover:bg-brand-paper cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="h-10 rounded-xl bg-brand-blue px-4 text-xs font-semibold text-white hover:bg-brand-navy cursor-pointer"
            >
              {isSubmitting ? 'Saving…' : editingId ? 'Save changes' : 'Create schedule'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Confirmation dialog for permanently deleting a scheduled outage notice. */
export function ScheduleDeleteDialog({
  schedule,
  onClose,
  onDelete,
  isDeleting,
}) {
  return (
    <Dialog open={Boolean(schedule)} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="gap-0 overflow-hidden rounded-2xl border border-brand-line bg-white p-0 shadow-2xl ring-0 sm:max-w-[420px]">
        <DialogHeader className="border-b border-brand-line px-6 py-5">
          <DialogTitle className="text-lg font-bold tracking-[-0.02em] text-brand-navy">
            Delete outage schedule?
          </DialogTitle>
          <DialogDescription className="text-xs leading-5 text-brand-muted">
            This schedule will be permanently removed and hidden from the resident portal.
          </DialogDescription>
        </DialogHeader>

        {schedule && (
          <div className="px-6 py-4">
            <div className="rounded-xl border border-brand-line bg-brand-paper/60 px-4 py-3">
              <p className="truncate text-sm font-bold text-brand-ink">
                {schedule.title || 'Untitled schedule'}
              </p>
              <p className="mt-1 text-xs text-brand-muted">
                {schedule.barangay ? `Brgy. ${schedule.barangay}` : 'Multiple barangays'} ·{' '}
                {schedule.dateLabel}, {schedule.timeLabel}
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-brand-line bg-brand-paper/60 px-6 py-4">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isDeleting}
            className="h-10 rounded-xl border-brand-line bg-white px-4 text-xs font-semibold text-brand-ink hover:bg-brand-paper cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onDelete}
            disabled={isDeleting}
            className="h-10 rounded-xl bg-[#b42318] px-4 text-xs font-semibold text-white hover:bg-[#912018] cursor-pointer"
          >
            {isDeleting ? 'Deleting…' : 'Delete schedule'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
