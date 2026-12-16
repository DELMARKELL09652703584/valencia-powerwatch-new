import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  countUnreadNotifications,
  getLastSeenAnnouncements,
  LAST_SEEN_KEY,
  loadNotifications,
  NOTIFICATIONS_UPDATED_EVENT,
} from '../../lib/notifications'
import { loadAnnouncements } from '../../lib/announcements'
import { loadAssignedReports } from '../../lib/reports'
import { loadStaffAlertSettings } from '../../lib/staffPreferences'
import { useLanguage } from '../../lib/i18n'

export function StaffNotificationsButton({ assignedReports }) {
  const { t } = useLanguage()
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    let active = true

    async function computeUnread() {
      try {
        const [notifRows, advRows, reports, settings] = await Promise.all([
          loadNotifications(50),
          loadAnnouncements(15).catch(() => []),
          Array.isArray(assignedReports) && assignedReports.length > 0
            ? Promise.resolve(assignedReports)
            : loadAssignedReports().catch(() => []),
          loadStaffAlertSettings(),
        ])

        if (!active) return

        const existingRefs = new Set((notifRows || []).map((n) => n.reportReference).filter(Boolean))

        // Synthesize pending assignments not already in DB notifications
        const pendingSynthesized = (reports || []).filter(
          (r) => !existingRefs.has(r.id) && r.tone === 'pending' &&
            new Date(r.updatedAt || r.createdAt).getTime() > settings.seenAssignmentsAt,
        )

        const lastSeen = getLastSeenAnnouncements()
        const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000
        const unreadAdvisories = (advRows || []).filter((adv) =>
          lastSeen > 0
            ? new Date(adv.publishedAt).getTime() > lastSeen
            : new Date(adv.publishedAt).getTime() > fourteenDaysAgo,
        )

        const { newAssignments, dispatchUpdates } = settings.preferences
        const unreadDb = notifRows.filter((n) => !n.readAt && (n.type === 'assignment' ? newAssignments : dispatchUpdates))

        const total = unreadDb.length + (newAssignments ? pendingSynthesized.length : 0) +
          (dispatchUpdates ? unreadAdvisories.length : 0)
        setUnreadCount(total)
      } catch {
        // Fallback to simple unread count
        countUnreadNotifications()
          .then((c) => {
            if (active) setUnreadCount(c)
          })
          .catch(() => {})
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') computeUnread()
    }
    const handleStorage = (event) => {
      if (event.key === LAST_SEEN_KEY) computeUnread()
    }

    computeUnread()
    window.addEventListener('pageshow', computeUnread)
    window.addEventListener('focus', computeUnread)
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, computeUnread)
    window.addEventListener('storage', handleStorage)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      active = false
      window.removeEventListener('pageshow', computeUnread)
      window.removeEventListener('focus', computeUnread)
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, computeUnread)
      window.removeEventListener('storage', handleStorage)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [assignedReports])

  return (
    <a
      href="/staff/notifications"
      className="pw-interactive relative grid size-9 place-items-center rounded-xl border border-brand-line bg-white text-brand-navy shadow-xs hover:bg-brand-paper sm:size-10 no-underline"
      aria-label={unreadCount > 0 ? t('Notifications ({count} unread)', { count: unreadCount }) : t('Notifications')}
    >
      <Bell className="size-4.5 text-brand-navy" aria-hidden="true" />
      {unreadCount > 0 && (
        <span className="pw-pop-in absolute -right-1.5 -top-1.5 grid min-w-4.5 h-4.5 place-items-center rounded-full bg-brand-yellow px-1 text-[10px] font-black text-brand-navy shadow-xs ring-2 ring-white">
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </a>
  )
}

export default StaffNotificationsButton
