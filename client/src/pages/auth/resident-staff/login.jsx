import { ArrowRight, Download, Eye, EyeOff, LoaderCircle, Lock, Mail, Smartphone, WifiOff } from 'lucide-react'
import { useState } from 'react'
import powerWatchLogo from '../../../assets/logo.svg'
import { PortalAuthLayout } from '../../../components/auth/PortalAuthLayout'
import { Input } from '../../../components/ui/input'
import { useInstallPrompt } from '../../../hooks/useInstallPrompt'
import { useOfflineQueue } from '../../../hooks/useOfflineQueue'
import { formatErrorMessage } from '../../../lib/errors'
import { isOfflineNetworkError } from '../../../lib/offlineQueue'
import {
  clearOfflineUnlock,
  clearRememberedOfflineAccount,
  isOfflineAllowedRole,
  navigateTo,
  readRememberedOfflineAccount,
  saveRememberedOfflineAccount,
  unlockOfflineAccount,
} from '../../../lib/offlineSession'
import { supabase } from '../../../lib/supabase'

// Staff and residents install the same PWA, so one login serves both:
// after sign-in every account is sent to its own portal.
const portalForRole = (role) => (role === 'staff' ? '/staff' : role === 'admin' ? '/admin' : '/community')

function PortalLogin() {
  const [form, setForm] = useState({ email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [status, setStatus] = useState({ type: '', message: '' })
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)
  const [resendStatus, setResendStatus] = useState('')
  const [networkUnreachable, setNetworkUnreachable] = useState(false)
  const [rememberedAccount, setRememberedAccount] = useState(() => readRememberedOfflineAccount())
  const [showInstallHelp, setShowInstallHelp] = useState(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('install') === '1'
  })
  const { canInstall, isInstalled, isIOS, promptInstall } = useInstallPrompt()
  const { isOnline } = useOfflineQueue()

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
    setStatus({ type: '', message: '' })
    setResendStatus('')
  }

  async function handleResendConfirmation() {
    if (!form.email.trim() || !supabase) return
    setResending(true)
    setResendStatus('')
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: form.email.trim(),
    })
    setResending(false)
    if (error) {
      setResendStatus(formatErrorMessage(error, 'Could not resend confirmation email right now. Please try again.'))
    } else {
      setResendStatus('Confirmation email sent! Please check your inbox and spam folder.')
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!form.email.trim() || !form.password) {
      setStatus({ type: 'error', message: 'Enter your email and password to continue.' })
      return
    }

    setLoading(true)
    setStatus({ type: '', message: '' })
    setNetworkUnreachable(false)
    if (!supabase) {
      setLoading(false)
      setStatus({ type: 'error', message: 'Authentication is not configured in this environment.' })
      return
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: form.email.trim(),
        password: form.password,
      })
      if (error) {
        setLoading(false)
        if (isOfflineNetworkError(error)) setNetworkUnreachable(true)
        setStatus({ type: 'error', message: formatErrorMessage(error, 'We could not sign you in. Check your credentials and try again.') })
        return
      }

      let resolvedRole = data.user?.user_metadata?.role || data.user?.app_metadata?.role || 'resident'
      let profile = null
      if (data.user?.id) {
        const { data: userRow } = await supabase
          .from('users')
          .select('role, full_name, address, contact_number')
          .eq('id', data.user.id)
          .maybeSingle()
        if (userRow?.role) {
          resolvedRole = userRow.role
          profile = userRow
        }
      }

      if (isOfflineAllowedRole(resolvedRole)) {
        saveRememberedOfflineAccount({ user: data.user, role: resolvedRole, profile })
      } else {
        clearRememberedOfflineAccount()
      }
      clearOfflineUnlock()
      setLoading(false)
      const target = portalForRole(resolvedRole)
      if (target.startsWith('/admin')) {
        window.location.assign(target)
      } else {
        navigateTo(target, { replace: true })
      }
    } catch (error) {
      setLoading(false)
      if (isOfflineNetworkError(error)) setNetworkUnreachable(true)
      setStatus({ type: 'error', message: formatErrorMessage(error, 'Unable to reach the server. Check your internet connection and try again.') })
    }
  }

  function handleContinueOffline() {
    if (!rememberedAccount || !unlockOfflineAccount(rememberedAccount)) return
    navigateTo(portalForRole(rememberedAccount.role), { replace: true })
  }

  function handleForgetOfflineAccount() {
    clearRememberedOfflineAccount()
    setRememberedAccount(null)
  }

  async function handleInstallClick() {
    if (canInstall) {
      await promptInstall()
    } else {
      setShowInstallHelp((prev) => !prev)
    }
  }

  return (
    <PortalAuthLayout>
      <div className="w-full rounded-2xl border border-brand-line bg-white p-6 shadow-[0_12px_36px_-8px_rgba(20,38,92,0.12)] sm:p-8">
        <div className="pw-pop-in mb-4 flex items-center justify-center gap-2.5 select-none">
          <img src={powerWatchLogo} alt="Valencia PowerWatch" className="size-9 rounded-xl object-contain shadow-xs ring-1 ring-black/5" />
          <span className="text-lg font-bold tracking-tight text-brand-navy">PowerWatch</span>
        </div>

        <div className="pw-fade-up pw-stagger-1 mb-5 text-center sm:mb-6">
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-brand-navy sm:text-[26px]">Sign in to PowerWatch</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-brand-muted sm:text-sm">
            Enter your email and password to access your account.
          </p>
        </div>

        {(!isOnline || networkUnreachable) && (
          <div className="pw-fade-up mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-left">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-800">
                <WifiOff className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-amber-950">
                  {rememberedAccount ? 'No internet — offline access ready' : 'You are currently offline'}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-amber-900">
                  {rememberedAccount
                    ? 'Open your saved mobile portal without internet to submit outage reports and sync them automatically when signal returns.'
                    : 'Sign in once while connected to enable offline access on this phone anytime.'}
                </p>
                {rememberedAccount && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleContinueOffline}
                      className="pw-interactive inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-blue"
                    >
                      <span>Continue offline as {rememberedAccount.fullName || rememberedAccount.email}</span>
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleForgetOfflineAccount}
                      className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-950"
                    >
                      Use different account
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {!isInstalled && (canInstall || isIOS || showInstallHelp) && (
          <div className="pw-fade-up mb-5 rounded-xl border border-brand-blue/20 bg-[#f2f5fc] p-3.5 text-left">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-navy text-brand-yellow">
                  <Smartphone className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-brand-navy">Install Valencia PowerWatch App</p>
                  <p className="text-[11px] text-brand-muted">
                    {isIOS
                      ? 'Tap Share in Safari, then choose Add to Home Screen.'
                      : canInstall
                        ? 'Add the unified Resident & Staff app to your home screen.'
                        : 'Use your browser menu and select Install App or Add to Home Screen.'}
                  </p>
                </div>
              </div>
              {canInstall && (
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="pw-interactive inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-brand-navy px-3 text-xs font-bold text-white hover:bg-brand-blue"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  Install
                </button>
              )}
            </div>
          </div>
        )}

        <form className="pw-fade-up pw-stagger-2 space-y-4 sm:space-y-5" onSubmit={handleSubmit} noValidate>
          <div className="space-y-1.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-brand-muted select-none" htmlFor="login-email">EMAIL</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-brand-muted z-10" />
              <Input className="h-11 w-full rounded-xl border border-brand-line bg-white pl-10 pr-4 text-sm text-brand-ink placeholder:text-brand-muted transition-all duration-150 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 sm:h-12" id="login-email" name="email" type="email" autoComplete="email" placeholder="Enter your email" value={form.email} onChange={updateField} aria-invalid={status.type === 'error'} />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-brand-muted select-none" htmlFor="login-password">PASSWORD</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-brand-muted z-10" />
              <Input className="h-11 w-full rounded-xl border border-brand-line bg-white pl-10 pr-11 text-sm text-brand-ink placeholder:text-brand-muted transition-all duration-150 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 sm:h-12" id="login-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={form.password} onChange={updateField} aria-invalid={status.type === 'error'} />
              <button className="pw-interactive absolute right-3.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-brand-muted hover:text-brand-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue z-10" type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {status.message && (
            <div className="pw-toast rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 space-y-1.5" role="alert">
              <div>{status.message}</div>
              {status.message.toLowerCase().includes('email not confirmed') && (
                <div className="pt-1 border-t border-red-200/60">
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={resending}
                    className="font-bold underline text-brand-blue hover:text-brand-navy cursor-pointer"
                  >
                    {resending ? 'Sending email...' : 'Resend confirmation link'}
                  </button>
                  {resendStatus && (
                    <div className="mt-1 text-[11px] font-medium text-brand-ink">{resendStatus}</div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end pt-0.5">
            <a href="/community/forgot-password" className="text-xs font-semibold text-brand-blue transition-colors hover:text-brand-navy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue">Forgot password?</a>
          </div>

          <div className="pt-2">
            <button className="pw-interactive flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-blue text-sm font-semibold text-white hover:bg-brand-navy active:bg-brand-navy disabled:cursor-not-allowed disabled:opacity-70 sm:h-12" type="submit" disabled={loading}>
              {loading ? <><LoaderCircle className="size-4 animate-spin" /><span>Signing in...</span></> : <><span>Sign in</span><ArrowRight size={16} /></>}
            </button>
          </div>

          <p className="pt-2 text-center text-xs text-brand-muted sm:pt-3">
            New to PowerWatch?{' '}
            <a
              href="/community/register"
              className="font-semibold text-brand-blue transition-colors hover:text-brand-navy hover:underline"
            >
              Create an account
            </a>
          </p>
        </form>
      </div>
    </PortalAuthLayout>
  )
}

export default PortalLogin
