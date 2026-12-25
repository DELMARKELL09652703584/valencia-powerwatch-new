import { Bell, Check, ClipboardList, CloudOff, Megaphone } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PortalMobileNav } from '../../components/layout/PortalMobileNav'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { useLanguage } from '../../lib/i18n'
import { useOfflineQueue } from '../../hooks/useOfflineQueue'
import { OFFLINE_SYNC_COMPLETE_EVENT } from '../../lib/offlineQueue'
import { loadAnnouncements } from '../../lib/announcements'
import {
  getLastSeenAnnouncements,
  loadNotifications,
  loadNotificationPreferences,
  markAllNotificationsRead,
  markAnnouncementsSeen,
  markNotificationRead,
} from '../../lib/notifications'
import { loadActiveSchedules } from '../../lib/schedules'
import { Skeleton } from '../../components/ui/skeleton'

function timeAgo(value, locale, t) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000))
  if (minutes < 1) return t('just now')
  if (minutes < 60) return t('{minutes} min ago', { minutes })
  if (minutes < 1440) return t('{hours} h ago', { hours: Math.round(minutes / 60) })
  return date.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function ResidentNotifications() {
  const { t, locale } = useLanguage()
  const [mountTime] = useState(() => Date.now())
  const [stored, setStored] = useState([])
  const [announcements, setAnnouncements] = useState([])
  const [schedules, setSchedules] = useState([])
  const [preferences, setPreferences] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [isMarking, setIsMarking] = useState(false)
  const [arrivalLastSeen, setArrivalLastSeen] = useState(() => getLastSeenAnnouncements())
  const [arrivalUnreadIds, setArrivalUnreadIds] = useState(null)
  const hasAutoMarkedRef = useRef(false)
  const offlineQueue = useOfflineQueue()

  const reload = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  useEffect(() => {
    const refresh = () => setReloadKey((value) => value + 1)
    window.addEventListener(OFFLINE_SYNC_COMPLETE_EVENT, refresh)
    return () => window.removeEventListener(OFFLINE_SYNC_COMPLETE_EVENT, refresh)
  }, [])

  useEffect(() => {
    let active = true

    Promise.all([
      loadNotifications().catch(() => []),
      loadAnnouncements(50).catch(() => []),
      loadActiveSchedules().catch(() => []),
      loadNotificationPreferences().catch(() => null),
    ])
      .then(([notifications, notices, nextSchedules, prefs]) => {
        if (!active) return
        setStored(notifications)
        setAnnouncements(notices)
        setSchedules(nextSchedules)
        setPreferences(prefs)

        if (!hasAutoMarkedRef.current) {
          hasAutoMarkedRef.current = true
          const unreadStoredIds = notifications.filter((row) => !row.readAt).map((row) => row.id)
          setArrivalUnreadIds(new Set(unreadStoredIds))

          const latestNoticeMs = notices.reduce((max, row) => {
            const ts = new Date(row.publishedAt).getTime()
            return Number.isFinite(ts) ? Math.max(max, ts) : max
          }, 0)

          if (unreadStoredIds.length > 0) {
            markAllNotificationsRead(latestNoticeMs).catch(() => {})
          } else if (prefs?.outageAlerts !== false && notices.length > 0) {
            markAnnouncementsSeen(latestNoticeMs)
          }
        }
      })
      .catch(() => {
        if (active) setLoadError('We could not load your notifications. Check your connection and try again.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  const latestNoticeTimestamp = useMemo(
    () =>
      announcements.reduce((max, row) => {
        const ts = new Date(row.publishedAt).getTime()
        return Number.isFinite(ts) ? Math.max(max, ts) : max
      }, 0),
    [announcements],
  )

  const items = useMemo(() => {
    const queuedItems = (offlineQueue.items ?? [])
      .filter((item) => item.kind === 'resident_report')
      .map((item) => ({
        id: `offline-${item.id}`,
        kind: 'offline',
        icon: CloudOff,
        title:
          item.status === 'failed'
            ? t('Offline report needs attention')
            : t('Report pending synchronization'),
        body:
          item.status === 'failed'
            ? t(item.lastError || 'This offline update could not be synced.')
            : `${item.offlineReference || ''} · ${item.payload?.barangay ? t('Brgy. {barangay}', { barangay: item.payload.barangay }) : ''} — ${t('Will sync to the Admin Portal when connected.')}`,
        when: item.payload?.submittedAt || item.createdAt,
        read: false,
        href: '/community/reports',
      }))

    const list = [
      ...queuedItems,
      ...stored.map((row) => {
        const isUnreadOnArrival = arrivalUnreadIds ? arrivalUnreadIds.has(row.id) : !row.readAt
        return {
          id: row.id,
          kind: 'stored',
          icon: ClipboardList,
          title: row.title,
          body: row.body,
          when: row.createdAt,
          read: !isUnreadOnArrival,
          href: row.reportReference ? '/community/reports/' + row.reportReference
            : row.type === 'schedule' ? '/community/schedule'
              : row.type === 'announcement' ? '/community/announcements' : null,
        }
      }),
    ]

    const fourteenDaysAgo = mountTime - 14 * 24 * 60 * 60 * 1000

    if (preferences?.outageAlerts !== false) {
      announcements.forEach((row) => {
        if (stored.some(entry => entry.type === 'announcement' && entry.title.endsWith(row.title))) return
        const isRead =
          arrivalLastSeen > 0
            ? new Date(row.publishedAt).getTime() <= arrivalLastSeen
            : new Date(row.publishedAt).getTime() <= fourteenDaysAgo
        list.push({
          id: `announcement-${row.id}`,
          kind: 'announcement',
          icon: Megaphone,
          title: row.title,
          body: `${t(row.category === 'restoration' ? 'Restoration update' : 'Advisory')}${row.barangay ? ` · ${t('Brgy. {barangay}', { barangay: row.barangay })}` : ''}`,
          when: row.publishedAt,
          read: isRead,
          href: '/community/announcements',
        })
      })
    }

    if (preferences?.scheduledReminders) {
      schedules.forEach((row) => {
        if (stored.some(entry => entry.type === 'schedule' && entry.title === row.title && entry.body.includes(row.date))) return
        list.push({
          id: `schedule-${row.id}`,
          kind: 'schedule',
          icon: Bell,
          title: row.title || t('Scheduled outage'),
          body: `${row.barangay ? `${t('Brgy. {barangay}', { barangay: row.barangay })} · ` : ''}${row.dateLabel} · ${row.timeLabel}`,
          when: row.date,
          read: arrivalLastSeen > 0,
          href: '/community/schedule',
        })
      })
    }

    return list
  }, [offlineQueue.items, stored, announcements, schedules, preferences, mountTime, arrivalLastSeen, arrivalUnreadIds, t])

  const handleMarkAllRead = async () => {
    if (isMarking) return
    setIsMarking(true)
    try {
      await markAllNotificationsRead(latestNoticeTimestamp)
      setArrivalUnreadIds(new Set())
      setArrivalLastSeen(Math.max(Date.now(), latestNoticeTimestamp))
      reload()
    } catch {
      setLoadError('We could not mark notifications as read. Try again.')
    } finally {
      setIsMarking(false)
    }
  }

  const handleOpenItem = (item) => {
    if (item.kind === 'stored' && !item.read) {
      setArrivalUnreadIds((prev) => {
        if (!prev) return prev
        const next = new Set(prev)
        next.delete(item.id)
        return next
      })
      markNotificationRead(item.id).catch(() => {})
    } else if (item.kind === 'announcement' && !item.read) {
      markAnnouncementsSeen(latestNoticeTimestamp)
    }
  }

  return (
    <div className="min-h-screen bg-brand-paper text-brand-navy">
      <PortalHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl px-3 pb-32 pt-5 sm:px-5 sm:pt-8 md:pb-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="portal-title">{t('Notifications')}</h1>
            <p className="mt-1 text-[11px] leading-4 text-brand-muted sm:mt-2 sm:text-sm sm:leading-6">{t('Report updates, outage alerts and advisories.')}</p>
          </div>
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={isMarking || isLoading || !items.some((item) => !item.read)}
            className="pw-interactive inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-brand-line bg-white px-3 text-xs font-bold text-brand-blue hover:bg-brand-tint disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <Check className="size-3.5" />
            <span>{isMarking ? t('Marking…') : t('Mark all read')}</span>
          </button>
        </div>

        <div className="space-y-2.5 sm:space-y-3">
          {isLoading && (
            <div role="status" className="space-y-2.5 sm:space-y-3">
              <span className="sr-only">{t('Loading notifications…')}</span>
              {[0, 1, 2].map((index) => (
                <div key={index} className="flex items-start gap-3 rounded-2xl border border-brand-line bg-white p-3.5 shadow-[0_6px_18px_rgba(23,43,104,0.04)] sm:p-5">
                  <Skeleton className="size-10 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-3.5 w-full max-w-xs" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!isLoading && loadError && (
            <div className="pw-fade-up rounded-2xl border border-[#f3c7c3] bg-white px-5 py-10 text-center">
              <p className="text-sm font-bold text-[#b42318]">{t(loadError)}</p>
              <button type="button" onClick={reload} className="pw-interactive mt-2 text-xs font-bold text-brand-blue underline underline-offset-4 cursor-pointer">
                {t('Try again')}
              </button>
            </div>
          )}

          {!isLoading && !loadError && items.map((item, index) => {
            const Icon = item.icon
            const card = (
              <>
                <span className={`grid size-10 shrink-0 place-items-center rounded-xl transition-colors duration-200 ${item.read ? 'bg-[#e5e9f6] text-brand-muted' : 'bg-[#fff1a8] text-brand-warning'}`}>
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-extrabold text-brand-navy">{item.title}</span>
                  <span className="mt-0.5 block text-xs leading-5 text-brand-muted">{item.body}</span>
                  <span className="mt-1 block text-[10px] font-semibold text-brand-muted">{timeAgo(item.when, locale, t)}</span>
                </span>
                {!item.read && <span className="size-2 shrink-0 rounded-full bg-brand-blue" aria-label={t('Unread')} />}
              </>
            )
            const delayStyle = { animationDelay: `${Math.min(index, 5) * 45}ms` }
            const className = 'pw-fade-up flex items-start gap-3 rounded-2xl border border-brand-line bg-white p-3.5 shadow-[0_6px_18px_rgba(23,43,104,0.04)] sm:p-5'
            return item.href
              ? <a key={item.id} href={item.href} style={delayStyle} onClick={() => handleOpenItem(item)} className={`${className} pw-card-interactive no-underline`}>{card}</a>
              : <article key={item.id} style={delayStyle} className={className}>{card}</article>
          })}

          {!isLoading && !loadError && items.length === 0 && (
            <div className="pw-fade-up rounded-2xl border border-dashed border-brand-line bg-white px-5 py-10 text-center">
              <Bell className="mx-auto size-8 text-brand-muted" aria-hidden="true" />
              <p className="mt-3 text-sm font-bold text-brand-muted">{t("You're all caught up.")}</p>
              <p className="mt-1 text-xs leading-5 text-brand-muted">{t('Report status changes and new advisories will appear here.')}</p>
            </div>
          )}
        </div>
      </main>

      <PortalMobileNav role="resident" />
    </div>
  )
}
