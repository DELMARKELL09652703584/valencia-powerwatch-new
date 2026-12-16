import {
  AlertTriangle,
  Bell,
  Check,
  ExternalLink,
  Mail,
  MessageSquareText,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import AdminNavbar from '../../components/admin/navbar'
import AdminSidebar from '../../components/admin/sidebar'
import PageHeader from '../../components/common/pageHeader'
import Pagination from '../../components/common/pagination'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { SidebarInset, SidebarProvider } from '../../components/ui/sidebar'
import { Skeleton } from '../../components/ui/skeleton'
import {
  deleteAdminNotification,
  loadAdminNotifications,
  loadAlertDeliveries,
  loadExternalDeliveryStatus,
  markAdminNotificationRead,
} from '../../lib/notifications'
import { loadAllReports } from '../../lib/reports'

function formatDate(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

const typeFilterOptions = [
  { value: 'All', label: 'All notifications' },
  { value: 'new_report', label: 'New resident reports' },
  { value: 'report_status', label: 'Status updates' },
  { value: 'assignment', label: 'Staff dispatches' },
]

const channelBadgeMeta = {
  pwa_push: { label: 'PWA Push', icon: Smartphone, badge: 'bg-blue-100 text-blue-800' },
  sms: { label: 'SMS', icon: MessageSquareText, badge: 'bg-amber-100 text-amber-800' },
  email: { label: 'Email', icon: Mail, badge: 'bg-purple-100 text-purple-800' },
}

const deliveryStatusMeta = {
  sent: { label: 'Sent', badge: 'bg-emerald-100 text-emerald-800' },
  queued: { label: 'Queued', badge: 'bg-amber-100 text-amber-800' },
  skipped: { label: 'Skipped', badge: 'bg-slate-100 text-slate-700' },
  failed: { label: 'Failed', badge: 'bg-red-100 text-[#b42318]' },
}

export default function AdminNotifications() {
  const [activeTab, setActiveTab] = useState('inbox') // 'inbox' | 'deliveries'
  const [notifications, setNotifications] = useState([])
  const [deliveries, setDeliveries] = useState([])
  const [deliveryMigrationMissing, setDeliveryMigrationMissing] = useState(false)
  const [backendStatus, setBackendStatus] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('All')
  const [readFilter, setReadFilter] = useState('All')
  const [channelFilter, setChannelFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [toast, setToast] = useState('')

  const showToast = (message) => {
    setToast(message)
    setTimeout(() => setToast(''), 3500)
  }

  const reload = () => {
    setLoadError('')
    setIsLoading(true)
    setReloadKey((value) => value + 1)
  }

  useEffect(() => {
    let active = true

    Promise.all([
      loadAdminNotifications(200).catch(() => []),
      loadAllReports().catch(() => []),
      loadAlertDeliveries(200).catch(() => ({ rows: [], migrationMissing: false })),
      loadExternalDeliveryStatus().catch(() => null),
    ])
      .then(([notifRows, reportRows, deliveryResult, extStatus]) => {
        if (!active) return

        const reportNotifs = reportRows.map((report) => ({
          id: `report-${report.id}`,
          type: 'new_report',
          title: `New Outage Report: ${report.id}`,
          body: `${report.outageType} reported in Brgy. ${report.barangay} by ${report.residentName || 'Resident'} (${report.priority || 'medium'} priority).`,
          reportReference: report.id,
          recipientName: 'Administrator',
          recipientRole: 'admin',
          readAt: report.status !== 'pending' ? report.updatedAt : null,
          createdAt: report.createdAt,
          priority: report.priority,
          status: report.status,
          isSynthetic: true,
        }))

        const dbNotifs = notifRows
          .filter((row) => row.type !== 'manual')
          .map((row) => ({ ...row, isSynthetic: false }))

        const merged = [...reportNotifs, ...dbNotifs].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )

        setNotifications(merged)
        setDeliveries(deliveryResult?.rows ?? [])
        setDeliveryMigrationMissing(Boolean(deliveryResult?.migrationMissing))
        setBackendStatus(extStatus)
      })
      .catch(() => {
        if (active) {
          setNotifications([])
          setDeliveries([])
          setLoadError('We could not load notifications. Check your connection and try again.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  const visibleNotifications = useMemo(() => {
    return notifications.filter((row) => {
      const search = query.trim().toLowerCase()
      const matchesQuery =
        !search ||
        [row.title, row.body, row.reportReference, row.recipientName].some((value) =>
          String(value || '').toLowerCase().includes(search),
        )
      const matchesType = typeFilter === 'All' || row.type === typeFilter
      const matchesRead =
        readFilter === 'All' || (readFilter === 'Unread' ? !row.readAt : Boolean(row.readAt))
      return matchesQuery && matchesType && matchesRead
    })
  }, [notifications, query, typeFilter, readFilter])

  const visibleDeliveries = useMemo(() => {
    return deliveries.filter((row) => {
      const search = query.trim().toLowerCase()
      const matchesQuery =
        !search ||
        [row.title, row.body, row.reportReference, row.recipientLabel, row.recipientContact, row.barangay, row.providerMessage].some((value) =>
          String(value || '').toLowerCase().includes(search),
        )
      const matchesChannel = channelFilter === 'All' || row.channel === channelFilter
      const matchesStatus = statusFilter === 'All' || row.status === statusFilter
      return matchesQuery && matchesChannel && matchesStatus
    })
  }, [deliveries, query, channelFilter, statusFilter])

  const activeRows = activeTab === 'inbox' ? visibleNotifications : visibleDeliveries
  const totalPages = Math.max(1, Math.ceil(activeRows.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return activeRows.slice(start, start + pageSize)
  }, [activeRows, safePage, pageSize])

  const markRead = async (notification) => {
    if (notification.isSynthetic) {
      setNotifications((current) =>
        current.map((row) =>
          row.id === notification.id ? { ...row, readAt: new Date().toISOString() } : row,
        ),
      )
      showToast('Notification marked as read.')
      return
    }

    try {
      await markAdminNotificationRead(notification.id)
      setNotifications((current) =>
        current.map((row) =>
          row.id === notification.id ? { ...row, readAt: new Date().toISOString() } : row,
        ),
      )
      showToast('Notification marked as read.')
    } catch {
      showToast('Could not mark this notification as read.')
    }
  }

  const removeNotification = async (notification) => {
    if (notification.isSynthetic) {
      setNotifications((current) => current.filter((row) => row.id !== notification.id))
      showToast('Notification dismissed.')
      return
    }

    try {
      await deleteAdminNotification(notification.id)
      setNotifications((current) => current.filter((row) => row.id !== notification.id))
      showToast('Notification deleted.')
    } catch {
      showToast('Could not delete this notification.')
    }
  }

  return (
    <SidebarProvider>
      <AdminSidebar activePath="/admin/notifications" />
      <SidebarInset className="min-h-screen bg-brand-paper">
        <AdminNavbar title="Administration" section="Notifications" />

        {toast && (
          <div
            role="status"
            className="pw-toast fixed top-5 right-5 z-[100] flex items-center gap-2.5 rounded-2xl bg-brand-navy px-4 py-3 text-xs font-bold text-white shadow-xl"
          >
            <Check className="size-4 text-brand-yellow" aria-hidden="true" />
            <span>{toast}</span>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1400px] space-y-5">
            <PageHeader
              title="Notifications"
              description="Real-time notifications for incoming outage reports, dispatches, and external Push / SMS / Email delivery logs."
              actions={
                <Button
                  type="button"
                  variant="outline"
                  onClick={reload}
                  disabled={isLoading}
                  className="pw-interactive h-10 gap-2 rounded-lg border-brand-line bg-white px-3.5 text-xs font-semibold text-brand-navy hover:bg-brand-paper cursor-pointer"
                >
                  <RefreshCw className={`size-4 text-brand-muted ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </Button>
              }
            />

            {backendStatus && (
              <div className="pw-card pw-fade-up flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-brand-navy">External Delivery Gateway:</span>
                  {!backendStatus.configured ? (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-900">
                      Local PWA Only (set VITE_POWERWATCH_API_URL to connect Express API)
                    </span>
                  ) : !backendStatus.reachable ? (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 font-semibold text-[#b42318]">
                      API Unreachable (check Render Web Service)
                    </span>
                  ) : (
                    <>
                      <span className={`rounded-full px-2.5 py-0.5 font-semibold ${backendStatus.pushConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                        Push: {backendStatus.nativePushReady ? 'Native VAPID Ready' : backendStatus.pushConfigured ? 'Webhook Ready' : 'Local PWA'}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 font-semibold ${backendStatus.smsConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                        SMS: {backendStatus.smsConfigured ? 'Connected' : 'Webhook Needed'}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 font-semibold ${backendStatus.emailConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                        Email: {backendStatus.emailConfigured ? 'Connected' : 'Webhook Needed'}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 font-semibold ${backendStatus.aiProxyConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                        AI Proxy: {backendStatus.aiProxyConfigured ? 'Secured on Server' : 'Client Fallback'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            <section className="pw-card pw-fade-up pw-stagger-1 overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 border-b border-brand-line bg-brand-paper/50 px-4 pt-3">
                {[
                  { id: 'inbox', label: 'In-App Notifications', count: notifications.length, icon: Bell },
                  { id: 'deliveries', label: 'Push, SMS & Email Logs', count: deliveries.length, icon: Send },
                ].map((tab) => {
                  const TabIcon = tab.icon
                  const isCurrent = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.id)
                        setQuery('')
                        setPage(1)
                      }}
                      className={`pw-interactive inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-bold cursor-pointer ${
                        isCurrent
                          ? 'border-brand-blue bg-white text-brand-blue rounded-t-xl'
                          : 'border-transparent text-brand-muted hover:text-brand-navy'
                      }`}
                    >
                      <TabIcon className="size-3.5" aria-hidden="true" />
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                          isCurrent ? 'bg-[#e5e9f6] text-brand-blue' : 'bg-brand-line/60 text-brand-muted'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="border-b border-brand-line p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="relative min-w-0 flex-1 lg:max-w-md">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-brand-muted"
                      aria-hidden="true"
                    />
                    <Input
                      type="text"
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value)
                        setPage(1)
                      }}
                      placeholder={
                        activeTab === 'inbox'
                          ? 'Search notifications or report ID...'
                          : 'Search recipient, barangay, channel, or report ID...'
                      }
                      aria-label={activeTab === 'inbox' ? 'Search notifications' : 'Search alert deliveries'}
                      className="h-10 w-full rounded-xl border-brand-line bg-white pl-9 pr-9 text-xs font-medium text-brand-ink placeholder:text-brand-muted focus-visible:border-brand-line focus-visible:ring-0 sm:text-sm"
                    />
                    {query && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => {
                          setQuery('')
                          setPage(1)
                        }}
                        aria-label="Clear search query"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full text-brand-muted hover:bg-brand-line/50 hover:text-brand-ink cursor-pointer"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>

                  {activeTab === 'inbox' ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        value={typeFilter}
                        onChange={(event) => {
                          setTypeFilter(event.target.value)
                          setPage(1)
                        }}
                        aria-label="Filter by notification type"
                        className="h-10 rounded-xl border border-brand-line bg-white px-3 text-xs font-semibold text-brand-ink focus:border-brand-blue focus:outline-none cursor-pointer"
                      >
                        {typeFilterOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={readFilter}
                        onChange={(event) => {
                          setReadFilter(event.target.value)
                          setPage(1)
                        }}
                        aria-label="Filter by status"
                        className="h-10 rounded-xl border border-brand-line bg-white px-3 text-xs font-semibold text-brand-ink focus:border-brand-blue focus:outline-none cursor-pointer"
                      >
                        <option value="All">All statuses</option>
                        <option value="Unread">Unread</option>
                        <option value="Read">Read</option>
                      </select>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        value={channelFilter}
                        onChange={(event) => {
                          setChannelFilter(event.target.value)
                          setPage(1)
                        }}
                        aria-label="Filter by delivery channel"
                        className="h-10 rounded-xl border border-brand-line bg-white px-3 text-xs font-semibold text-brand-ink focus:border-brand-blue focus:outline-none cursor-pointer"
                      >
                        <option value="All">All channels</option>
                        <option value="pwa_push">PWA Push</option>
                        <option value="sms">SMS</option>
                        <option value="email">Email</option>
                      </select>

                      <select
                        value={statusFilter}
                        onChange={(event) => {
                          setStatusFilter(event.target.value)
                          setPage(1)
                        }}
                        aria-label="Filter by delivery status"
                        className="h-10 rounded-xl border border-brand-line bg-white px-3 text-xs font-semibold text-brand-ink focus:border-brand-blue focus:outline-none cursor-pointer"
                      >
                        <option value="All">All statuses</option>
                        <option value="sent">Sent</option>
                        <option value="queued">Queued</option>
                        <option value="skipped">Skipped</option>
                        <option value="failed">Failed</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {isLoading ? (
                <div role="status" className="space-y-3 p-5">
                  <span className="sr-only">Loading notifications…</span>
                  {[0, 1, 2, 3].map((index) => (
                    <div key={index} className="flex items-center justify-between gap-4 border-b border-brand-line/50 pb-3 last:border-b-0 last:pb-0">
                      <Skeleton className="h-4 w-56" />
                      <Skeleton className="h-5 w-20 rounded-full" />
                      <Skeleton className="hidden h-4 w-28 sm:block" />
                      <Skeleton className="h-8 w-20 rounded-lg" />
                    </div>
                  ))}
                </div>
              ) : loadError ? (
                <div className="p-12 text-center">
                  <p className="text-sm font-bold text-[#b42318]">{loadError}</p>
                  <button
                    type="button"
                    onClick={reload}
                    className="pw-interactive mt-2 text-xs font-bold text-brand-blue underline underline-offset-4 cursor-pointer"
                  >
                    Try again
                  </button>
                </div>
              ) : activeTab === 'deliveries' && deliveryMigrationMissing ? (
                <div className="p-10 text-center">
                  <Send className="mx-auto size-8 text-brand-blue" aria-hidden="true" />
                  <h2 className="mt-3 text-base font-bold text-brand-navy">Alert delivery logging needs SQL migration</h2>
                  <p className="mt-1 mx-auto max-w-md text-xs leading-5 text-brand-muted">
                    Run <code className="font-mono font-bold text-brand-navy">supabase/push_and_alert_triggers.sql</code> in the Supabase SQL Editor to enable the <code className="font-mono font-bold text-brand-navy">alert_deliveries</code> table and automated liaison triggers.
                  </p>
                </div>
              ) : activeRows.length === 0 ? (
                <div className="flex min-h-[300px] flex-col items-center justify-center p-8 text-center">
                  <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-[#e5e9f6] text-brand-blue">
                    {activeTab === 'inbox' ? <Bell className="size-7" /> : <Send className="size-7" />}
                  </div>
                  <h2 className="text-base font-bold text-brand-navy">
                    {activeTab === 'inbox' ? 'No notifications' : 'No alert deliveries logged yet'}
                  </h2>
                  <p className="mt-1 max-w-sm text-xs leading-5 text-brand-muted">
                    {activeTab === 'inbox'
                      ? 'New resident outage reports and dispatch activity will appear here in real time.'
                      : 'PWA Push, SMS, and Email dispatch deliveries are logged here whenever crews are dispatched or advisories are sent.'}
                  </p>
                </div>
              ) : activeTab === 'inbox' ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-brand-line bg-brand-paper/80 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                        <th className="h-11 px-5">Event</th>
                        <th className="h-11 px-5">Type</th>
                        <th className="h-11 px-5">Status</th>
                        <th className="h-11 px-5">Time</th>
                        <th className="h-11 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-line">
                      {paginatedRows.map((row) => (
                        <tr key={row.id} className="transition-colors hover:bg-brand-paper/70">
                          <td className="max-w-[460px] px-5 py-3.5">
                            <div className="flex items-start gap-2.5">
                              {row.type === 'new_report' ? (
                                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
                                  <AlertTriangle className="size-3.5" />
                                </span>
                              ) : (
                                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg bg-[#e5e9f6] text-brand-blue">
                                  <Bell className="size-3.5" />
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="truncate font-bold text-brand-ink">{row.title}</p>
                                  {row.reportReference && (
                                    <a
                                      href="/admin/reports"
                                      className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-brand-blue hover:underline"
                                      title="Open in reports review"
                                    >
                                      <span>{row.reportReference}</span>
                                      <ExternalLink className="size-3" />
                                    </a>
                                  )}
                                </div>
                                <p className="mt-0.5 text-xs text-brand-muted line-clamp-2">
                                  {row.body}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-5 py-4">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                row.type === 'new_report'
                                  ? 'bg-amber-100 text-amber-800'
                                  : row.type === 'assignment'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-[#e5e9f6] text-brand-blue'
                              }`}
                            >
                              {row.type === 'new_report'
                                ? 'New Report'
                                : row.type === 'assignment'
                                  ? 'Dispatch'
                                  : 'Status Update'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-5 py-4">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                row.readAt ? 'text-brand-muted' : 'text-emerald-700'
                              }`}
                            >
                              {!row.readAt && <span className="size-1.5 rounded-full bg-emerald-600" />}
                              {row.readAt ? 'Reviewed' : 'Unread'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 text-xs tabular-nums text-brand-muted">
                            {formatDate(row.createdAt)}
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {!row.readAt && (
                                <button
                                  type="button"
                                  onClick={() => markRead(row)}
                                  title="Mark as reviewed"
                                  aria-label="Mark as reviewed"
                                  className="pw-interactive grid size-9 place-items-center rounded-lg border border-brand-line bg-white text-brand-muted hover:bg-brand-paper hover:text-brand-navy cursor-pointer"
                                >
                                  <Check className="size-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeNotification(row)}
                                title="Dismiss notification"
                                aria-label="Dismiss notification"
                                className="pw-interactive grid size-9 place-items-center rounded-lg border border-[#f3c7c3] bg-white text-[#b42318] hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="size-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-brand-line bg-brand-paper/80 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                        <th className="h-11 px-5">Alert &amp; Recipient</th>
                        <th className="h-11 px-5">Channel</th>
                        <th className="h-11 px-5">Status</th>
                        <th className="h-11 px-5">Gateway Response</th>
                        <th className="h-11 px-5">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-line">
                      {paginatedRows.map((row) => {
                        const channelMeta = channelBadgeMeta[row.channel] ?? channelBadgeMeta.pwa_push
                        const ChannelIcon = channelMeta.icon
                        const statusMeta = deliveryStatusMeta[row.status] ?? deliveryStatusMeta.queued
                        return (
                          <tr key={row.id} className="transition-colors hover:bg-brand-paper/70">
                            <td className="max-w-[380px] px-5 py-3.5">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="truncate font-bold text-brand-ink">{row.title}</p>
                                  {row.reportReference && (
                                    <a
                                      href="/admin/reports"
                                      className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-brand-blue hover:underline"
                                    >
                                      <span>{row.reportReference}</span>
                                      <ExternalLink className="size-3" />
                                    </a>
                                  )}
                                </div>
                                <p className="mt-0.5 text-xs text-brand-muted truncate">
                                  {row.recipientLabel}
                                  {row.recipientContact ? ` · ${row.recipientContact}` : ''}
                                  {row.barangay ? ` · Brgy. ${row.barangay}` : ''}
                                </p>
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4">
                              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${channelMeta.badge}`}>
                                <ChannelIcon className="size-3" aria-hidden="true" />
                                {channelMeta.label}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4">
                              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.badge}`}>
                                {statusMeta.label}
                              </span>
                            </td>
                            <td className="max-w-[240px] px-5 py-4 text-xs text-brand-muted">
                              <span className="line-clamp-2">{row.providerMessage || 'Queued for relay'}</span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 text-xs tabular-nums text-brand-muted">
                              {formatDate(row.createdAt)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {!isLoading && !loadError && activeRows.length > 0 && (
                <Pagination
                  page={safePage}
                  pageSize={pageSize}
                  total={activeRows.length}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size)
                    setPage(1)
                  }}
                />
              )}
            </section>
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
