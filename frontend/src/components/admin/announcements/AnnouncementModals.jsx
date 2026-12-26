import { Sparkles } from 'lucide-react'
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

/** Modal dialog for creating or editing a resident announcement, including AI advisory drafting. */
export function AnnouncementFormDialog({
  open,
  onOpenChange,
  editingId,
  draftId,
  form,
  formError,
  updateForm,
  setForm,
  saveAnnouncement,
  isSubmitting,
  isAiDrafterOpen,
  setIsAiDrafterOpen,
  aiCause,
  setAiCause,
  aiSitios,
  setAiSitios,
  aiEta,
  setAiEta,
  aiLanguage,
  setAiLanguage,
  isGeneratingAi,
  onGenerateAiAdvisory,
  categoryOptions,
  barangays,
  barangayError,
  isBarangayLoading,
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden rounded-2xl border border-brand-line bg-white p-0 shadow-2xl ring-0 sm:max-w-[540px]">
        <DialogHeader className="border-b border-brand-line px-6 py-5">
          <DialogTitle className="text-lg font-bold tracking-[-0.02em] text-brand-navy">
            {editingId ? 'Edit announcement' : 'Create announcement'}
          </DialogTitle>
          <DialogDescription className="text-xs leading-5 text-brand-muted">
            {editingId
              ? 'Update the advisory residents see in the community portal.'
              : 'Publish an official notice for residents. It appears in the community portal immediately.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={saveAnnouncement}>
          <div className="max-h-[calc(85vh-140px)] space-y-4 overflow-y-auto px-6 py-5">
            {formError && (
              <p
                role="alert"
                className="rounded-xl border border-[#f3c7c3] bg-red-50/80 px-3.5 py-2.5 text-xs font-semibold text-[#b42318]"
              >
                {formError}
              </p>
            )}

            <div className="rounded-2xl border border-brand-yellow/60 bg-amber-50/60 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-4 text-amber-600" />
                  <span className="text-xs font-bold text-brand-navy">AI Advisory Drafter</span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setIsAiDrafterOpen(!isAiDrafterOpen)}
                  className="h-6 text-[11px] font-bold text-brand-blue hover:text-brand-navy cursor-pointer"
                >
                  {isAiDrafterOpen ? 'Hide Drafter' : 'Draft with AI'}
                </Button>
              </div>

              {isAiDrafterOpen && (
                <div className="pw-fade-up space-y-3 pt-1">
                  <p className="text-[11px] leading-relaxed text-brand-muted">
                    Generate an official public notice in your chosen language based on outage facts.
                  </p>

                  <div className="grid gap-2 sm:grid-cols-3">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-brand-muted">Cause / Outage Details</label>
                      <Input
                        value={aiCause}
                        onChange={(e) => setAiCause(e.target.value)}
                        placeholder="e.g. Broken pole on feeder 2"
                        className="h-8 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-brand-muted">Sitios / Purok (Optional)</label>
                      <Input
                        value={aiSitios}
                        onChange={(e) => setAiSitios(e.target.value)}
                        placeholder="e.g. Purok 3 & 4"
                        className="h-8 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-brand-muted">Est. Restoration (ETA)</label>
                      <Input
                        value={aiEta}
                        onChange={(e) => setAiEta(e.target.value)}
                        placeholder="e.g. 2:00 PM today"
                        className="h-8 text-xs bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/60">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-[10px] font-bold uppercase text-brand-muted">Language:</span>
                      {[
                        ['en', 'English'],
                        ['fil', 'Filipino'],
                        ['bce', 'Bisaya'],
                      ].map(([code, label]) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setAiLanguage(code)}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition-all cursor-pointer ${
                            aiLanguage === code
                              ? 'bg-brand-navy text-white shadow-2xs'
                              : 'bg-white text-brand-muted border border-brand-line hover:text-brand-navy'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <Button
                      type="button"
                      size="xs"
                      onClick={onGenerateAiAdvisory}
                      disabled={isGeneratingAi}
                      className="gap-1.5 rounded-lg bg-brand-navy px-3 py-1.5 text-[11px] font-bold text-white hover:bg-brand-blue cursor-pointer"
                    >
                      <Sparkles className={`size-3 text-brand-yellow ${isGeneratingAi ? 'animate-spin' : ''}`} />
                      <span>{isGeneratingAi ? 'Generating…' : 'Generate Notice'}</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="announcement-title" className="block text-xs font-semibold text-brand-ink">
                Title
              </label>
              <Input
                id="announcement-title"
                name="title"
                value={form.title}
                onChange={updateForm}
                placeholder="Example: Scheduled maintenance in Brgy. Poblacion"
                required
                className="h-10 rounded-xl border-brand-line !bg-white px-3.5 text-sm text-brand-ink placeholder:text-brand-muted focus-visible:border-brand-blue"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="announcement-category" className="block text-xs font-semibold text-brand-ink">
                  Category
                </label>
                <select
                  id="announcement-category"
                  name="category"
                  disabled={Boolean(draftId)}
                  value={form.category}
                  onChange={updateForm}
                  className="h-10 w-full rounded-xl border border-brand-line bg-white px-3 text-sm text-brand-ink outline-none transition-colors focus:border-brand-blue cursor-pointer"
                >
                  {categoryOptions.map((category) => (
                    <option key={category.value} value={category.value}>
                      {category.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <AreaSelection
                  value={form.barangay}
                  areas={barangays}
                  locked={Boolean(draftId)}
                  onChange={(barangay) => setForm((current) => ({ ...current, barangay }))}
                />
              </div>
            </div>

            {barangayError && <p className="text-xs text-[#b42318]">{barangayError}</p>}
            {!isBarangayLoading && !barangayError && barangays.length === 0 && (
              <p className="text-xs text-brand-warning">
                To target a specific barangay, add it first in the{' '}
                <a href="/admin/barangay" className="font-semibold underline underline-offset-4">
                  barangay registry
                </a>
                .
              </p>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="announcement-body" className="text-xs font-semibold text-brand-ink">
                  Message
                </label>
                <span className="text-[11px] tabular-nums text-brand-muted">
                  {form.body.length}/1000
                </span>
              </div>
              <textarea
                id="announcement-body"
                name="body"
                value={form.body}
                onChange={updateForm}
                rows={4}
                maxLength={1000}
                placeholder="What residents need to know regarding this advisory…"
                className="w-full resize-none rounded-xl border border-brand-line bg-white px-3.5 py-2.5 text-sm leading-relaxed text-brand-ink placeholder:text-brand-muted outline-none transition-colors focus:border-brand-blue"
                required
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
              {isSubmitting ? 'Publishing…' : editingId ? 'Save changes' : 'Publish announcement'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Confirmation dialog for permanently deleting a published announcement. */
export function AnnouncementDeleteDialog({
  announcement,
  onClose,
  onDelete,
  isDeleting,
  formatPublishedAt,
}) {
  return (
    <Dialog open={Boolean(announcement)} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="gap-0 overflow-hidden rounded-2xl border border-brand-line bg-white p-0 shadow-2xl ring-0 sm:max-w-[420px]">
        <DialogHeader className="border-b border-brand-line px-6 py-5">
          <DialogTitle className="text-lg font-bold tracking-[-0.02em] text-brand-navy">
            Delete announcement?
          </DialogTitle>
          <DialogDescription className="text-xs leading-5 text-brand-muted">
            This announcement will be permanently removed and hidden from the resident portal.
          </DialogDescription>
        </DialogHeader>

        {announcement && (
          <div className="px-6 py-4">
            <div className="rounded-xl border border-brand-line bg-brand-paper/60 px-4 py-3">
              <p className="truncate text-sm font-bold text-brand-ink">
                {announcement.title || 'Untitled announcement'}
              </p>
              <p className="mt-1 text-xs text-brand-muted">
                {announcement.barangay ? `Brgy. ${announcement.barangay}` : 'All barangays'} ·{' '}
                {formatPublishedAt(announcement.publishedAt)}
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
            {isDeleting ? 'Deleting…' : 'Delete announcement'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
