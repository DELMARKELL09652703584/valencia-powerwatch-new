import { Megaphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Skeleton } from '../../components/ui/skeleton'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { BellLink } from '../../components/layout/BellLink'
import { ResidentAssistant } from '../../components/resident/ResidentAssistant'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { useLanguage } from '../../lib/i18n'
import { loadAnnouncements } from '../../lib/announcements'
import { markAnnouncementsSeen } from '../../lib/notifications'

const categoryMeta = {
  advisory: { label: 'Advisory', badge: 'bg-[#fff1a8] text-brand-warning' },
  maintenance: { label: 'Maintenance', badge: 'bg-[#e5e9f6] text-brand-blue' },
  restoration: { label: 'Restoration', badge: 'bg-[#d9f9e8] text-[#137a48]' },
  general: { label: 'General', badge: 'bg-[#e5e9f6] text-brand-ink' },
}

function formatDate(value, locale) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function ResidentAnnouncements() {
  const { t, locale } = useLanguage()
  const [announcements, setAnnouncements] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    loadAnnouncements()
      .then((rows) => {
        if (!active) return
        setAnnouncements(rows)
        if (rows.length > 0) {
          const latestMs = rows.reduce((max, row) => {
            const ts = new Date(row.publishedAt).getTime()
            return Number.isFinite(ts) ? Math.max(max, ts) : max
          }, 0)
          markAnnouncementsSeen(latestMs)
        }
      })
      .catch(() => {
        if (active) {
          setAnnouncements([])
          setLoadError('We could not load advisories. Check your connection and try again.')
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

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl px-3.5 pb-32 pt-5 sm:px-5 sm:pt-7 md:pb-10">
        <div className="mb-4">
          <h1 className="portal-title">{t('Advisories')}</h1>
          <p className="mt-1 text-xs leading-relaxed text-brand-muted sm:text-sm">{t('Official announcements, maintenance and restoration information.')}</p>
        </div>

        <div className="space-y-2.5 sm:space-y-3">
          {isLoading && (
            <div role="status" aria-busy="true" className="space-y-2.5">
              {[0, 1].map((item) => (
                <div key={item} className="pw-card space-y-2.5 p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-4 w-48" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                  <Skeleton className="h-3.5 w-full" />
                  <Skeleton className="h-3.5 w-2/3" />
                </div>
              ))}
              <span className="sr-only">{t('Loading advisories…')}</span>
            </div>
          )}

          {!isLoading && loadError && (
            <div className="rounded-2xl border border-[#f3c7c3] bg-white px-5 py-10 text-center">
              <p role="alert" className="text-sm font-bold text-[#b42318]">{t(loadError)}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setLoadError('')
                  setIsLoading(true)
                  setReloadKey((value) => value + 1)
                }}
                className="mt-3 min-h-11 cursor-pointer px-4 font-bold text-brand-blue"
              >
                {t('Try again')}
              </Button>
            </div>
          )}

          {!isLoading && !loadError && announcements.map((item, index) => {
            const meta = categoryMeta[item.category] ?? categoryMeta.general
            return (
              <article key={item.id} style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }} className="pw-card pw-fade-up p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="min-w-0 text-sm font-bold leading-snug break-words text-brand-navy sm:text-base">{item.title}</h2>
                  <Badge variant="secondary" className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.badge}`}>{t(meta.label)}</Badge>
                </div>
                <p className="mt-2 text-xs leading-relaxed break-words whitespace-pre-line text-brand-muted sm:text-sm">{item.body}</p>
                <p className="mt-2.5 border-t border-brand-line/70 pt-2 text-[11px] font-semibold text-brand-muted">
                  {item.barangay ? `${t('Brgy. {barangay}', { barangay: item.barangay })} · ` : ''}{formatDate(item.publishedAt, locale)}
                </p>
              </article>
            )
          })}

          {!isLoading && !loadError && announcements.length === 0 && (
            <div className="rounded-2xl border border-dashed border-brand-line bg-white px-5 py-10 text-center">
              <Megaphone className="mx-auto size-8 text-brand-muted" aria-hidden="true" />
              <p className="mt-3 text-sm font-bold text-brand-muted">{t('No advisories yet.')}</p>
              <p className="mt-1 text-xs leading-5 text-brand-muted">{t('Official notices from the utility will appear here.')}</p>
            </div>
          )}
        </div>
      </main>

      <ResidentAssistant />
      <PortalMobileNav role="resident" />
    </div>
  )
}
