import { useState } from 'react'
import {
  BarChart3,
  Building2,
  CalendarClock,
  FileText,
  FileSearch,
  HardHat,
  LayoutDashboard,
  Map,
  Megaphone,
  Users,
  UsersRound,
} from 'lucide-react'
import powerWatchLogo from '../../assets/logo.svg'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '../ui/sidebar'

const primaryItems = [
  // Sign-out is handled from the admin navbar profile dropdown.
  { label: 'Dashboard', icon: LayoutDashboard, href: '/admin', chip: 'bg-blue-50 text-brand-blue ring-1 ring-blue-100/80' },
  { label: 'Outage reports', icon: FileText, href: '/admin/reports', chip: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/70' },
  { label: 'Incident map', icon: Map, href: '/admin/map', chip: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70' },
  { label: 'Scheduled outages', icon: CalendarClock, href: '/admin/schedules', chip: 'bg-sky-50 text-sky-600 ring-1 ring-sky-200/70' },
  { label: 'Barangays', icon: Building2, href: '/admin/barangay', chip: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70' },
  { label: 'Field teams', icon: HardHat, href: '/admin/teams', chip: 'bg-yellow-50 text-amber-700 ring-1 ring-yellow-200/80' },
  { label: 'Announcements', icon: Megaphone, href: '/admin/announcements', chip: 'bg-violet-50 text-violet-600 ring-1 ring-violet-200/70' },
]

const administrationItems = [
  { label: 'Analytics', icon: BarChart3, href: '/admin/analytics', chip: 'bg-teal-50 text-teal-600 ring-1 ring-teal-200/70' },
  { label: 'Audit logs', icon: FileSearch, href: '/admin/audit-logs', chip: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200/80' },
  { label: 'Residents', icon: UsersRound, href: '/admin/residents', chip: 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200/70' },
  { label: 'Users', icon: Users, href: '/admin/users', chip: 'bg-purple-50 text-purple-600 ring-1 ring-purple-200/70' },
]

function normalizePath(path) {
  return String(path || '/admin').replace(/\/+$/, '') || '/admin'
}

function AdminSidebar({ activePath = '/admin' }) {
  const [pendingHref, setPendingHref] = useState(null)
  const selectedHref = pendingHref || normalizePath(activePath)

  const renderItems = (items) => items.map(({ label, icon: Icon, href, chip }) => {
    const active = selectedHref === href
    return (
      <SidebarMenuItem key={href}>
        <SidebarMenuButton
          isActive={active}
          tooltip={label}
          render={
            <a
              href={href}
              aria-current={active ? 'page' : undefined}
              onClick={() => setPendingHref(href)}
            >
              <span
                className={`grid size-7 shrink-0 place-items-center rounded-lg transition-transform duration-150 group-hover/menu-button:scale-105 group-data-[collapsible=icon]:size-auto group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:ring-0 ${
                  active
                    ? 'bg-white/15 text-brand-yellow ring-1 ring-white/20 group-data-[collapsible=icon]:text-brand-yellow'
                    : chip
                }`}
              >
                <Icon className="size-3.5 group-data-[collapsible=icon]:size-4" aria-hidden="true" />
              </span>
              <span>{label}</span>
            </a>
          }
          className={
            active
              ? 'h-10.5 cursor-pointer gap-2.5 rounded-xl bg-gradient-to-r from-brand-navy via-[#1d3984] to-brand-blue px-2.5 text-[13px] font-semibold text-white shadow-[0_6px_16px_-4px_rgba(20,38,92,0.42)] transition-all hover:from-brand-navy hover:to-brand-navy hover:text-white active:scale-[0.985] active:bg-brand-navy active:text-white data-active:bg-brand-blue data-active:font-semibold data-active:text-white data-active:hover:bg-brand-navy data-active:hover:text-white after:ml-auto after:size-1.5 after:shrink-0 after:rounded-full after:bg-brand-yellow after:shadow-[0_0_8px_rgba(255,213,0,0.85)] group-data-[collapsible=icon]:after:hidden'
              : 'h-10.5 cursor-pointer gap-2.5 rounded-xl px-2.5 text-[13px] font-medium text-brand-muted transition-all hover:bg-brand-tint/75 hover:text-brand-navy active:scale-[0.985] active:bg-gradient-to-r active:from-brand-navy active:to-brand-blue active:text-white'
          }
        />
      </SidebarMenuItem>
    )
  })

  return (
    <Sidebar collapsible="icon" className="border-r border-brand-line/90 bg-gradient-to-b from-white via-white to-[#f6f8fd]">
      <SidebarHeader className="border-b border-brand-line/80 bg-white/90 px-4 py-4 group-data-[collapsible=icon]:px-2 [[data-mobile=true]_&]:pr-12">
        <a href="/admin" className="flex items-center gap-3 overflow-hidden">
          <img className="size-9 shrink-0 rounded-xl object-contain shadow-xs" src={powerWatchLogo} alt="Valencia PowerWatch" />
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-sm font-bold tracking-tight text-brand-navy">Valencia PowerWatch</span>
            <span className="block truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-muted">Operations Console</span>
          </div>
        </a>
      </SidebarHeader>
      <SidebarContent className="px-2.5 py-4">
        <SidebarGroup className="p-0">
          <SidebarGroupLabel className="px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">{renderItems(primaryItems)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup className="mt-5 p-0">
          <SidebarGroupLabel className="px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Administration</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">{renderItems(administrationItems)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  )
}

export default AdminSidebar
