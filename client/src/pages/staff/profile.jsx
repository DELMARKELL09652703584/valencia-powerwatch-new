import {
  Bell,
  Check,
  ChevronRight,
  ClipboardList,
  History,
  Languages,
  Lock,
  LogOut,
  MapPin,
  Phone,
  X,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { AppUpdateCheck } from '../../components/common/AppUpdate'
import { PhonePushToggleRow } from '../../components/common/PhonePushToggleRow'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { loadAssignedReports, stopStaffLiveSharing } from '../../lib/reports'
import { formatErrorMessage } from '../../lib/errors'
import { markExplicitSignOutPending, supabase } from '../../lib/supabase'
import { isOnlineStatus } from '../../lib/offlineQueue'
import {
  clearRememberedOfflineAccount,
  getResilientSession,
  navigateTo,
  readRememberedOfflineAccount,
} from '../../lib/offlineSession'
import { languages, localeFor, translate, useLanguage } from '../../lib/i18n'
import { StaffNotificationsButton } from '../../components/staff/notificationsModal'
import { saveStaffPreference, staffPreferenceDefaults } from '../../lib/staffPreferences'

const initialsOf = (name) =>
  (name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'ST'

export default function StaffProfile() {
  const { language, setLanguage, t } = useLanguage()
  const [userId, setUserId] = useState(() => readRememberedOfflineAccount()?.id ?? null)
  const [staff, setStaff] = useState(() => {
    const remembered = readRememberedOfflineAccount()
    return {
      name: remembered?.fullName || '',
      role: remembered ? 'Field staff' : '',
      staffId: '',
      phone: remembered?.contactNumber || '',
      email: remembered?.email || '',
    }
  })
  const [prefs, setPrefs] = useState(staffPreferenceDefaults)
  const [isSavingPreference, setIsSavingPreference] = useState(false)
  const [reports, setReports] = useState([])

  // Load the real profile row from public.users (cached offline profile as fallback)
  useEffect(() => {
    let active = true
    const remembered = readRememberedOfflineAccount()

    if (supabase) {
      getResilientSession(supabase).then(async ({ session }) => {
        const user = session?.user
        if (!user || !active) return
        setUserId(user.id)
        const meta = user.user_metadata || {}
        setStaff({
          name: meta.full_name || user.email?.split('@')[0] || remembered?.fullName || '',
          role: meta.position || 'Field staff',
          staffId: meta.id_number || '',
          phone: meta.contact_number || remembered?.contactNumber || '',
          email: user.email || remembered?.email || '',
        })

        if (!isOnlineStatus() || session?.isOfflineSession) return
        const { data: row, error } = await supabase
          .from('users')
          .select('full_name, id_number, position, contact_number, email, notification_preferences')
          .eq('id', user.id)
          .maybeSingle()

        if (!active || error || !row) return
        setStaff({
          name: row.full_name || meta.full_name || user.email?.split('@')[0] || '',
          role: row.position || meta.position || 'Field staff',
          staffId: row.id_number || meta.id_number || '',
          phone: row.contact_number || meta.contact_number || '',
          email: row.email || user.email || '',
        })
        setPrefs({ ...staffPreferenceDefaults, ...row.notification_preferences?.staff })
      }).catch(() => {})
    }

    loadAssignedReports()
      .then((rows) => {
        if (active) setReports(rows)
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [])

  const history = useMemo(() => {
    const done = reports.filter((r) => r.tone === 'resolved')
    return {
      completed: done.length,
      active: reports.filter((r) => r.tone !== 'resolved').length,
      recent: done.slice(0, 3),
    }
  }, [reports])

  const onDuty = prefs.onDuty
  const shareLocation = prefs.shareLocation
  const newAssignments = prefs.newAssignments
  const dispatchUpdates = prefs.dispatchUpdates

  const updatePref = async (key, value, message) => {
    if (!supabase || !userId || isSavingPreference) return
    setIsSavingPreference(true)
    try {
      await saveStaffPreference(userId, key, value)
      setPrefs((current) => ({ ...current, [key]: value }))
      showToast(message)
    } catch {
      showToast(t('Could not save the preference. Try again.'))
    } finally {
      setIsSavingPreference(false)
    }
  }

  const setOnDuty = (v) => updatePref('onDuty', v, v ? t('Marked ON DUTY') : t('Marked OFF DUTY'))
  const setShareLocation = (v) => updatePref('shareLocation', v, v ? t('Location sharing active') : t('Location sharing paused'))
  const setNewAssignments = (v) => updatePref('newAssignments', v, v ? t('New assignment alerts on') : t('New assignment alerts off'))
  const setDispatchUpdates = (v) => updatePref('dispatchUpdates', v, v ? t('Dispatch updates on') : t('Dispatch updates off'))

  // Modals state
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [showSignoutModal, setShowSignoutModal] = useState(false)
  const [showLanguageModal, setShowLanguageModal] = useState(false)
  const [passwordForm, setPasswordForm] = useState({ current: '', newPass: '', confirm: '' })
  const [toastMessage, setToastMessage] = useState('')

  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(''), 3000)
  }

  const handleSavePassword = async (e) => {
    e.preventDefault()
    if (passwordForm.newPass !== passwordForm.confirm) {
      showToast(t('Passwords do not match'))
      return
    }
    if (passwordForm.newPass.length < 8) {
      showToast(t('Password must be at least 8 characters'))
      return
    }
    if (supabase) {
      const { error } = await supabase.auth.updateUser({ password: passwordForm.newPass })
      if (error) {
        showToast(t('Failed to change password: {message}', { message: formatErrorMessage(error, 'Could not change password.') }))
        return
      }
    }
    setPasswordForm({ current: '', newPass: '', confirm: '' })
    setShowPasswordModal(false)
    showToast(t('Password changed successfully'))
  }

  const handleSelectLanguage = (code, label) => {
    setLanguage(code)
    setShowLanguageModal(false)
    showToast(translate(code, 'Language updated to {language}', { language: label }))
  }

  const handleSignOut = async () => {
    await stopStaffLiveSharing()
    clearRememberedOfflineAccount()
    markExplicitSignOutPending(true)
    try {
      if (supabase) {
        await supabase.auth
          .signOut({ scope: isOnlineStatus() ? 'global' : 'local' })
          .catch(() => supabase.auth.signOut({ scope: 'local' }).catch(() => {}))
      }
    } finally {
      markExplicitSignOutPending(false)
    }
    navigateTo('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-brand-paper text-brand-navy flex flex-col justify-between">
      {/* Toast Notice */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-2 rounded-xl bg-brand-navy px-4 py-2.5 text-xs font-semibold text-white shadow-xl animate-in fade-in slide-in-from-top-2">
          <Check className="size-4 text-brand-yellow" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* TOP HEADER */}
      <PortalHeader role="staff">
        <StaffNotificationsButton assignedReports={reports} />
      </PortalHeader>

      {/* MAIN CONTENT AREA */}
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-xl flex-1 px-4 pb-32 pt-5 md:pb-10">
        {/* Page Title */}
        <h1 className="portal-title mb-5">{t('Profile')}</h1>

        {/* STAFF IDENTITY CARD */}
        <section
          className="rounded-3xl border border-brand-line bg-white p-4 shadow-[0_4px_20px_rgba(23,43,104,0.04)] flex items-center gap-4"
          aria-label={t('Staff identity card')}
        >
          {/* Avatar Circle with Yellow Accent Ring */}
          <div className="relative flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-blue ring-[3.5px] ring-brand-yellow shadow-sm">
            <span className="text-lg font-black text-white tracking-wider">{initialsOf(staff.name)}</span>
          </div>

          {/* Staff Meta */}
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-brand-navy leading-tight truncate">
              {staff.name}
            </h2>
            <p className="text-xs text-brand-muted font-medium truncate mt-0.5">{staff.role}</p>
            {staff.staffId && <p className="text-xs text-brand-muted font-medium truncate">{t('Staff ID {id}', { id: staff.staffId })}</p>}
            {staff.email && <p className="text-xs text-brand-muted font-medium truncate">{staff.email}</p>}
            {staff.phone && (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-brand-muted font-medium truncate">
                <Phone className="size-3" /> {staff.phone}
              </p>
            )}
          </div>
        </section>

        {/* WORK HISTORY SECTION */}
        <section className="mt-6">
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-brand-muted">
            {t('Work History')}
          </h2>
          <div className="rounded-2xl border border-brand-line bg-white p-3.5 shadow-[0_4px_20px_rgba(23,43,104,0.04)]">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-brand-paper p-3">
                <span className="block text-[10px] font-bold uppercase text-brand-muted">{t('Completed')}</span>
                <span className="text-xl font-black text-brand-navy">{history.completed}</span>
              </div>
              <div className="rounded-xl bg-brand-paper p-3">
                <span className="block text-[10px] font-bold uppercase text-brand-muted">{t('Active')}</span>
                <span className="text-xl font-black text-brand-navy">{history.active}</span>
              </div>
            </div>
            {history.recent.length > 0 && (
              <ul className="mt-3 divide-y divide-brand-paper">
                {history.recent.map((job) => (
                  <li key={job.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-brand-navy">{job.outageType}</p>
                      <p className="truncate text-[11px] text-brand-muted">
                        {job.id} · {t('Brgy. {barangay}', { barangay: job.barangay })}
                        {job.resolvedAt ? ` · ${new Date(job.resolvedAt).toLocaleDateString(localeFor(language), { month: 'short', day: 'numeric' })}` : ''}
                      </p>
                    </div>
                    <Check className="size-4 shrink-0 text-emerald-500" />
                  </li>
                ))}
              </ul>
            )}
            <a
              href="/staff/jobs"
              className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-brand-line py-2 text-xs font-bold text-brand-blue no-underline hover:bg-brand-paper"
            >
              <History className="size-3.5" /> {t('View all completed jobs')}
            </a>
          </div>
        </section>

        {/* DUTY AND LOCATION SECTION */}
        <section className="mt-6">
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-brand-muted">
            {t('Duty and Location')}
          </h2>
          <div className="overflow-hidden rounded-2xl border border-brand-line bg-white shadow-[0_4px_20px_rgba(23,43,104,0.04)] divide-y divide-brand-paper">
            {/* On duty */}
            <div className="flex items-center justify-between p-3.5">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <Zap className="size-4.5 fill-current" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('On duty')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={t('On duty')}
                disabled={!userId || isSavingPreference}
                aria-checked={onDuty}
                onClick={() => setOnDuty(!onDuty)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                  onDuty ? 'bg-brand-blue' : 'bg-brand-line'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    onDuty ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Share live location */}
            <div className="flex items-center justify-between p-3.5">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <MapPin className="size-4.5" />
                </span>
                <div>
                  <span className="text-sm font-bold text-brand-navy">{t('Share live location')}</span>
                  <p className="mt-0.5 max-w-[17rem] text-[10px] leading-4 text-brand-muted">{t('Shared team location may be visible to other signed-in users.')}</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={t('Share live location')}
                disabled={!userId || isSavingPreference}
                aria-checked={shareLocation}
                onClick={() => setShareLocation(!shareLocation)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                  shareLocation ? 'bg-brand-blue' : 'bg-brand-line'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    shareLocation ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>

        {/* NOTIFICATIONS SECTION */}
        <section className="mt-6">
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-brand-muted">
            {t('Notifications')}
          </h2>
          <div className="overflow-hidden rounded-2xl border border-brand-line bg-white shadow-[0_4px_20px_rgba(23,43,104,0.04)] divide-y divide-brand-paper">
            <PhonePushToggleRow userId={userId} role="staff" onNotify={showToast} />
            {/* New assignments */}
            <div className="flex items-center justify-between p-3.5">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <ClipboardList className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('New assignments')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={t('New assignments')}
                disabled={!userId || isSavingPreference}
                aria-checked={newAssignments}
                onClick={() => setNewAssignments(!newAssignments)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                  newAssignments ? 'bg-brand-blue' : 'bg-brand-line'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    newAssignments ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Dispatch updates */}
            <div className="flex items-center justify-between p-3.5">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <Bell className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Dispatch updates')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={t('Dispatch updates')}
                disabled={!userId || isSavingPreference}
                aria-checked={dispatchUpdates}
                onClick={() => setDispatchUpdates(!dispatchUpdates)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                  dispatchUpdates ? 'bg-brand-blue' : 'bg-brand-line'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    dispatchUpdates ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>

        {/* ACCOUNT SECTION */}
        <section className="mt-6">
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-brand-muted">
            {t('Account')}
          </h2>
          <div className="overflow-hidden rounded-2xl border border-brand-line bg-white shadow-[0_4px_20px_rgba(23,43,104,0.04)] divide-y divide-brand-paper">
            <button
              type="button"
              onClick={() => setShowLanguageModal(true)}
              className="flex w-full items-center justify-between p-3.5 text-left transition-colors hover:bg-brand-paper cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <Languages className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Language')}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-brand-muted">{languages.find((item) => item.code === language)?.label}</span>
                <ChevronRight className="size-4 text-brand-muted" />
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setPasswordForm({ current: '', newPass: '', confirm: '' })
                setShowPasswordModal(true)
              }}
              className="flex w-full items-center justify-between p-3.5 text-left transition-colors hover:bg-brand-paper cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <Lock className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Change password')}</span>
              </div>
              <ChevronRight className="size-4 text-brand-muted" />
            </button>
          </div>
        </section>

        <AppUpdateCheck />

        {/* SIGN OUT BUTTON */}
        <button
          type="button"
          onClick={() => setShowSignoutModal(true)}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#ffccd2] bg-white text-sm font-bold text-[#d92d20] shadow-[0_2px_8px_rgba(217,45,32,0.04)] transition-all hover:bg-[#fff5f5] hover:border-[#fda29b] active:scale-[0.99] cursor-pointer"
        >
          <LogOut className="size-4.5" />
          <span>{t('Sign out')}</span>
        </button>
      </main>

      {/* CHANGE PASSWORD MODAL */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4 backdrop-blur-xs animate-in fade-in">
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-brand-line bg-white p-5 shadow-2xl animate-in slide-in-from-bottom-6"
            role="dialog"
          >
            <div className="flex items-center justify-between border-b border-brand-line pb-3">
              <h3 className="text-base font-bold text-brand-navy">{t('Change Password')}</h3>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="grid size-8 place-items-center rounded-full text-brand-muted hover:bg-[#e5e9f6] hover:text-brand-muted"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleSavePassword} className="space-y-3.5 pt-4">
              <div>
                <label className="block text-xs font-semibold text-brand-muted mb-1">{t('Current password')}</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passwordForm.current}
                  onChange={(e) => setPasswordForm({ ...passwordForm, current: e.target.value })}
                  className="w-full rounded-xl border border-brand-line px-3 py-2 text-sm text-brand-ink focus:border-brand-blue focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-muted mb-1">{t('New password')}</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passwordForm.newPass}
                  onChange={(e) => setPasswordForm({ ...passwordForm, newPass: e.target.value })}
                  className="w-full rounded-xl border border-brand-line px-3 py-2 text-sm text-brand-ink focus:border-brand-blue focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-muted mb-1">{t('Confirm new password')}</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passwordForm.confirm}
                  onChange={(e) => setPasswordForm({ ...passwordForm, confirm: e.target.value })}
                  className="w-full rounded-xl border border-brand-line px-3 py-2 text-sm text-brand-ink focus:border-brand-blue focus:outline-none"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="flex-1 rounded-xl border border-brand-line py-2.5 text-xs font-bold text-brand-muted hover:bg-brand-paper cursor-pointer"
                >
                  {t('Cancel')}
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-brand-blue py-2.5 text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer"
                >
                  {t('Update password')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SIGN OUT CONFIRMATION MODAL */}
      {showSignoutModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4 backdrop-blur-xs animate-in fade-in">
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-brand-line bg-white p-5 shadow-2xl animate-in slide-in-from-bottom-6"
            role="dialog"
          >
            <div className="space-y-4">
              <h3 className="text-base font-bold text-brand-navy">{t('Sign Out')}</h3>
              <p className="text-sm text-brand-muted">
                {t('Are you sure you want to sign out of your field workspace? Your live dispatch location will be paused.')}
              </p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSignoutModal(false)}
                  className="flex-1 rounded-xl border border-brand-line py-2.5 text-xs font-bold text-brand-muted hover:bg-brand-paper cursor-pointer"
                >
                  {t('Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex-1 rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-red-700 cursor-pointer"
                >
                  {t('Yes, sign out')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LANGUAGE MODAL */}
      {showLanguageModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4 backdrop-blur-xs animate-in fade-in">
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-brand-line bg-white p-5 shadow-2xl animate-in slide-in-from-bottom-6"
            role="dialog"
          >
            <div className="flex items-center justify-between border-b border-brand-line pb-3">
              <h3 className="text-base font-bold text-brand-navy">{t('Language')}</h3>
              <button
                type="button"
                onClick={() => setShowLanguageModal(false)}
                className="grid size-8 place-items-center rounded-full text-brand-muted hover:bg-[#e5e9f6] hover:text-brand-muted"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-2 pt-4">
              <p className="text-xs leading-5 text-brand-muted">
                {t('Choose the language used across the staff portal.')}
              </p>
              {languages.map(({ code, label }) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleSelectLanguage(code, label)}
                  className={`flex w-full items-center justify-between rounded-xl border p-3 text-sm font-semibold transition-colors ${
                    language === code
                      ? 'border-brand-blue bg-brand-tint text-brand-navy'
                      : 'border-brand-line bg-white text-brand-ink hover:bg-brand-paper'
                  }`}
                >
                  <span>{label}</span>
                  {language === code && <Check className="size-4 text-brand-blue" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PERSISTENT BOTTOM NAVIGATION */}
      <PortalMobileNav role="staff" />
    </div>
  )
}

