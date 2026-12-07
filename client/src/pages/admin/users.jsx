import {
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import AdminNavbar from '../../components/admin/navbar'
import { AdminUsersCreateDialog, AdminUsersEditDialog } from '../../components/admin/usersModals'
import PageHeader from '../../components/common/pageHeader'
import Pagination from '../../components/common/pagination'
import AdminSidebar from '../../components/admin/sidebar'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import {
  SidebarInset,
  SidebarProvider,
} from '../../components/ui/sidebar'
import { createUnpersistedClient, supabase } from '../../lib/supabase'
import { sendStaffPasswordReset, setUserActive, updateAdminUser } from '../../lib/adminUsers'
import { loadTeams } from '../../lib/teams'
import { loadBarangays } from '../../lib/barangays'
import { formatErrorMessage } from '../../lib/errors'

// Map a public.users row to the shape used by the table (staff + admin only;
// residents are displayed on /admin/residents)
function toUser(u, teamsMap = {}) {
  const role = (u.role || 'resident').toLowerCase()
  const capitalized = role.charAt(0).toUpperCase() + role.slice(1)
  return {
    id: u.id,
    idNumber: u.id_number || '\u2014',
    name: u.full_name || u.email?.split('@')[0] || 'User',
    email: u.email,
    role: capitalized,
    contactNumber: u.contact_number || '\u2014',
    position: u.position || '',
    address: u.address || '',
    teamId: u.team_id || null,
    barangayCode: u.coverage_barangay_code || '',
    teamName: teamsMap[u.team_id] || '',
    isActive: u.is_active !== false,
    rawId: u.id,
    joined: u.created_at ? new Date(u.created_at).toLocaleDateString() : '\u2014',
  }
}

function RoleBadge({ role }) {
  const r = (role || '').toLowerCase()
  if (r === 'admin') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-line bg-[#e5e9f6] px-2.5 py-0.5 text-xs font-bold text-brand-blue">
        <span className="size-1.5 rounded-full bg-brand-blue" />
        Admin
      </span>
    )
  }
  if (r === 'staff') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700">
        <span className="size-1.5 rounded-full bg-amber-500" />
        Staff
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-line bg-[#e5e9f6] px-2.5 py-0.5 text-xs font-bold text-brand-blue">
      <span className="size-1.5 rounded-full bg-brand-blue" />
      Resident
    </span>
  )
}

