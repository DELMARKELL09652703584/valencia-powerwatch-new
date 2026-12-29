import { CalendarDays, Megaphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Skeleton } from '../../components/ui/skeleton'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { BellLink } from '../../components/layout/BellLink'
import { ResidentAssistant } from '../../components/resident/ResidentAssistant'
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

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl px-3.5 pb-32 pt-5 sm:px-5 sm:pt-7 md:pb-10">
        <div className="pw-fade-up mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="portal-title">{t('Power updates')}</h1>
          </div>
          <a
            href="/community/profile"
            className="pw-interactive inline-flex min-h-8 items-center gap-1.5 rounded-full border border-brand-line bg-white px-3 py-1 text-xs font-semibold text-brand-navy shadow-2xs no-underline hover:border-brand-blue/35 hover:bg-brand-tint/40"
          >
            <span className="size-2 rounded-full bg-brand-blue" aria-hidden="true" />
            <span>{homeAddress ? `${t('Home barangay')}: ${homeAddress}` : t('Set your home barangay in your profile.')}</span>
          </a>
        </div>

        <div className="pw-fade-up pw-stagger-1">
          <ReportOutageLink />
        </div>

        {isLoading && (
          <section className="pw-fade-up pw-stagger-1 mb-4 rounded-2xl bg-gradient-to-br from-brand-blue to-brand-navy p-4 text-white shadow-[0_12px_28px_-6px_rgba(20,38,92,0.3)] sm:mb-5 sm:p-5" aria-busy="true" role="status">
            <div className="space-y-2.5">
              <div className="h-5 w-20 rounded-full bg-white/20" />
              <div className="h-6 w-3/4 rounded-lg bg-white/20" />
              <div className="h-4 w-full rounded-lg bg-white/15" />
              <div className="h-9 w-28 rounded-xl bg-white/25" />
            </div>
            <span className="sr-only">{t('Loading advisories…')}</span>
          </section>
        )}

        {!isLoading && firstAnnouncement && (
          <section className="pw-fade-up relative mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-blue to-brand-navy p-4 text-white shadow-[0_12px_28px_-6px_rgba(20,38,92,0.3)] sm:mb-5 sm:p-5" aria-labelledby="active-update">
            <div className="relative z-10">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-yellow px-2.5 py-0.5 text-[10px] font-bold text-brand-navy">
                  <span className="size-1.5 rounded-full bg-brand-navy" aria-hidden="true" /> {t('Advisory')}
                </span>
                <span className="text-[11px] font-medium text-brand-tint/90"><RelativeTime value={firstAnnouncement.publishedAt} /></span>
              </div>
              <h2 id="active-update" className="break-words text-base font-bold leading-snug sm:text-xl">{firstAnnouncement.title}</h2>
              <p className="mt-1.5 max-w-prose break-words text-[13px] leading-relaxed text-brand-tint/95 sm:text-sm">
                {firstAnnouncement.body}
              </p>
              <div className="mt-3.5">
                <a href="/community/announcements" className="pw-interactive inline-flex min-h-10 items-center rounded-xl bg-white px-3.5 text-xs font-bold text-brand-navy shadow-xs hover:bg-slate-50 no-underline">{t('Read advisories')}</a>
              </div>
            </div>
          </section>
        )}

        {!isLoading && !firstAnnouncement && (
          <section className="pw-card pw-fade-up mb-4 p-4 sm:mb-5 sm:p-5">
            <p className="text-xs font-semibold text-brand-muted">{t('No advisories yet. When the utility posts one, it will appear here.')}</p>
          </section>
        )}

        <section className="mb-5 grid gap-2.5 min-[380px]:grid-cols-2 sm:gap-3" aria-label={t('Community shortcuts')}>
          {quickActions.map(({ label, path, icon: Icon }, index) => (
            <a
              key={path}
              href={path}
              style={{ animationDelay: `${(index + 1) * 55}ms` }}
              className="pw-card-interactive pw-fade-up flex min-h-14 items-center gap-3 px-3.5 text-sm font-semibold leading-tight text-brand-navy no-underline sm:px-4"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-blue"><Icon className="size-4.5" aria-hidden="true" /></span>
              <span>{t(label)}</span>
            </a>
          ))}
        </section>

        <section className="pw-fade-up pw-stagger-3" aria-labelledby="scheduled-heading">
          <div className="mb-2.5 flex items-center justify-between sm:mb-3">
            <h2 id="scheduled-heading" className="text-sm font-bold tracking-[-0.015em] text-brand-navy sm:text-base">{t('Scheduled outages')}</h2>
            <a href="/community/schedule" className="inline-flex min-h-10 items-center rounded-lg px-2 text-xs font-bold text-brand-blue underline-offset-4 hover:underline">{t('See all')}</a>
          </div>
          {isLoading ? (
            <div className="pw-card flex items-center gap-3 p-3.5">
              <Skeleton className="size-11 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ) : schedules.length > 0 ? (
            <div className="pw-fade-up space-y-2.5 sm:space-y-3">
              {schedules.slice(0, 3).map((schedule) => <ScheduleCard key={schedule.id} schedule={schedule} />)}
            </div>
          ) : (
            <div className="pw-card flex items-center gap-3 border-dashed p-4 text-xs font-medium text-brand-muted">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-paper text-brand-blue">
                <CalendarDays className="size-4" aria-hidden="true" />
              </span>
              <span>{t('No upcoming scheduled maintenance interruptions right now.')}</span>
            </div>
          )}
        </section>
      </main>

      <ResidentAssistant homeBarangay={homeAddress} />
      <PortalMobileNav role="resident" />
    </div>
  )
}
