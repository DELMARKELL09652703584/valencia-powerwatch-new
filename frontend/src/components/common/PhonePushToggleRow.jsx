import { BellRing } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLanguage } from '../../lib/i18n'
import {
  disablePhonePushAlerts,
  enablePhonePushAlerts,
  getDevicePushState,
  sendTestPhoneAlert,
} from '../../lib/pushAlerts'

export function PhonePushToggleRow({ userId, role = 'resident', onNotify }) {
  const { t } = useLanguage()
  const [pushState, setPushState] = useState({
    supported: true,
    permission: 'default',
    enabled: false,
    mode: 'off',
  })
  const [isBusy, setIsBusy] = useState(false)

  useEffect(() => {
    let active = true
    getDevicePushState(userId)
      .then((next) => {
        if (active) setPushState(next)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [userId])

  const handleToggle = async () => {
    if (isBusy) return
    setIsBusy(true)
    try {
      if (pushState.enabled) {
        await disablePhonePushAlerts({ userId })
        const next = await getDevicePushState(userId)
        setPushState(next)
        onNotify?.(t('Phone push alerts disabled'))
      } else {
        const result = await enablePhonePushAlerts({ userId })
        const next = await getDevicePushState(userId)
        setPushState(next)
        if (result.ok) {
          onNotify?.(t('Phone push alerts enabled on this device'))
        } else {
          onNotify?.(t(result.reason || 'Could not enable phone notifications.'))
        }
      }
    } finally {
      setIsBusy(false)
    }
  }

  const handleTest = async () => {
    if (isBusy) return
    const shown = await sendTestPhoneAlert({ role })
    onNotify?.(
      shown
        ? t('Test phone alert sent')
        : t('Allow notifications in browser settings to preview phone alerts.'),
    )
  }

  const subtitle = !pushState.supported
    ? t('Browser notifications are not supported on this device.')
    : pushState.permission === 'denied'
      ? t('Notifications are blocked in your browser settings. Allow notifications for PowerWatch to get phone alerts.')
      : role === 'staff'
        ? t('Get phone alerts when new jobs or team dispatches arrive.')
        : t('Get phone alerts when crews are dispatched, approaching nearby, or during brownout advisories.')

  return (
    <div className="p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-blue">
            <BellRing className="size-4.5" />
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-bold text-brand-navy">{t('Phone push alerts')}</span>
            <p className="mt-0.5 max-w-[18rem] text-[10px] leading-4 text-brand-muted break-words">{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-label={t('Phone push alerts')}
          disabled={!pushState.supported || isBusy}
          aria-checked={pushState.enabled}
          onClick={handleToggle}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue disabled:opacity-50 ${
            pushState.enabled ? 'bg-brand-blue' : 'bg-brand-line'
          }`}
        >
          <span
            className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
              pushState.enabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
      {pushState.enabled && pushState.permission === 'granted' && (
        <div className="mt-2.5 pl-12">
          <button
            type="button"
            onClick={handleTest}
            className="inline-flex min-h-8 items-center rounded-xl border border-brand-line bg-brand-paper px-3 py-1 text-[11px] font-bold text-brand-blue hover:bg-brand-tint cursor-pointer"
          >
            {t('Send test phone alert')}
          </button>
        </div>
      )}
    </div>
  )
}
