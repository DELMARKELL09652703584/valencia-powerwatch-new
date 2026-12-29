import { Check, X, MapPin } from 'lucide-react'
import { languages, useLanguage } from '../../lib/i18n'

import { valenciaBarangays } from '../../lib/geo'

export function ResidentProfileModals({
  activeModal,
  setActiveModal,
  personalForm,
  setPersonalForm,
  selectedBarangay,
  setSelectedBarangay,
  passwordForm,
  setPasswordForm,
  handleSavePersonal,
  handleSaveBarangay,
  handleSavePassword,
  handleSignOut,
  onSelectLanguage,
}) {
  const { language, t } = useLanguage()
  return (
    <>
      {/* INTERACTIVE MODALS */}
      {activeModal && (
        <div className="pw-modal-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/40 p-0 sm:p-4 backdrop-blur-[2px]">
          <div
            className="pw-modal-panel w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-brand-line bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
            role="dialog"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-brand-line pb-3">
              <h3 className="text-base font-bold text-brand-navy">
                {activeModal === 'personal' && t('Personal Information')}
                {activeModal === 'barangay' && t('Select Home Barangay')}
                {activeModal === 'language' && t('Language')}
                {activeModal === 'password' && t('Change Password')}
                {activeModal === 'signout' && t('Sign Out Confirmation')}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label={t('Close')}
                className="pw-interactive grid size-9 place-items-center rounded-xl border border-brand-line/80 bg-white text-brand-muted hover:bg-brand-paper cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="pt-4">
              {activeModal === 'personal' && (
                <form onSubmit={handleSavePersonal} className="space-y-3.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-brand-muted">{t('Full name')}</label>
                    <input
                      type="text"
                      required
                      value={personalForm.name}
                      onChange={(e) => setPersonalForm({ ...personalForm, name: e.target.value })}
                      className="min-h-11 w-full rounded-xl border border-brand-line bg-brand-paper/45 px-3.5 py-2 text-sm text-brand-ink focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-brand-muted">{t('Email address')}</label>
                    <input
                      type="email"
                      required
                      value={personalForm.email}
                      onChange={(e) => setPersonalForm({ ...personalForm, email: e.target.value })}
                      className="min-h-11 w-full rounded-xl border border-brand-line bg-brand-paper/45 px-3.5 py-2 text-sm text-brand-ink focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-brand-muted">{t('Contact number')}</label>
                    <input
                      type="tel"
                      value={personalForm.phone}
                      onChange={(e) => setPersonalForm({ ...personalForm, phone: e.target.value })}
                      className="min-h-11 w-full rounded-xl border border-brand-line bg-brand-paper/45 px-3.5 py-2 text-sm text-brand-ink focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none"
                    />
                  </div>
                  <div className="flex gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="pw-interactive min-h-11 flex-1 rounded-xl border border-brand-line bg-white text-xs font-bold text-brand-navy hover:bg-brand-paper cursor-pointer"
                    >
                      {t('Cancel')}
                    </button>
                    <button
                      type="submit"
                      className="pw-interactive min-h-11 flex-1 rounded-xl bg-brand-blue text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer"
                    >
                      {t('Save changes')}
                    </button>
                  </div>
                </form>
              )}

              {activeModal === 'barangay' && (
                <form onSubmit={handleSaveBarangay} className="space-y-4">
                  <p className="text-xs text-brand-muted">
                    {t('Choose your primary barangay in Valencia City to prioritize relevant power interruption advisories.')}
                  </p>
                  <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                    {valenciaBarangays.map((brgy) => (
                      <label
                        key={brgy}
                        className={`flex items-center justify-between rounded-xl p-2.5 text-xs font-semibold cursor-pointer border transition-colors ${
                          selectedBarangay === brgy
                            ? 'border-brand-blue bg-brand-tint text-brand-navy'
                            : 'border-brand-line bg-white text-brand-ink hover:bg-brand-paper'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <MapPin className="size-3.5 text-brand-blue" />
                          {t('Brgy. {barangay}', { barangay: brgy })}
                        </span>
                        <input
                          type="radio"
                          name="barangay"
                          checked={selectedBarangay === brgy}
                          onChange={() => setSelectedBarangay(brgy)}
                          className="text-brand-blue accent-brand-blue"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="pw-interactive min-h-11 flex-1 rounded-xl border border-brand-line bg-white text-xs font-bold text-brand-navy hover:bg-brand-paper cursor-pointer"
                    >
                      {t('Cancel')}
                    </button>
                    <button
                      type="submit"
                      className="pw-interactive min-h-11 flex-1 rounded-xl bg-brand-blue text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer"
                    >
                      {t('Confirm')}
                    </button>
                  </div>
                </form>
              )}

              {activeModal === 'language' && (
                <div className="space-y-2">
                  <p className="text-xs leading-5 text-brand-muted">
                    {t('Choose the language used across the community portal.')}
                  </p>
                  {languages.map(({ code, label }) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onSelectLanguage(code, label)}
                      className={`pw-interactive flex min-h-12 w-full items-center justify-between rounded-xl border px-3.5 text-sm font-semibold cursor-pointer ${
                        language === code
                          ? 'border-brand-blue bg-brand-tint text-brand-navy'
                          : 'border-brand-line bg-white text-brand-ink hover:bg-brand-paper'
                      }`}
                    >
                      <span>{label}</span>
                      {language === code && <Check className="size-4 text-brand-blue" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              )}

              {activeModal === 'password' && (
                <form onSubmit={handleSavePassword} className="space-y-3.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-brand-muted">{t('Current password')}</label>
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={passwordForm.current}
                      onChange={(e) => setPasswordForm({ ...passwordForm, current: e.target.value })}
                      className="min-h-11 w-full rounded-xl border border-brand-line bg-brand-paper/45 px-3.5 py-2 text-sm text-brand-ink focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-brand-muted">{t('New password')}</label>
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={passwordForm.newPass}
                      onChange={(e) => setPasswordForm({ ...passwordForm, newPass: e.target.value })}
                      className="min-h-11 w-full rounded-xl border border-brand-line bg-brand-paper/45 px-3.5 py-2 text-sm text-brand-ink focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-brand-muted">{t('Confirm new password')}</label>
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={passwordForm.confirm}
                      onChange={(e) => setPasswordForm({ ...passwordForm, confirm: e.target.value })}
                      className="min-h-11 w-full rounded-xl border border-brand-line bg-brand-paper/45 px-3.5 py-2 text-sm text-brand-ink focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/15 focus:outline-none"
                    />
                  </div>
                  <div className="flex gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="pw-interactive min-h-11 flex-1 rounded-xl border border-brand-line bg-white text-xs font-bold text-brand-navy hover:bg-brand-paper cursor-pointer"
                    >
                      {t('Cancel')}
                    </button>
                    <button
                      type="submit"
                      className="pw-interactive min-h-11 flex-1 rounded-xl bg-brand-blue text-xs font-bold text-white shadow-xs hover:bg-brand-navy cursor-pointer"
                    >
                      {t('Update password')}
                    </button>
                  </div>
                </form>
              )}

              {activeModal === 'signout' && (
                <div className="space-y-4">
                  <p className="text-sm text-brand-muted">
                    {t('Are you sure you want to sign out of the Valencia PowerWatch Community Portal?')}
                  </p>
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="pw-interactive min-h-11 flex-1 rounded-xl border border-brand-line bg-white text-xs font-bold text-brand-navy hover:bg-brand-paper cursor-pointer"
                    >
                      {t('Cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="pw-interactive min-h-11 flex-1 rounded-xl bg-red-600 text-xs font-bold text-white shadow-xs hover:bg-red-700 cursor-pointer"
                    >
                      {t('Yes, sign out')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default ResidentProfileModals
