import {
  AlertTriangle,
  Bell,
  ChevronRight,
  ExternalLink,
  LogOut,
  Settings,
  UserRound,
} from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../ui/button'
import { SidebarTrigger } from '../ui/sidebar'
import { loadAdminNotifications } from '../../lib/notifications'
import { loadAllReports } from '../../lib/reports'
import { supabase } from '../../lib/supabase'

function formatShortTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function NavDropdown({ button, label, children, panelClassName = 'absolute right-0 top-full mt-2 w-56', buttonClassName = '' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const triggerRef = useRef(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return undefined

    const handleClickOutside = (event) => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false)
    }
    const handleEscape = (event) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }

    document.addEventListener('pointerdown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  return (
    <div
      ref={ref}
      className="relative"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={label}
        title={label}
        className={`size-11 shrink-0 transition-colors duration-150 hover:bg-brand-tint hover:text-brand-blue focus-visible:ring-2 focus-visible:ring-brand-blue active:bg-brand-tint active:text-brand-navy ${open ? 'bg-brand-tint text-brand-blue' : 'text-brand-muted'} ${buttonClassName}`}
      >
        {button}
      </Button>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label={label}
          className={`pw-toast z-50 rounded-2xl border border-brand-line bg-white p-2 shadow-xl ${panelClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  )
}

function MenuLink({ href, icon: Icon, children }) {
  return (
    <a
      href={href}
      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-paper hover:text-brand-blue"
    >
      <Icon className="size-4 text-brand-muted" />
      <span>{children}</span>
    </a>
  )
}

function AdminNavbar({ title = 'Dashboard', section = 'Overview' }) {
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    let active = true

    Promise.all([
      loadAdminNotifications(50).catch(() => []),
      loadAllReports().catch(() => []),
    ])
      .then(([notifRows, reportRows]) => {
        if (!active) return

        const reportNotifs = (reportRows || []).map((report) => ({
          id: `report-${report.id}`,
          type: 'new_report',
          title: `New Report: ${report.id}`,
          body: `${report.outageType} · Brgy. ${report.barangay}`,
          reportReference: report.id,
          readAt: report.status !== 'pending' ? report.updatedAt : null,
          createdAt: report.createdAt,
          priority: report.priority,
        }))

        const dbNotifs = (notifRows || []).filter((r) => r.type !== 'manual')

        const merged = [...reportNotifs, ...dbNotifs].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )

        setNotifications(merged)
        setUnreadCount(merged.filter((r) => !r.readAt).length)
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [])

  const handleSignOut = async () => {
    if (supabase) await supabase.auth.signOut()
    window.location.href = '/admin/login'
  }

  const recentNotifications = notifications.slice(0, 5)

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b border-brand-line/90 bg-white/92 px-4 backdrop-blur-md sm:px-6">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <div className="flex min-w-0 items-center gap-3">
        <SidebarTrigger aria-label="Toggle navigation" className="size-10 shrink-0 rounded-xl text-brand-muted hover:bg-brand-tint hover:text-brand-blue" />
        <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-[13px] text-brand-muted sm:flex">
          <span className="truncate font-medium">{title}</span>
          <ChevronRight className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <strong className="truncate rounded-md bg-brand-paper px-2 py-0.5 font-semibold text-brand-navy">{section}</strong>
        </nav>
        <span className="truncate text-sm font-semibold text-brand-ink sm:hidden">{section}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-3">
        <NavDropdown
          label="Notifications"
          panelClassName="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
          buttonClassName="border border-brand-line/80 rounded-xl bg-white hover:bg-brand-paper hover:border-brand-line"
          button={
            <span className="relative grid size-8 place-items-center">
              <Bell className="size-4 text-brand-ink" />
              {unreadCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 grid min-w-4.5 h-4.5 place-items-center rounded-full bg-brand-yellow px-1 text-[10px] font-black text-brand-navy shadow-xs ring-2 ring-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </span>
          }
        >
          <div className="flex items-center justify-between border-b border-brand-line px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-brand-navy">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                  {unreadCount} unread
                </span>
              )}
            </div>
            <a
              href="/admin/notifications"
              className="text-[11px] font-semibold text-brand-blue hover:underline"
            >
              View all
            </a>
          </div>

          <div className="max-h-[min(20rem,calc(100dvh-12rem))] divide-y divide-brand-line/60 overflow-y-auto">
            {recentNotifications.length === 0 ? (
              <div className="py-6 text-center text-xs text-brand-muted">
                No recent notifications
              </div>
            ) : (
              recentNotifications.map((n) => (
                <a
                  key={n.id}
                  href="/admin/notifications"
                  className={`block px-3.5 py-2.5 transition-colors hover:bg-brand-paper ${
                    !n.readAt ? 'bg-[#e5e9f6]/30' : ''
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {n.type === 'new_report' ? (
                      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
                        <AlertTriangle className="size-3.5" />
                      </span>
                    ) : (
                      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg bg-[#e5e9f6] text-brand-blue">
                        <Bell className="size-3.5" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p className="truncate text-xs font-bold text-brand-ink">{n.title}</p>
                        {!n.readAt && (
                          <span className="size-1.5 shrink-0 rounded-full bg-brand-blue" />
                        )}
                      </div>
                      <p className="line-clamp-1 text-[11px] text-brand-muted">{n.body}</p>
                      <p className="mt-1 text-[10px] tabular-nums text-brand-muted">
                        {formatShortTime(n.createdAt)}
                      </p>
                    </div>
                  </div>
                </a>
              ))
            )}
          </div>

          <div className="border-t border-brand-line p-1.5">
            <a
              href="/admin/notifications"
              className="flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-brand-blue transition-colors hover:bg-brand-paper hover:text-brand-navy"
            >
              <span>Go to notification center</span>
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        </NavDropdown>
        <NavDropdown
          label="Profile"
          button={
            <span className="grid size-8 place-items-center rounded-full bg-brand-blue text-white shadow-sm">
              <UserRound className="size-4 text-white" />
            </span>
          }
        >
          <MenuLink href="/admin/profile" icon={UserRound}>Profile</MenuLink>
          <MenuLink href="/admin/settings" icon={Settings}>Settings</MenuLink>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-red-700 transition-colors hover:bg-red-50"
          >
            <LogOut className="size-4" />
            <span>Sign out</span>
          </button>
        </NavDropdown>
      </div>
    </header>
  )
}

export default AdminNavbar
