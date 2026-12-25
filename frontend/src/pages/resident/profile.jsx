import { ResidentVerification } from '../../components/common/ResidentVerification'
import {
  Calendar,
  Check,
  ChevronRight,
  ClipboardList,
  Languages,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Pencil,
  Send,
  UserRound,
  Zap,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import ResidentProfileModals from '../../components/resident/profileModals'
import { AppUpdateCheck } from '../../components/common/AppUpdate'
import { PhonePushToggleRow } from '../../components/common/PhonePushToggleRow'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { BellLink } from '../../components/layout/BellLink'
import { useLanguage, translate, languages } from '../../lib/i18n'
import { isOnlineStatus } from '../../lib/offlineQueue'
import {
  clearRememberedOfflineAccount,
  getResilientSession,
  navigateTo,
  readRememberedOfflineAccount,
} from '../../lib/offlineSession'
import { markExplicitSignOutPending, supabase } from '../../lib/supabase'
import { saveResidentProfile } from '../../lib/residentProfile'
import { formatErrorMessage } from '../../lib/errors'
import {
  defaultNotificationPreferences,
  loadNotificationPreferences,
  saveNotificationPreferences,
} from '../../lib/notifications'

const initialsOf = (name) =>
  (name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'PW'

export default function ResidentProfile() {
  const { language, setLanguage, t } = useLanguage()
  const [userId, setUserId] = useState(() => readRememberedOfflineAccount()?.id ?? null)
  const [user, setUser] = useState(() => {
    const remembered = readRememberedOfflineAccount()
    return {
      name: remembered?.fullName || '',
      email: remembered?.email || '',
      barangay: remembered?.barangay || '',
      phone: remembered?.contactNumber || '',
    }
  })

  // Load the real user data from Supabase session or cached mobile offline profile
  useEffect(() => {
    let active = true
    const remembered = readRememberedOfflineAccount()

    if (!supabase) return () => { active = false }

    getResilientSession(supabase).then(({ session }) => {
      const authUser = session?.user
      if (!authUser || !active) return
      setUserId(authUser.id)
      const meta = authUser.user_metadata || {}
      setUser({
        name: meta.full_name || authUser.email?.split('@')[0] || remembered?.fullName || '',
        email: authUser.email || remembered?.email || '',
        barangay: meta.barangay || meta.address || remembered?.barangay || 'Not set',
        phone: meta.contact_number || remembered?.contactNumber || '',
      })
    }).catch(() => {})

    return () => { active = false }
  }, [])

  // Notification preferences, persisted on the public.users row.
  const [prefs, setPrefs] = useState(defaultNotificationPreferences)

  useEffect(() => {
    let active = true
    loadNotificationPreferences()
      .then((saved) => {
        if (active) setPrefs(saved)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const togglePref = (key, label) => {
    const next = { ...prefs, [key]: !prefs[key] }
    setPrefs(next)
    saveNotificationPreferences(next)
      .then(() => showToast(next[key] ? t('{label} enabled', { label: t(label) }) : t('{label} disabled', { label: t(label) })))
      .catch(() => showToast(t('Could not save that setting. Try again.')))
  }

  // Interactive Modals
  const [activeModal, setActiveModal] = useState(null) // 'personal' | 'barangay' | 'password' | 'signout'
  const [personalForm, setPersonalForm] = useState({ name: user.name, email: user.email, phone: user.phone })
  const [selectedBarangay, setSelectedBarangay] = useState(user.barangay)
  const [passwordForm, setPasswordForm] = useState({ current: '', newPass: '', confirm: '' })
  const [toastMessage, setToastMessage] = useState('')

  const showToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(''), 3000)
  }

  const handleSavePersonal = async (e) => {
    e.preventDefault()
    let emailChanged = false

    if (supabase) {
      const { data, error: userError } = await supabase.auth.getUser()
      if (userError || !data?.user) {
        showToast(t('Failed to save: {message}', { message: formatErrorMessage(userError, 'Please sign in again.') }))
        return
      }
      const updates = {
        data: {
          full_name: personalForm.name,
          contact_number: personalForm.phone,
        },
      }
      const email = personalForm.email.trim()
      if (email && email !== data?.user?.email) {
        updates.email = email
        emailChanged = true
      }

      const { error } = await supabase.auth.updateUser(updates)
      if (error) {
        showToast(t('Failed to save: {message}', { message: formatErrorMessage(error, 'Could not update your account.') }))
        return
      }

      // Keep the public profile row in sync (RLS allows own-row edits).
      try {
        await saveResidentProfile(supabase, data.user.id, { full_name: personalForm.name, contact_number: personalForm.phone || null })
      } catch (profileError) {
        showToast(t('Failed to save: {message}', { message: formatErrorMessage(profileError, 'Could not update your profile.') }))
        return
      }
    }

    setUser((prev) => ({
      ...prev,
      name: personalForm.name,
      email: emailChanged ? personalForm.email.trim() : prev.email,
      phone: personalForm.phone,
    }))
    setActiveModal(null)
    showToast(emailChanged ? t('Check your inbox to confirm the new email') : t('Personal information updated'))
  }

  const handleSaveBarangay = async (e) => {
    e.preventDefault()
    if (supabase) {
      const { data, error: userError } = await supabase.auth.getUser()
      if (userError || !data?.user) {
        showToast(t('Failed to save: {message}', { message: formatErrorMessage(userError, 'Please sign in again.') }))
        return
      }
      const { error } = await supabase.auth.updateUser({
        data: { barangay: selectedBarangay, address: selectedBarangay },
      })
      if (error) {
        showToast(t('Failed to save: {message}', { message: formatErrorMessage(error, 'Could not update your home barangay.') }))
        return
      }
      try {
        await saveResidentProfile(supabase, data.user.id, { address: selectedBarangay })
      } catch (profileError) {
        showToast(t('Failed to save: {message}', { message: formatErrorMessage(profileError, 'Could not update your profile.') }))
        return
      }
    }
    setUser((prev) => ({ ...prev, barangay: selectedBarangay }))
    setActiveModal(null)
    showToast(t('Home barangay updated to Brgy. {barangay}', { barangay: selectedBarangay }))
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
    setActiveModal(null)
    showToast(t('Password changed successfully'))
  }

  const handleSelectLanguage = (code, label) => {
    setLanguage(code)
    setActiveModal(null)
    showToast(translate(code, 'Language updated to {language}', { language: label }))
  }

  const handleSignOut = async () => {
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
        <div className="pointer-events-none fixed inset-x-0 top-4 z-[1000] flex justify-center px-4">
          <div className="pw-toast flex items-center gap-2 rounded-xl bg-brand-navy px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
            <Check className="size-4 text-brand-yellow" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* TOP HEADER */}
      <PortalHeader>
        <BellLink />
      </PortalHeader>

      {/* MAIN CONTENT AREA */}
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-md px-4 pb-32 pt-5 flex-1">
        {/* Page Title */}
        <h1 className="portal-title mb-5">{t('Profile')}</h1>

        {/* USER PROFILE CARD */}
        <section
          className="pw-card pw-fade-up flex items-center justify-between p-4"
          aria-label={t('User profile card')}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            {/* Avatar Circle with Yellow Ring */}
            <div className="relative flex size-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-blue to-brand-navy ring-[3px] ring-brand-yellow shadow-sm">
              <span className="text-base font-bold text-white tracking-wider">{initialsOf(user.name)}</span>
            </div>

            {/* User Meta Information */}
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-brand-navy leading-tight truncate">
                {user.name}
              </h2>
              <p className="text-xs text-brand-muted font-medium truncate mt-0.5">{user.email}</p>
              <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-brand-muted">
                <MapPin className="size-3 text-brand-blue shrink-0" />
                <span className="truncate">Brgy. {user.barangay}</span>
              </div>
            </div>
          </div>

          {/* Quick Edit Pencil Button */}
          <button
            type="button"
            onClick={() => {
              setPersonalForm({ name: user.name, email: user.email, phone: user.phone })
              setActiveModal('personal')
            }}
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-tint text-brand-blue transition-all hover:bg-brand-tint active:scale-95 cursor-pointer ml-2"
            aria-label={t('Edit profile')}
          >
            <Pencil className="size-4.5" />
          </button>
        </section>

        <ResidentVerification key={userId} userId={userId} />

        {/* ACCOUNT SECTION */}
        <section className="pw-fade-up pw-stagger-1 mt-6">
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-brand-muted">
            {t('Account')}
          </h2>
          <div className="pw-card overflow-hidden divide-y divide-brand-line/60">
            {/* Personal Information */}
            <button
              type="button"
              onClick={() => {
                setPersonalForm({ name: user.name, email: user.email, phone: user.phone })
                setActiveModal('personal')
              }}
              className="flex w-full items-center justify-between p-3.5 text-left transition-colors hover:bg-brand-paper cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <UserRound className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Personal information')}</span>
              </div>
              <ChevronRight className="size-4 text-brand-muted" />
            </button>

            {/* Home Barangay */}
            <button
              type="button"
              onClick={() => {
                setSelectedBarangay(user.barangay)
                setActiveModal('barangay')
              }}
              className="flex w-full items-center justify-between p-3.5 text-left transition-colors hover:bg-brand-paper cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <MapPin className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Home barangay')}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-brand-muted">{user.barangay}</span>
                <ChevronRight className="size-4 text-brand-muted" />
              </div>
            </button>

            {/* Language */}
            <button
              type="button"
              onClick={() => setActiveModal('language')}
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

            {/* Change Password */}
            <button
              type="button"
              onClick={() => {
                setPasswordForm({ current: '', newPass: '', confirm: '' })
                setActiveModal('password')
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

        {/* NOTIFICATIONS SECTION */}
        <section className="pw-fade-up pw-stagger-2 mt-6">
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-brand-muted">
            {t('Notifications')}
          </h2>
          <div className="pw-card overflow-hidden divide-y divide-brand-line/60">
            <PhonePushToggleRow userId={userId} role="resident" onNotify={showToast} />
            {/* Outage Alerts Toggle */}
            <div className="flex items-center justify-between p-3.5">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <Zap className="size-4.5 fill-current" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Outage alerts')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={t('Outage alerts')}
                aria-checked={prefs.outageAlerts}
                onClick={() => togglePref('outageAlerts', 'Outage alerts')}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                  prefs.outageAlerts ? 'bg-brand-blue' : 'bg-brand-line'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    prefs.outageAlerts ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Report Status Updates Toggle */}
            <div className="flex items-center justify-between p-3.5">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <ClipboardList className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Report status updates')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={t('Report status updates')}
                aria-checked={prefs.reportStatusUpdates}
                onClick={() => togglePref('reportStatusUpdates', 'Report status updates')}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                  prefs.reportStatusUpdates ? 'bg-brand-blue' : 'bg-brand-line'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    prefs.reportStatusUpdates ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Scheduled Outage Reminders Toggle */}
            <div className="flex items-center justify-between p-3.5">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <Calendar className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Scheduled outage reminders')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={t('Scheduled outage reminders')}
                aria-checked={prefs.scheduledReminders}
                onClick={() => togglePref('scheduledReminders', 'Scheduled outage reminders')}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                  prefs.scheduledReminders ? 'bg-brand-blue' : 'bg-brand-line'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    prefs.scheduledReminders ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>

        {/* COMMUNITY SECTION */}
        <section className="mt-6">
          <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-brand-muted">
            {t('Community')}
          </h2>
          <div className="pw-card overflow-hidden divide-y divide-brand-line/60">
            <a
              href="/community/announcements"
              className="flex w-full items-center justify-between p-3.5 text-left transition-colors hover:bg-brand-paper no-underline"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <Megaphone className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Advisories')}</span>
              </div>
              <ChevronRight className="size-4 text-brand-muted" />
            </a>

            <a
              href="/community/feedback"
              className="flex w-full items-center justify-between p-3.5 text-left transition-colors hover:bg-brand-paper no-underline"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-tint text-brand-blue">
                  <Send className="size-4.5" />
                </span>
                <span className="text-sm font-bold text-brand-navy">{t('Send feedback')}</span>
              </div>
              <ChevronRight className="size-4 text-brand-muted" />
            </a>
          </div>
        </section>

        <AppUpdateCheck />

        {/* SIGN OUT BUTTON */}
        <button
          type="button"
          onClick={() => setActiveModal('signout')}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#ffccd2] bg-white text-sm font-bold text-[#d92d20] shadow-[0_2px_8px_rgba(217,45,32,0.04)] transition-all hover:bg-[#fff5f5] hover:border-[#fda29b] active:scale-[0.99] cursor-pointer"
        >
          <LogOut className="size-4.5" />
          <span>{t('Sign out')}</span>
        </button>
      </main>

      {/* INTERACTIVE MODALS */}
      <ResidentProfileModals
        activeModal={activeModal}
        setActiveModal={setActiveModal}
        personalForm={personalForm}
        setPersonalForm={setPersonalForm}
        selectedBarangay={selectedBarangay}
        setSelectedBarangay={setSelectedBarangay}
        passwordForm={passwordForm}
        setPasswordForm={setPasswordForm}
        handleSavePersonal={handleSavePersonal}
        handleSaveBarangay={handleSaveBarangay}
        handleSavePassword={handleSavePassword}
        handleSignOut={handleSignOut}
        onSelectLanguage={handleSelectLanguage}
      />

      {/* PERSISTENT BOTTOM NAVIGATION */}
      <PortalMobileNav role="resident" />
    </div>
  )
}