function AccountStatus({ isActive }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${isActive ? 'border-emerald-100 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-destructive'}`}>
      {isActive ? 'Active' : 'Deactivated'}
    </span>
  )
}

function AdminUsers() {
  const [usersList, setUsersList] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('All') // 'All' | 'Staff' | 'Admin'

  const reload = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  const [sortField, setSortField] = useState('name')
  const [sortOrder, setSortOrder] = useState('asc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [teamsList, setTeamsList] = useState([])
  const [barangaysList, setBarangaysList] = useState([])
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [editingUser, setEditingUser] = useState(null)
  const [editForm, setEditForm] = useState({ fullName: '', idNumber: '', contactNumber: '', position: '', address: '', teamId: '' })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isWorking, setIsWorking] = useState(false)
  const [createError, setCreateError] = useState('')
  const [editError, setEditError] = useState('')
  const [toastMessage, setToastMessage] = useState('')

  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: 'Staff',
    position: 'Line Crew / Responder',
    contactNumber: '',
    address: '',
    idNumber: '',
    teamId: '',
    barangayCode: '',
  })

  // Load registered users and field teams from Supabase
  useEffect(() => {
    let active = true

    async function fetchUsers() {
      if (!supabase) throw new Error('Authentication is not configured in this environment.')
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .neq('role', 'resident')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data || []
    }

    Promise.all([fetchUsers(), loadTeams(), loadBarangays()])
      .then(([rows, teamsData, barangaysData]) => {
        if (!active) return
        setTeamsList(teamsData || [])
        setBarangaysList(barangaysData || [])
        const teamsMap = Object.fromEntries((teamsData || []).map((t) => [t.id, t.name]))
        setUsersList(rows.map((r) => toUser(r, teamsMap)))
        setLoadError('')
      })
      .catch((err) => {
        if (!active) return
        setUsersList([])
        setLoadError(
          err?.message === 'Authentication is not configured in this environment.'
            ? err.message
            : 'We could not load users. Check your connection and try again.',
        )
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  // Handle column sorting
  function toggleSort(field) {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortOrder('asc')
    }
  }

  // Filter & sort logic (Search + Role + Status + Barangay)
  const filteredUsers = useMemo(() => {
    let result = usersList.filter((user) => {
      const q = query.toLowerCase()
      const matchesQuery =
        user.name.toLowerCase().includes(q) ||
        user.email.toLowerCase().includes(q) ||
        user.idNumber.toLowerCase().includes(q)

      const matchesRole =
        roleFilter === 'All' ||
        (user.role || '').toLowerCase() === roleFilter.toLowerCase()

      return matchesQuery && matchesRole
    })

    result.sort((a, b) => {
      const valA = (a[sortField] || '').toLowerCase()
      const valB = (b[sortField] || '').toLowerCase()
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1
      return 0
    })

    return result
  }, [usersList, query, roleFilter, sortField, sortOrder])

  // Pagination slice
  const visibleUsers = useMemo(() => {
    const start = (page - 1) * pageSize
    return filteredUsers.slice(start, start + pageSize)
  }, [filteredUsers, page, pageSize])

  async function handleCreateUser(e) {
    e.preventDefault()
    if (!newUser.name.trim() || !newUser.email.trim()) {
      setCreateError('Full name and email address are required.')
      return
    }
    if (!newUser.password || newUser.password.length < 6) {
      setCreateError('Please provide a password of at least 6 characters.')
      return
    }

    setIsSubmitting(true)
    setCreateError('')

    const tempAuthClient = createUnpersistedClient()
    if (!tempAuthClient) {
      setCreateError('Authentication is not configured in this environment.')
      setIsSubmitting(false)
      return
    }

    try {
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase()
    const idNumber = newUser.idNumber || `STF-${suffix}`

    const { data: signupToken, error: authorizationError } = await supabase.rpc('authorize_staff_signup', {
      p_email: newUser.email.trim(),
      p_team_id: newUser.teamId || null,
      p_barangay_code: newUser.barangayCode || null,
    })
    if (authorizationError || !signupToken) {
      setCreateError(formatErrorMessage(authorizationError, 'Could not authorize staff creation.'))
      setIsSubmitting(false)
      return
    }

    // The one-time authorization is consumed by the database signup trigger.
    const { data: signupData, error: authError } = await tempAuthClient.auth.signUp({
      email: newUser.email.trim(),
      password: newUser.password,
      options: {
        data: {
          full_name: newUser.name.trim(),
          role: 'staff',
          staff_signup_token: signupToken,
          id_number: idNumber,
          position: newUser.position || 'Line Crew / Responder',
          contact_number: newUser.contactNumber ? newUser.contactNumber.trim() : null,
          address: newUser.address ? newUser.address.trim() : null,
        },
      },
    })
    if (authError) {
      setCreateError(formatErrorMessage(authError, 'Could not create the account. Try again.'))
      setIsSubmitting(false)
      return
    }
    if (!signupData.user || signupData.user.identities?.length === 0) {
      setCreateError('The account could not be created. Check whether the email is already registered.')
      setIsSubmitting(false)
      return
    }
    const { data: createdStaff, error: verifyError } = await supabase.from('users')
      .select('id, role, team_id, coverage_barangay_code').eq('id', signupData.user.id).maybeSingle()
    setIsSubmitting(false)
    if (verifyError || createdStaff?.role !== 'staff' || (createdStaff.team_id || '') !== (newUser.teamId || '') || (createdStaff.coverage_barangay_code || '') !== (newUser.barangayCode || '')) {
      setCreateError('The account may have been created, but its staff assignment could not be verified. Refresh the list before retrying.')
      return
    }

    setIsCreateOpen(false)
    reload()
    setToastMessage(`Staff account for ${newUser.name.trim()} created successfully!`)
    setTimeout(() => setToastMessage(''), 4000)

    setNewUser({
      name: '',
      email: '',
      password: '',
      role: 'Staff',
      position: 'Line Crew / Responder',
      contactNumber: '',
      address: '',
      idNumber: '',
      teamId: '',
      barangayCode: '',
    })
    } catch (error) {
      setCreateError(formatErrorMessage(error, 'Could not create the account. Refresh the list before retrying.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const showToast = (message) => {
    setToastMessage(message)
    setTimeout(() => setToastMessage(''), 4000)
  }

  function openEdit(user) {
    setEditingUser(user)
    setEditForm({
      fullName: user.name === '\u2014' ? '' : user.name,
      idNumber: user.idNumber === '\u2014' ? '' : user.idNumber,
      contactNumber: user.contactNumber === '\u2014' ? '' : user.contactNumber,
      position: user.position || 'Line Crew / Responder',
      address: user.address || '',
      teamId: user.teamId || '',
      barangayCode: user.barangayCode || '',
    })
    setEditError('')
    setIsEditOpen(true)
  }

  async function handleSaveEdit(event) {
    event.preventDefault()
    if (!editingUser || isSubmitting) return

    setIsSubmitting(true)
    setEditError('')
    try {
      const fields = editingUser.role.toLowerCase() === 'staff' ? editForm : Object.fromEntries(Object.entries(editForm).filter(([key]) => key !== 'teamId' && key !== 'barangayCode'))
      const updated = await updateAdminUser(editingUser.rawId, fields)
      const teamsMap = Object.fromEntries(teamsList.map((t) => [t.id, t.name]))
      setUsersList((current) => current.map((row) => (row.rawId === updated.id ? toUser(updated.raw, teamsMap) : row)))
      setIsEditOpen(false)
      showToast('Staff account updated.')
    } catch (error) {
      setEditError(formatErrorMessage(error, 'Could not update this account.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleToggleActive() {
    if (!editingUser || isWorking) return
    setIsWorking(true)
    setEditError('')
    try {
      const nextActive = editingUser.isActive === false
      await setUserActive(editingUser.rawId, nextActive)
      setUsersList((current) => current.map((row) => (row.rawId === editingUser.rawId ? { ...row, isActive: nextActive } : row)))
      setEditingUser((current) => current ? { ...current, isActive: nextActive } : current)
      showToast(nextActive ? 'Account reactivated.' : 'Account deactivated.')
    } catch (error) {
      setEditError(formatErrorMessage(error, 'Could not change account status.'))
    } finally {
      setIsWorking(false)
    }
  }

  async function handleResetAccess() {
    if (!editingUser || isWorking) return
    setIsWorking(true)
    setEditError('')
    try {
      await sendStaffPasswordReset(editingUser.email)
      showToast('Password reset link sent.')
    } catch (error) {
      setEditError(formatErrorMessage(error, 'Could not send the reset link.'))
    } finally {
      setIsWorking(false)
    }
  }

  return (
    <SidebarProvider>
      <AdminSidebar activePath="/admin/users" />
      <SidebarInset className="bg-brand-paper min-h-screen">
        <AdminNavbar title="Dashboard" section="Users" />

        {/* Success Toast */}
        {toastMessage && (
          <div className="fixed top-5 right-5 z-[100] flex items-center gap-2.5 rounded-2xl bg-brand-navy px-4 py-3 text-xs font-bold text-white shadow-xl animate-in fade-in slide-in-from-top-3">
            <Check className="size-4 text-brand-yellow" />
            <span>{toastMessage}</span>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1400px]">
            {/* Page Header: Title + Create User Button */}
            <PageHeader
              className="mb-6"
              title="Users Directory"
              description={
                <>
                  Field response staff and administrator accounts — resident accounts are on the{' '}
                  <a href="/admin/residents" className="font-semibold text-brand-blue underline-offset-2 hover:underline">
                    resident directory
                  </a>
                  .
                </>
              }
              actions={
                <Button
                  onClick={() => {
                    setCreateError('')
                    setIsCreateOpen(true)
                  }}
                  className="h-10 gap-2 rounded-lg bg-brand-blue px-4 text-sm font-semibold text-white shadow-sm hover:bg-brand-navy"
                >
                  <Plus className="size-4" />
                  <span>Add staff</span>
                </Button>
              }
            />

            {/* Table Container Card */}
            <section className="overflow-hidden rounded-2xl border border-brand-line bg-white shadow-sm shadow-slate-200/50">
              <div className="border-b border-brand-line p-4">
                <div className="flex flex-wrap items-center gap-3 lg:justify-between">
                  <div className="relative w-full min-w-0 lg:max-w-md lg:flex-1">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-brand-muted"
                      aria-hidden="true"
                    />
                    <Input
                      type="text"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value)
                        setPage(1)
                      }}
                      placeholder="Search by name, email, or ID number..."
                      aria-label="Search users"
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

                  {/* Role Filter Dropdown */}
                  <select
                    value={roleFilter}
                    onChange={(e) => {
                      setRoleFilter(e.target.value)
                      setPage(1)
                    }}
                    aria-label="Filter by role"
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-brand-line bg-white px-3 text-sm font-semibold text-brand-ink focus:border-brand-blue lg:flex-none"
                  >
                    <option value="All">All roles</option>
                    <option value="Staff">Field Staff</option>
                    <option value="Admin">Administrators</option>
                  </select>
                  <select
                    aria-label="Sort users"
                    value={`${sortField}:${sortOrder}`}
                    onChange={(event) => {
                      const [field, order] = event.target.value.split(':')
                      setSortField(field)
                      setSortOrder(order)
                      setPage(1)
                    }}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-brand-line bg-white px-3 text-sm font-semibold text-brand-ink focus:border-brand-blue lg:hidden"
                  >
                    <option value="name:asc">Name A–Z</option>
                    <option value="name:desc">Name Z–A</option>
                    <option value="email:asc">Email A–Z</option>
                    <option value="email:desc">Email Z–A</option>
                    <option value="role:asc">Role A–Z</option>
                    <option value="role:desc">Role Z–A</option>
                  </select>
                </div>
              </div>

              {isLoading && <p role="status" className="p-8 text-center text-sm text-brand-muted">Loading users…</p>}
              {!isLoading && loadError && (
                <div role="alert" className="p-8 text-center">
                  <p className="text-sm font-bold text-destructive">{loadError}</p>
                  <Button variant="outline" type="button" onClick={reload} className="mt-3 min-h-11">Try again</Button>
                </div>
              )}
              {!isLoading && !loadError && visibleUsers.length === 0 && (
                <div className="p-8 text-center">
                  <p className="text-sm font-bold text-brand-navy">{usersList.length ? 'No users match your filters.' : 'No staff or admin accounts to show.'}</p>
                  {usersList.length > 0 && (
                    <Button variant="outline" type="button" className="mt-3 min-h-11" onClick={() => { setQuery(''); setRoleFilter('All'); setPage(1) }}>Clear filters</Button>
                  )}
                </div>
              )}
              {!isLoading && !loadError && visibleUsers.length > 0 && <>
              <ul className="grid list-none gap-3 bg-brand-paper/60 p-3 sm:grid-cols-2 lg:hidden" aria-label="Users">
                {visibleUsers.map((user) => (
                  <li key={user.id} className="min-w-0 rounded-xl border border-brand-line bg-white p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <RoleBadge role={user.role} />
                      <AccountStatus isActive={user.isActive} />
                    </div>
                    <h2 className="mt-2 break-words text-base font-bold text-brand-navy">{user.name}</h2>
                    <p className="break-all text-sm text-brand-muted">{user.email}</p>
                    <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
                      <dt className="text-brand-muted">ID number</dt><dd className="break-words font-semibold">{user.idNumber}</dd>
                      <dt className="text-brand-muted">Contact</dt><dd className="break-words font-semibold">{user.contactNumber}</dd>
                      <dt className="text-brand-muted">Position</dt><dd className="break-words font-semibold">{user.position || '—'}</dd>
                      <dt className="text-brand-muted">Barangay</dt><dd className="break-words font-semibold">{barangaysList.find((barangay) => barangay.code === user.barangayCode)?.name || 'Unassigned'}</dd>
                      <dt className="text-brand-muted">Team</dt><dd className="break-words font-semibold">{user.teamName || 'Unassigned'}</dd>
                      <dt className="text-brand-muted">Joined</dt><dd className="font-semibold">{user.joined}</dd>
                    </dl>
                    <Button type="button" variant="outline" className="mt-4 min-h-11 w-full gap-2 text-brand-blue" onClick={() => openEdit(user)} aria-label={`Edit ${user.name}`}>
                      <Pencil className="size-4" aria-hidden="true" />
                      Edit user
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-brand-line bg-brand-paper/80 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                      <th className="h-11 px-5">ID number</th>
                      <th className="h-11 px-5">
                        <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 cursor-pointer hover:text-brand-ink">
                          <span>Name</span>
                          {sortField === 'name' ? (
                            sortOrder === 'asc' ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />
                          ) : (
                            <ChevronUp className="size-3.5 opacity-30" />
                          )}
                        </button>
                      </th>
                      <th className="h-11 px-5">
                        <button type="button" onClick={() => toggleSort('email')} className="inline-flex items-center gap-1 cursor-pointer hover:text-brand-ink">
                          <span>Email</span>
                          {sortField === 'email' ? (
                            sortOrder === 'asc' ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />
                          ) : (
                            <ChevronDown className="size-3.5 opacity-30" />
                          )}
                        </button>
                      </th>
                      <th className="h-11 px-5">
                        <button type="button" onClick={() => toggleSort('role')} className="inline-flex items-center gap-1 cursor-pointer hover:text-brand-ink">
                          <span>Role</span>
                          {sortField === 'role' ? (
                            sortOrder === 'asc' ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />
                          ) : (
                            <ChevronDown className="size-3.5 opacity-30" />
                          )}
                        </button>
                      </th>
                      <th className="h-11 px-5">Contact</th>
                      <th className="h-11 px-5">Position</th>
                      <th className="h-11 px-5">Assigned barangay</th>
                      <th className="h-11 px-5">Field Team</th>
                      <th className="h-11 px-5">Joined</th>
                      <th className="h-11 px-5">Status</th>
                      <th className="sticky right-0 h-11 border-l border-brand-line bg-brand-paper px-5 text-right">Action</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-brand-line">
                    {visibleUsers.map((user) => (
                      <tr
                        key={user.id}
                        className="transition-colors hover:bg-brand-paper/70"
                      >
                        <td className="px-5 py-4">
                          <span className="inline-block whitespace-nowrap rounded-md border border-brand-line bg-brand-paper px-2 py-0.5 text-xs font-semibold tracking-tight text-brand-muted">
                            {user.idNumber}
                          </span>
                        </td>
                        <td className="px-5 py-4 font-semibold text-brand-ink">{user.name}</td>
                        <td className="px-5 py-4 text-xs text-brand-muted sm:text-sm">{user.email}</td>
                        <td className="px-5 py-4"><RoleBadge role={user.role} /></td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs text-brand-muted sm:text-sm">{user.contactNumber}</td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs font-medium text-brand-muted">
                          {user.position || '—'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs text-brand-muted">
                          {barangaysList.find((barangay) => barangay.code === user.barangayCode)?.name || 'Unassigned'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs font-medium">
                          {user.teamName ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-bold text-brand-blue">
                              {user.teamName}
                            </span>
                          ) : (
                            <span className="text-brand-muted italic text-[11px]">Unassigned</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs text-brand-muted">{user.joined}</td>
                        <td className="px-5 py-4">
                          <AccountStatus isActive={user.isActive} />
                        </td>
                        <td className="sticky right-0 border-l border-brand-line bg-white px-5 py-4">
                          <div className="flex items-center justify-end gap-2">
                            <Button type="button" variant="outline" onClick={() => openEdit(user)} aria-label={`Edit ${user.name}`} className="min-h-10 gap-2 text-brand-blue">
                              <Pencil className="size-4" aria-hidden="true" /> Edit
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}

                  </tbody>
                </table>
              </div>
              </>}

              {/* Common Pagination Component */}
              <Pagination
                page={page}
                pageSize={pageSize}
                total={filteredUsers.length}
                onPageChange={setPage}
                onPageSizeChange={(newSize) => {
                  setPageSize(newSize)
                  setPage(1)
                }}
              />
            </section>
          </div>
        </main>
      </SidebarInset>

      {/* Create User Dialog */}
      <AdminUsersCreateDialog
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
        newUser={newUser}
        setNewUser={setNewUser}
        onCreateUser={handleCreateUser}
        teamsList={teamsList}
        barangaysList={barangaysList}
        isSubmitting={isSubmitting}
        errorMessage={createError}
      />
      <AdminUsersEditDialog
        open={isEditOpen}
        onOpenChange={setIsEditOpen}
        form={editForm}
        setForm={setEditForm}
        onSave={handleSaveEdit}
        onToggleActive={handleToggleActive}
        onResetAccess={handleResetAccess}
        teamsList={teamsList}
        barangaysList={barangaysList}
        isSubmitting={isSubmitting}
        isWorking={isWorking}
        errorMessage={editError}
        user={editingUser}
      />
    </SidebarProvider>
  )
}

export default AdminUsers
