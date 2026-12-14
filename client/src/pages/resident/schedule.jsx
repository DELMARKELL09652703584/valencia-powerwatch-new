import { CalendarClock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Skeleton } from '../../components/ui/skeleton'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { BellLink } from '../../components/layout/BellLink'
import { ResidentAssistant } from '../../components/resident/ResidentAssistant'
import { useLanguage } from '../../lib/i18n'
import { loadActiveSchedules } from '../../lib/schedules'

export function ScheduleCard({ schedule, style }) {
  const { t, locale } = useLanguage()
  const date = new Date(`${schedule.date}T00:00:00`)
  const month = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(locale, { month: 'short' }).toUpperCase()
  const day = Number.isNaN(date.getTime()) ? schedule.date : String(date.getDate())

  return (
    <article style={style} className="pw-card pw-fade-up flex items-center gap-3 p-2.5 sm:p-3.5">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e5e9f6] text-center text-brand-blue sm:size-12">
        <span className="block text-[8px] font-extrabold leading-none tracking-[.08em]">{month}</span>
        <strong className="block text-base font-extrabold leading-4">{day}</strong>
      </div>
      <div className="min-w-0">
        <h3 className="truncate text-[11px] font-extrabold text-brand-navy sm:text-sm">{schedule.title || t('Scheduled outage')}</h3>
        <p className="mt-0.5 truncate text-[10px] text-brand-muted sm:text-xs">{schedule.barangay ? t('Brgy. {barangay}', { barangay: schedule.barangay }) : t('Multiple barangays')} · {schedule.timeLabel}</p>
        <p className="mt-0.5 truncate text-[10px] text-brand-muted sm:text-xs">{schedule.type}</p>
        {schedule.description && (
          <p className="mt-0.5 line-clamp-2 text-[10px] leading-4 text-brand-muted sm:text-xs">{schedule.description}</p>
        )}
      </div>
    </article>
  )
}

export default function ResidentSchedules() {
  const { t } = useLanguage()
  const [schedules, setSchedules] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    loadActiveSchedules()
      .then((rows) => {
        if (active) {
          setSchedules(rows)
          setLoadError('')
        }
      })
      .catch(() => {
        if (active) {
          setSchedules([])
          setLoadError('We could not load the outage schedule. Check your connection and try again.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  return (
    <div className="min-h-screen bg-brand-paper text-brand-navy">
      <PortalHeader>
        <BellLink />
      </PortalHeader>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl px-3 pb-32 pt-5 sm:px-5 sm:pt-8 md:pb-10">
        <div className="mb-4">
          <h1 className="portal-title">{t('Scheduled outages')}</h1>
          <p className="mt-1 text-[11px] leading-4 text-brand-muted sm:mt-2 sm:text-sm sm:leading-6">{t('Planned maintenance published by the utility in your area.')}</p>
        </div>

        <div className="space-y-2.5 sm:space-y-3">
          {isLoading && (
            <div role="status" aria-busy="true" className="space-y-2.5">
              {[0, 1].map((item) => (
                <div key={item} className="pw-card flex items-center gap-3 p-3.5">
                  <Skeleton className="size-11 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
              <span className="sr-only">{t('Loading the outage schedule…')}</span>
            </div>
          )}
          {!isLoading && loadError && (
            <div className="rounded-2xl border border-[#f3c7c3] bg-white px-5 py-10 text-center">
              <p className="text-sm font-bold text-[#b42318]">{t(loadError)}</p>
              <button type="button" onClick={() => { setLoadError(''); setIsLoading(true); setReloadKey((value) => value + 1) }} className="mt-2 text-xs font-bold text-brand-blue underline underline-offset-4 cursor-pointer">
                {t('Try again')}
              </button>
            </div>
          )}
          {!isLoading && !loadError && schedules.map((schedule, index) => (
            <ScheduleCard
              key={schedule.id}
              schedule={schedule}
              style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }}
            />
          ))}
          {!isLoading && !loadError && schedules.length === 0 && (
            <div className="rounded-2xl border border-dashed border-brand-line bg-white px-5 py-10 text-center">
              <CalendarClock className="mx-auto size-8 text-brand-muted" aria-hidden="true" />
              <p className="mt-3 text-sm font-bold text-brand-muted">{t('No scheduled outages right now.')}</p>
              <p className="mt-1 text-xs leading-5 text-brand-muted">{t('When the utility plans work in your area, it will appear here first.')}</p>
              <a href="/community/reports/new" className="mt-2 inline-block text-xs font-bold text-brand-blue underline underline-offset-4">{t('Report an interruption')}</a>
            </div>
          )}
        </div>
      </main>

      <ResidentAssistant />
      <PortalMobileNav role="resident" />
    </div>
  )
}
