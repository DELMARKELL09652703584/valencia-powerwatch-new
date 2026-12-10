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
  { label: 'Dashboard', icon: LayoutDashboard, href: '/admin' },
  { label: 'Outage reports', icon: FileText, href: '/admin/reports' },
  { label: 'Incident map', icon: Map, href: '/admin/map' },
  { label: 'Scheduled outages', icon: CalendarClock, href: '/admin/schedules' },
  { label: 'Barangays', icon: Building2, href: '/admin/barangay' },
  { label: 'Field teams', icon: HardHat, href: '/admin/teams' },
  { label: 'Announcements', icon: Megaphone, href: '/admin/announcements' },
  
]

const administrationItems = [
  { label: 'Analytics', icon: BarChart3, href: '/admin/analytics' },
  { label: 'Audit logs', icon: FileSearch, href: '/admin/audit-logs' },
  { label: 'Residents', icon: UsersRound, href: '/admin/residents' },
  { label: 'Users', icon: Users, href: '/admin/users' },
]

function AdminSidebar({ activePath = '/admin' }) {
  const renderItems = (items) => items.map(({ label, icon: Icon, href }) => (
    <SidebarMenuItem key={href}>
      <SidebarMenuButton
        isActive={activePath === href}
        tooltip={label}
        render={<a href={href} aria-current={activePath === href ? 'page' : undefined}><Icon aria-hidden="true" /><span>{label}</span></a>}
        className="h-10 rounded-xl px-3 text-[13px] font-medium text-brand-muted transition-all hover:bg-brand-tint/80 hover:text-brand-blue data-[active=true]:bg-brand-blue data-[active=true]:font-semibold data-[active=true]:text-white data-[active=true]:shadow-[0_4px_12px_-2px_rgba(36,68,154,0.35)]"
      >
      </SidebarMenuButton>
    </SidebarMenuItem>
  ))

  return (
    <Sidebar collapsible="icon" className="border-r border-brand-line/90 bg-white">
      <SidebarHeader className="border-b border-brand-line/80 px-4 py-4 group-data-[collapsible=icon]:px-2 [[data-mobile=true]_&]:pr-12">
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
