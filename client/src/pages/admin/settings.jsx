import { Check, Settings2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import AdminNavbar from '../../components/admin/navbar'
import AdminSidebar from '../../components/admin/sidebar'
import PageHeader from '../../components/common/pageHeader'
import { SidebarInset, SidebarProvider } from '../../components/ui/sidebar'
import { Skeleton } from '../../components/ui/skeleton'
import {
  loadReportCategories,
  loadRolePermissions,
  loadSystemSettings,
  setRolePermission,
  updateReportCategory,
  updateSystemSetting,
} from '../../lib/systemSettings'
import { formatErrorMessage } from '../../lib/errors'

const roleLabels = { admin: 'Administrator', staff: 'Staff', resident: 'Resident' }
const builtInStatuses = [
  { value: 'submitted', label: 'Submitted', dot: 'bg-amber-500', note: 'Submitted by a resident and waiting for verification.' },
  { value: 'verified', label: 'Verified', dot: 'bg-sky-600', note: 'Verified and ready for field dispatch.' },
  { value: 'dispatched', label: 'Dispatched', dot: 'bg-indigo-600', note: 'Assigned to a field crew or lineman.' },
  { value: 'arrived', label: 'Arrived', dot: 'bg-teal-600', note: 'Field crew confirmed arrival on site.' },
  { value: 'resolved', label: 'Resolved', dot: 'bg-emerald-600', note: 'Service restored and report closed.' },
  { value: 'rejected', label: 'Rejected', dot: 'bg-rose-500', note: 'Terminal admin decision.' },
]

export default function AdminSettings() {
  const [settings, setSettings] = useState([])
  const [permissions, setPermissions] = useState([])
  const [categories, setCategories] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [toast, setToast] = useState('')
  const [formError, setFormError] = useState('')

  const showToast = (message) => {
    setToast(message)
    setTimeout(() => setToast(''), 3500)
  }

  useEffect(() => {
    let active = true

    Promise.all([loadSystemSettings(), loadRolePermissions(), loadReportCategories()])
      .then(([nextSettings, nextPermissions, nextCategories]) => {
        if (!active) return
        setSettings(nextSettings)
        setPermissions(nextPermissions)
        setCategories(nextCategories)
      })
      .catch(() => {
        if (active) setLoadError('We could not load system settings. Run supabase/system_setting.sql, supabase/role_permission.sql, and supabase/report_category.sql and try again.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const permissionByRole = useMemo(() => {
    const groups = {}
    permissions.forEach((row) => {
      groups[row.role] = groups[row.role] ?? []
      groups[row.role].push(row)
    })
    return groups
  }, [permissions])

  async function saveSetting(setting) {
    if (isSaving) return
    setIsSaving(true)
    setFormError('')
    try {
      const updated = await updateSystemSetting(setting.key, setting.value)
      setSettings((current) => current.map((row) => (row.key === updated.key ? updated : row)))
      showToast(`${setting.key.replaceAll('_', ' ')} saved.`)
    } catch (error) {
      setFormError(formatErrorMessage(error, 'Could not save this setting.'))
    } finally {
      setIsSaving(false)
    }
  }

  async function togglePermission(row) {
    if (isSaving) return
    setIsSaving(true)
    setFormError('')
    try {
      const updated = await setRolePermission(row.id, !row.enabled)
      setPermissions((current) => current.map((item) => (item.id === updated.id ? updated : item)))
      showToast(`${row.role} ${row.permission} ${updated.enabled ? 'enabled' : 'disabled'}.`)
    } catch (error) {
      setFormError(formatErrorMessage(error, 'Could not update this permission.'))
    } finally {
      setIsSaving(false)
    }
  }

  async function saveCategory(category) {
    if (isSaving) return
    setIsSaving(true)
    setFormError('')
    try {
      const updated = await updateReportCategory(category.id, {
        label: category.label,
        description: category.description,
        isActive: category.isActive,
        sortOrder: category.sortOrder,
      })
      setCategories((current) => current.map((item) => (item.id === updated.id ? updated : item)))
      showToast(`${updated.label} updated.`)
    } catch (error) {
      setFormError(formatErrorMessage(error, 'Could not update this category.'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <SidebarProvider>
      <AdminSidebar activePath="/admin/settings" />
      <SidebarInset className="min-h-screen bg-brand-paper">
        <AdminNavbar title="Administration" section="System settings" />

        {toast && (
          <div className="pw-toast fixed top-5 right-5 z-[100] flex items-center gap-2.5 rounded-2xl bg-brand-navy px-4 py-3 text-xs font-bold text-white shadow-xl">
            <Check className="size-4 text-brand-yellow" />
            <span>{toast}</span>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1400px]">
            <PageHeader
              className="mb-6"
              title="System settings and access control"
              description="Manage application values, role permissions, report categories and built-in report statuses."
            />

            {formError && <p role="alert" className="mb-5 rounded-xl border border-[#f3c7c3] bg-white px-4 py-3 text-sm font-semibold text-[#b42318]">{formError}</p>}

            {isLoading ? (
              <div role="status" className="grid gap-6 xl:grid-cols-2">
                <span className="sr-only">Loading settings…</span>
                {[0, 1].map((index) => (
                  <div key={index} className="pw-card space-y-4 p-5">
                    <div className="flex items-center gap-3">
                      <Skeleton className="size-10 rounded-xl" />
                      <div className="space-y-2">
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="h-3 w-48" />
                      </div>
                    </div>
                    <Skeleton className="h-12 w-full rounded-xl" />
                    <Skeleton className="h-12 w-full rounded-xl" />
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <p className="rounded-2xl border border-[#f3c7c3] bg-white p-10 text-center text-sm font-bold text-[#b42318]">{loadError}</p>
            ) : (
              <div className="pw-fade-up pw-stagger-1 grid gap-6 xl:grid-cols-2">
                <section className="pw-card p-5">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-brand-tint text-brand-blue"><Settings2 className="size-5" /></span>
                    <div>
                      <h2 className="font-bold text-brand-navy">Application settings</h2>
                      <p className="text-xs text-brand-muted">Public and operational values saved in Supabase.</p>
                    </div>
                  </div>
                  <div className="mt-5 space-y-4">
                    {settings.map((setting) => (
                      <div key={setting.key} className="flex flex-col gap-2 border-b border-brand-line/70 pb-4 last:border-0 last:pb-0 sm:flex-row sm:items-end">
                        <label className="min-w-0 flex-1 space-y-1.5 text-xs font-semibold text-brand-muted">
                          <span className="capitalize">{setting.key.replaceAll('_', ' ')}</span>
                          {setting.description && <span className="block font-normal normal-case text-brand-muted">{setting.description}</span>}
                          <input
                            value={setting.value}
                            onChange={(event) => setSettings((current) => current.map((row) => (row.key === setting.key ? { ...row, value: event.target.value } : row)))}
                            className="h-10 w-full rounded-xl border border-brand-line bg-white px-3 text-sm font-normal text-brand-ink outline-none transition-all focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15"
                          />
                        </label>
                        <button type="button" onClick={() => saveSetting(setting)} disabled={isSaving} className="h-10 shrink-0 rounded-xl bg-brand-blue px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-navy disabled:opacity-60 cursor-pointer">
                          {isSaving ? 'Saving…' : 'Save'}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="pw-card p-5">
                  <h2 className="font-bold text-brand-navy">Built-in report statuses</h2>
                  <p className="mt-1 text-xs text-brand-muted">Statuses are fixed by the Supabase constraint so resident, staff and admin views stay aligned.</p>
                  <div className="mt-4 space-y-2.5">
                    {builtInStatuses.map((status) => (
                      <div key={status.value} className="flex items-start gap-2.5 rounded-xl border border-brand-line/70 bg-brand-paper/75 p-3">
                        <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${status.dot}`} aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-brand-navy">{status.label}</p>
                          <p className="text-xs text-brand-muted">{status.note}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="pw-card p-5 xl:col-span-2">
                  <h2 className="font-bold text-brand-navy">Roles and permissions</h2>
                  <p className="mt-1 text-xs text-brand-muted">Toggle what each role may do. RLS and route guards still enforce the three core roles.</p>
                  <div className="mt-5 grid gap-4 lg:grid-cols-3">
                    {Object.entries(permissionByRole).map(([role, rows]) => (
                      <div key={role} className="rounded-xl border border-brand-line bg-brand-paper/40 p-4">
                        <h3 className="font-bold text-brand-navy">{roleLabels[role] ?? role}</h3>
                        <div className="mt-3 space-y-2">
                          {rows.map((row) => (
                            <label key={row.id} className="flex items-center justify-between gap-3 rounded-xl border border-brand-line/70 bg-white px-3 py-2 text-xs font-semibold text-brand-ink cursor-pointer">
                              <span>{row.permission.replaceAll('_', ' ')}</span>
                              <input
                                type="checkbox"
                                checked={row.enabled}
                                disabled={isSaving}
                                onChange={() => togglePermission(row)}
                                className="size-4 rounded border-brand-line accent-brand-blue cursor-pointer"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="pw-card p-5 xl:col-span-2">
                  <h2 className="font-bold text-brand-navy">Report categories</h2>
                  <p className="mt-1 text-xs text-brand-muted">Rename, reorder or hide the outage categories used by the report form.</p>
                  <div className="mt-5 space-y-2.5">
                    {categories.map((category) => (
                      <div key={category.id} className="grid gap-3 rounded-xl border border-brand-line/80 bg-brand-paper/65 p-3.5 md:grid-cols-[175px_1fr_96px_auto] md:items-end">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">Value</p>
                          <p className="font-mono text-xs font-semibold text-brand-navy">{category.value}</p>
                        </div>
                        <label className="space-y-1 text-xs font-semibold text-brand-muted">
                          Label
                          <input value={category.label} onChange={(event) => setCategories((current) => current.map((row) => (row.id === category.id ? { ...row, label: event.target.value } : row)))} className="h-9 w-full rounded-xl border border-brand-line bg-white px-3 text-sm font-normal text-brand-ink outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15" />
                        </label>
                        <label className="space-y-1 text-xs font-semibold text-brand-muted">
                          Sort
                          <input value={category.sortOrder} onChange={(event) => setCategories((current) => current.map((row) => (row.id === category.id ? { ...row, sortOrder: event.target.value } : row)))} type="number" className="h-9 w-full rounded-xl border border-brand-line bg-white px-3 text-sm font-normal tabular-nums text-brand-ink outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15" />
                        </label>
                        <div className="flex h-9 items-center gap-3">
                          <label className="flex items-center gap-2 text-xs font-semibold text-brand-navy cursor-pointer">
                            <input type="checkbox" checked={category.isActive} onChange={(event) => setCategories((current) => current.map((row) => (row.id === category.id ? { ...row, isActive: event.target.checked } : row)))} className="size-4 rounded border-brand-line accent-brand-blue cursor-pointer" />
                            Active
                          </label>
                          <button type="button" onClick={() => saveCategory(category)} disabled={isSaving} className="h-9 rounded-xl bg-brand-blue px-3.5 text-xs font-semibold text-white transition-colors hover:bg-brand-navy disabled:opacity-60 cursor-pointer">
                            Save
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
