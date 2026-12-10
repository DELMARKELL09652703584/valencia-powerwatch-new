import { CalendarDays, Megaphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { BellLink } from '../../components/layout/BellLink'
import { ReportOutageLink } from '../../components/resident/reportView'
import { useLanguage } from '../../lib/i18n'
import { loadActiveSchedules } from '../../lib/schedules'
import { loadAnnouncements } from '../../lib/announcements'
import { ScheduleCard } from './schedule'
import { supabase } from '../../lib/supabase'
import { isOnlineStatus } from '../../lib/offlineQueue'
import { getResilientSession, readRememberedOfflineAccount } from '../../lib/offlineSession'

const quickActions = [
  { label: 'Scheduled outages', path: '/community/schedule', icon: CalendarDays },
  { label: 'Advisories', path: '/community/announcements', icon: Megaphone },
]

function RelativeTime({ value }) {
  const { t } = useLanguage()
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000))
  const label = minutes < 1
    ? t('just now')
    : minutes < 60
      ? t('{minutes} min ago', { minutes })
      : minutes < 1440
        ? t('{hours} h ago', { hours: Math.round(minutes / 60) })
        : t('{days} d ago', { days: Math.round(minutes / 1440) })
  return <span>{label}</span>
}

export default function ResidentHome() {
  const { t } = useLanguage()
  const [schedules, setSchedules] = useState([])
  const [announcements, setAnnouncements] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [homeAddress, setHomeAddress] = useState(() => readRememberedOfflineAccount()?.barangay || '')

  useEffect(() => {
    let active = true
    const remembered = readRememberedOfflineAccount()

    if (!supabase) return () => { active = false }

    getResilientSession(supabase).then(async ({ session }) => {
      const user = session?.user
      if (!user || !active) return
      const fallbackAddress = user.user_metadata?.barangay || user.user_metadata?.address || remembered?.barangay || ''
      if (fallbackAddress) setHomeAddress(fallbackAddress)

      if (!isOnlineStatus() || session?.isOfflineSession) return
      const { data: profile } = await supabase.from('users').select('address').eq('id', user.id).maybeSingle()
      if (active && profile?.address) setHomeAddress(profile.address)
    }).catch(() => {})

    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true

    Promise.all([loadActiveSchedules().catch(() => []), loadAnnouncements(3).catch(() => [])])
      .then(([rows, notices]) => {
        if (!active) return
        setSchedules(rows)
        setAnnouncements(notices)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const firstAnnouncement = announcements[0]

  return (
    <div className="min-h-screen bg-brand-paper text-brand-navy">
      <PortalHeader>
        <BellLink />
      </PortalHeader>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl px-3 pb-32 pt-5 sm:px-5 sm:pt-8 md:pb-10">
        <div className="mb-3 sm:mb-5">
          <div>
            <h1 className="portal-title">{t('Power updates')}</h1>
            <p className="mt-1 text-xs leading-5 text-brand-muted">{homeAddress ? `${t('Home barangay')}: ${homeAddress}` : t('Set your home barangay in your profile.')}</p>
          </div>
        </div>

        <ReportOutageLink />

        {isLoading && (
          <section className="mb-3 rounded-2xl bg-brand-blue p-3.5 text-white sm:mb-5 sm:p-5">
            <p className="text-sm font-semibold text-brand-tint" role="status">{t('Loading advisories…')}</p>
          </section>
        )}

        {!isLoading && firstAnnouncement && (
          <section className="relative mb-3 overflow-hidden rounded-2xl bg-brand-blue p-3.5 text-white shadow-[0_9px_22px_rgba(36,68,154,0.2)] sm:mb-5 sm:p-5" aria-labelledby="active-update">
            <div className="relative z-10">
              <span className="mb-2 inline-flex items-center gap-1 rounded-full bg-brand-yellow px-2 py-1 text-[9px] font-extrabold text-brand-navy sm:text-[10px]">
                <span className="size-1.5 rounded-full bg-brand-navy" aria-hidden="true" /> {t('Advisory')}
              </span>
              <h2 id="active-update" className="break-words text-base font-extrabold leading-tight sm:text-xl">{firstAnnouncement.title}</h2>
              <p className="mt-1.5 max-w-prose break-words text-sm leading-5 text-brand-tint">
                {firstAnnouncement.body}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <a href="/community/announcements" className="inline-flex min-h-11 items-center rounded-lg bg-white px-3 text-xs font-bold text-brand-blue no-underline">{t('Read advisories')}</a>
                <span className="text-xs text-brand-tint"><RelativeTime value={firstAnnouncement.publishedAt} /></span>
              </div>
            </div>
          </section>
        )}

        {!isLoading && !firstAnnouncement && (
          <section className="mb-3 rounded-2xl border border-brand-line bg-white p-3.5 sm:mb-5 sm:p-5">
            <p className="text-xs font-semibold text-brand-muted">{t('No advisories yet. When the utility posts one, it will appear here.')}</p>
          </section>
        )}

        <section className="mb-5 grid gap-2 min-[380px]:grid-cols-2 sm:gap-3" aria-label={t('Community shortcuts')}>
          {quickActions.map(({ label, path, icon: Icon }) => (
            <a key={path} href={path} className="flex min-h-13 items-center gap-2.5 rounded-xl border border-brand-line bg-white px-3 text-sm font-semibold leading-tight text-brand-navy no-underline transition-colors hover:bg-brand-tint sm:px-4">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-blue"><Icon className="size-4" aria-hidden="true" /></span>
              <span>{t(label)}</span>
            </a>
          ))}
        </section>

        {schedules.length > 0 && (
          <section aria-labelledby="scheduled-heading">
            <div className="mb-2 flex items-center justify-between sm:mb-3">
              <h2 id="scheduled-heading" className="text-sm font-extrabold tracking-[-.02em] text-brand-navy sm:text-base">{t('Scheduled outages')}</h2>
              <a href="/community/schedule" className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-bold text-brand-blue underline-offset-4 hover:underline">{t('See all')}</a>
            </div>
            <div className="space-y-2 sm:space-y-3">
              {schedules.slice(0, 3).map((schedule) => <ScheduleCard key={schedule.id} schedule={schedule} />)}
            </div>
          </section>
        )}
      </main>

      <PortalMobileNav role="resident" />
    </div>
  )
}
