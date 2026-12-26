import { AdvisoryDrafts, PublishingSetting } from '../../components/admin/AdvisoryDrafts'
import { Check, Megaphone, Pencil, Plus, Search, Trash2, X, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import AdminNavbar from '../../components/admin/navbar'
import AdminSidebar from '../../components/admin/sidebar'
import PageHeader from '../../components/common/pageHeader'
import Pagination from '../../components/common/pagination'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { SidebarInset, SidebarProvider } from '../../components/ui/sidebar'
import { AnnouncementDeleteDialog, AnnouncementFormDialog } from '../../components/admin/announcements/AnnouncementModals'
import { loadBarangays } from '../../lib/barangays'
import {
  createAnnouncement,
  deleteAnnouncement,
  loadAnnouncements,
  updateAnnouncement,
} from '../../lib/announcements'
import { generatePublicAdvisory } from '../../lib/adminAiAssistant'
import { formatErrorMessage } from '../../lib/errors'

const categoryOptions = [
  { value: 'advisory', label: 'Advisory' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'restoration', label: 'Restoration' },
  { value: 'general', label: 'General' },
]

function emptyForm(barangay = '') {
  return { title: '', body: '', barangay, category: 'general' }
}

function formFromAnnouncement(announcement) {
  return {
    title: announcement.title,
    body: announcement.body,
    barangay: announcement.barangay ?? '',
    category: announcement.category,
  }
}

function formatPublishedAt(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function EmptyAnnouncementState({ hasAny, onCreate, onClear }) {
  return (
    <div className="flex min-h-[330px] flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-[#e5e9f6] text-brand-blue">
        <Megaphone className="size-7" />
      </div>
      {hasAny ? (
        <>
          <h2 className="text-lg font-bold tracking-tight text-brand-navy">No announcements match this filter</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-brand-muted">
            Try a different search term, category, or barangay.
          </p>
          <Button
            onClick={onClear}
            className="mt-5 h-10 rounded-lg border border-brand-line bg-white px-4 text-sm font-semibold text-brand-navy hover:bg-brand-paper"
          >
            Clear filters
          </Button>
        </>
      ) : (
        <>
          <h2 className="text-lg font-bold tracking-tight text-brand-navy">No announcements yet</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-brand-muted">
            Create the first advisory. It will appear immediately in the resident portal.
          </p>
          <Button
            onClick={onCreate}
            className="mt-5 h-10 gap-2 rounded-lg bg-brand-blue px-4 text-sm font-semibold text-white hover:bg-brand-navy"
          >
            <Plus className="size-4" />
            Create first announcement
          </Button>
        </>
      )}
    </div>
  )
}

export default function AdminAnnouncements() {
  const [announcements, setAnnouncements] = useState([])
  const [barangays, setBarangays] = useState([])
  const [isBarangayLoading, setIsBarangayLoading] = useState(true)
  const [barangayError, setBarangayError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All categories')
  const [barangayFilter, setBarangayFilter] = useState('All barangays')
  const initialData = useMemo(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const bg = params.get('barangay')
      const cause = params.get('cause')
      if (bg || cause) {
        return {
          form: { title: '', body: '', barangay: bg || '', category: 'advisory' },
          isOpen: true,
          cause: cause || '',
        }
      }
    }
    return { form: emptyForm(), isOpen: false, cause: '' }
  }, [])

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [isFormOpen, setIsFormOpen] = useState(initialData.isOpen)
  const [editingId, setEditingId] = useState(null)
  const [draftId, setDraftId] = useState(null)
  const [deletingAnnouncement, setDeletingAnnouncement] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [toast, setToast] = useState(null)
  const [formError, setFormError] = useState('')
  const [form, setForm] = useState(initialData.form)
  const [isAiDrafterOpen, setIsAiDrafterOpen] = useState(initialData.isOpen)
  const [aiCause, setAiCause] = useState(initialData.cause)
  const [aiEta, setAiEta] = useState('')
  const [aiSitios, setAiSitios] = useState('')
  const [aiLanguage, setAiLanguage] = useState('en')
  const [isGeneratingAi, setIsGeneratingAi] = useState(false)

  const handleGenerateAiAdvisory = async () => {
    if (isGeneratingAi) return
    setIsGeneratingAi(true)
    try {
      const result = await generatePublicAdvisory({
        category: form.category || 'advisory',
        barangay: form.barangay || '',
        cause: aiCause,
        eta: aiEta,
        affectedSitios: aiSitios,
        language: aiLanguage,
      })
      if (result) {
        setForm((prev) => ({
          ...prev,
          title: result.title || prev.title,
          body: result.body || prev.body,
          category: draftId ? prev.category : result.category || prev.category,
          barangay: draftId ? prev.barangay : result.barangay || prev.barangay,
        }))
        showToast('AI draft generated! You can review or edit.')
      }
    } catch {
      showToast('Could not generate AI draft.')
    } finally {
      setIsGeneratingAi(false)
    }
  }

  const showToast = (message, tone = 'ok') => {
    setToast({ message, tone })
    setTimeout(() => setToast(null), 3500)
  }

  const reload = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  useEffect(() => {
    let active = true

    loadAnnouncements(100)
      .then((rows) => {
        if (active) {
          setAnnouncements(rows)
          setLoadError('')
        }
      })
      .catch(() => {
        if (active) {
          setAnnouncements([])
          setLoadError('We could not load announcements. Check your connection and try again.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  useEffect(() => {
    let active = true

    loadBarangays()
      .then((rows) => {
        if (!active) return
        setBarangays(rows)
        setBarangayError('')

      })
      .catch(() => {
        if (active) {
          setBarangays([])
          setBarangayError('Could not load barangays. Run supabase/barangay.sql, then reload.')
        }
      })
      .finally(() => {
        if (active) setIsBarangayLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  const barangayOptions = useMemo(() => {
    const names = new Set(barangays.map((barangay) => barangay.name))
    announcements.forEach((announcement) => {
      announcement.barangay?.split(',').forEach(name => names.add(name.trim()))
    })
    return ['All barangays', ...names]
  }, [barangays, announcements])

  const filteredAnnouncements = useMemo(() => announcements.filter((announcement) => {
    const search = query.trim().toLowerCase()
    const matchesQuery = !search || [announcement.title, announcement.body, announcement.barangay, announcement.category].some((value) => (value || '').toLowerCase().includes(search))
    const matchesCategory = categoryFilter === 'All categories' || announcement.category === categoryFilter
    const matchesBarangay = barangayFilter === 'All barangays' || announcement.barangay?.split(',').some(name => name.trim() === barangayFilter)
    return matchesQuery && matchesCategory && matchesBarangay
  }), [announcements, query, categoryFilter, barangayFilter])

  const totalPages = Math.max(1, Math.ceil(filteredAnnouncements.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginatedAnnouncements = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredAnnouncements.slice(start, start + pageSize)
  }, [filteredAnnouncements, safePage, pageSize])

  function updateForm(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  function openCreate() {
    setDraftId(null)
    setEditingId(null)
    setForm(emptyForm())
    setFormError('')
    setIsFormOpen(true)
  }

  function openEdit(announcement) {
    setDraftId(null)
    setEditingId(announcement.id)
    setForm(formFromAnnouncement(announcement))
    setFormError('')
    setIsFormOpen(true)
  }

  async function saveAnnouncement(event) {
    event.preventDefault()
    if (isSubmitting) return

    setIsSubmitting(true)
    setFormError('')

    try {
      const payload = { ...form, barangay: form.barangay || null }
      if (editingId) {
        const updated = await updateAnnouncement(editingId, payload)
        setAnnouncements((current) => current.map((row) => (row.id === updated.id ? updated : row)))
        showToast('Announcement updated.')
      } else {
        const created = await createAnnouncement({ ...payload, draftId })
        if (draftId) setReloadKey(v => v + 1)
        setAnnouncements((current) => [created, ...current])
        setForm(emptyForm(created.barangay ?? ''))
        showToast('Announcement published to residents.')
      }

      setEditingId(null)
      setIsFormOpen(false)
    } catch (error) {
      setFormError(formatErrorMessage(error, 'Could not save this announcement. Check your connection and try again.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function deleteCurrentAnnouncement() {
    if (!deletingAnnouncement || isDeleting) return

    setIsDeleting(true)
    try {
      await deleteAnnouncement(deletingAnnouncement.id)
      setAnnouncements((current) => current.filter((row) => row.id !== deletingAnnouncement.id))
      setDeletingAnnouncement(null)
      showToast('Announcement deleted.')
    } catch {
      setDeletingAnnouncement(null)
      showToast('We could not delete this announcement. Check your connection and try again.', 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <SidebarProvider>
      <AdminSidebar activePath="/admin/announcements" />
      <SidebarInset className="min-h-screen bg-brand-paper">
        <AdminNavbar title="Workspace" section="Announcements" />

        {toast && (
          <div
            role="status"
            className={`pw-toast fixed top-5 right-5 z-[100] flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold text-white shadow-xl ${toast.tone === 'error' ? 'bg-[#b42318]' : 'bg-brand-navy'}`}
          >
            {toast.tone === 'error'
              ? <XCircle className="size-4" aria-hidden="true" />
              : <Check className="size-4 text-brand-yellow" aria-hidden="true" />}
            <span>{toast.message}</span>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1400px]">
            <PageHeader
              className="mb-6"
              title="Announcements"
              description="Publish advisories, maintenance notices and restoration updates for residents."
              actions={
                <Button
                  onClick={openCreate}
                  className="h-10 gap-2 rounded-lg bg-brand-blue px-4 text-sm font-semibold text-white shadow-sm hover:bg-brand-navy"
                >
                  <Plus className="size-4" />
                  New Announcement
                </Button>
              }
            />

            <PublishingSetting />
            <AdvisoryDrafts key={reloadKey} openDraft={(id, draft) => {
              setEditingId(null)
              setDraftId(id)
              setForm(draft)
              setFormError('')
              setAiCause(draft.body)
              setIsAiDrafterOpen(false)
              setIsFormOpen(true)
            }} />

            <section className="pw-card pw-fade-up pw-stagger-1 overflow-hidden">
              <div className="border-b border-brand-line p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="relative min-w-0 flex-1 lg:max-w-md">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-brand-muted"
                      aria-hidden="true"
                    />
                    <Input
                      type="text"
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value)
                        setPage(1)
                      }}
                      placeholder="Search announcements..."
                      aria-label="Search announcements"
                      className="h-10 w-full rounded-xl border-brand-line bg-white pl-9 pr-9 text-xs font-medium text-brand-ink placeholder:text-brand-muted focus-visible:border-brand-line focus-visible:ring-0 sm:text-sm"
                    />
                    {query && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => {
                          setQuery('')
                          setPage(1)
                        }}
                        aria-label="Clear search query"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full text-brand-muted hover:bg-brand-line/50 hover:text-brand-ink cursor-pointer"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      value={categoryFilter}
                      onChange={(event) => {
                        setCategoryFilter(event.target.value)
                        setPage(1)
                      }}
                      aria-label="Filter by category"
                      className="h-10 rounded-xl border border-brand-line bg-white px-3 text-xs font-semibold text-brand-ink focus:border-brand-blue focus:outline-none cursor-pointer"
                    >
                      <option value="All categories">All categories</option>
                      {categoryOptions.map((category) => (
                        <option key={category.value} value={category.value}>
                          {category.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={barangayFilter}
                      onChange={(event) => {
                        setBarangayFilter(event.target.value)
                        setPage(1)
                      }}
                      aria-label="Filter by barangay"
                      className="h-10 rounded-xl border border-brand-line bg-white px-3 text-xs font-semibold text-brand-ink focus:border-brand-blue focus:outline-none cursor-pointer"
                    >
                      {barangayOptions.map((barangay) => (
                        <option key={barangay} value={barangay}>
                          {barangay}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {isLoading ? (
                <p className="px-5 py-12 text-center text-sm font-semibold text-brand-muted">Loading announcements…</p>
              ) : loadError ? (
                <div className="px-5 py-12 text-center">
                  <p className="text-sm font-bold text-[#b42318]">{loadError}</p>
                  <button
                    type="button"
                    className="mt-2 text-xs font-bold text-brand-blue underline underline-offset-4"
                    onClick={reload}
                  >
                    Try again
                  </button>
                </div>
              ) : filteredAnnouncements.length === 0 ? (
                <EmptyAnnouncementState
                  hasAny={announcements.length > 0}
                  onCreate={openCreate}
                  onClear={() => { setQuery(''); setCategoryFilter('All categories'); setBarangayFilter('All barangays'); setPage(1) }}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-brand-line bg-brand-paper/80 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                        <th className="h-11 px-5">Announcement</th>
                        <th className="h-11 px-5">Category</th>
                        <th className="h-11 px-5">Published</th>
                        <th className="h-11 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-line">
                      {paginatedAnnouncements.map((announcement) => {
                        const category = categoryOptions.find((option) => option.value === announcement.category)?.label ?? announcement.category
                        return (
                          <tr key={announcement.id} className="transition-colors hover:bg-brand-paper/70">
                            <td className="min-w-0 max-w-[420px] px-5 py-3.5">
                              <p className="truncate font-bold text-brand-ink">{announcement.title || 'Untitled announcement'}</p>
                              <p className="mt-0.5 text-xs text-brand-muted">
                                {announcement.barangay ? `Brgy. ${announcement.barangay}` : 'All barangays'}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 text-brand-ink">
                              <span className="inline-flex items-center rounded-full border border-brand-line bg-[#e5e9f6] px-2.5 py-0.5 text-[11px] font-bold text-brand-blue">
                                {category}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 text-brand-ink">
                              {formatPublishedAt(announcement.publishedAt)}
                            </td>
                            <td className="px-5 py-4">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEdit(announcement)}
                                  aria-label={`Edit ${announcement.title || 'announcement'}`}
                                  title="Edit"
                                  className="grid size-9 place-items-center rounded-lg border border-brand-line bg-white text-brand-muted transition-colors hover:bg-brand-paper hover:text-brand-navy cursor-pointer"
                                >
                                  <Pencil className="size-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingAnnouncement(announcement)}
                                  aria-label={`Delete ${announcement.title || 'announcement'}`}
                                  title="Delete"
                                  className="grid size-9 place-items-center rounded-lg border border-[#f3c7c3] bg-white text-[#b42318] transition-colors hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="size-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {!isLoading && !loadError && (
                <Pagination
                  page={safePage}
                  pageSize={pageSize}
                  total={filteredAnnouncements.length}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size)
                    setPage(1)
                  }}
                />
              )}
            </section>
          </div>
        </main>
      </SidebarInset>

      <AnnouncementFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        editingId={editingId}
        draftId={draftId}
        form={form}
        formError={formError}
        updateForm={updateForm}
        setForm={setForm}
        saveAnnouncement={saveAnnouncement}
        isSubmitting={isSubmitting}
        isAiDrafterOpen={isAiDrafterOpen}
        setIsAiDrafterOpen={setIsAiDrafterOpen}
        aiCause={aiCause}
        setAiCause={setAiCause}
        aiSitios={aiSitios}
        setAiSitios={setAiSitios}
        aiEta={aiEta}
        setAiEta={setAiEta}
        aiLanguage={aiLanguage}
        setAiLanguage={setAiLanguage}
        isGeneratingAi={isGeneratingAi}
        onGenerateAiAdvisory={handleGenerateAiAdvisory}
        categoryOptions={categoryOptions}
        barangays={barangays}
        barangayError={barangayError}
        isBarangayLoading={isBarangayLoading}
      />

      <AnnouncementDeleteDialog
        announcement={deletingAnnouncement}
        onClose={() => setDeletingAnnouncement(null)}
        onDelete={deleteCurrentAnnouncement}
        isDeleting={isDeleting}
        formatPublishedAt={formatPublishedAt}
      />
    </SidebarProvider>
  )
}
