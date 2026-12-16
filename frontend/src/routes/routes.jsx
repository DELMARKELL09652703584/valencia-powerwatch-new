import { lazy } from 'react'
import Redirect from './Redirect'

// Load a screen only when its route is opened. This keeps maps, charts, and
// portal-specific code out of the initial download for other portals.
const LandingPage = lazy(() => import('../pages/landingPage'))
const AdminLogin = lazy(() => import('../pages/auth/admin/login'))
const AdminForgotPassword = lazy(() => import('../pages/auth/admin/forgotPassword'))
const AdminResetPassword = lazy(() => import('../pages/auth/admin/resetPassword'))
const AdminDashboard = lazy(() => import('../pages/admin/dashboard'))
const AdminProfile = lazy(() => import('../pages/admin/profile'))
const AdminAnalytics = lazy(() => import('../pages/admin/analytics'))
const AdminAuditLogs = lazy(() => import('../pages/admin/auditLogs'))
const AdminNotifications = lazy(() => import('../pages/admin/notifications'))
const AdminSettings = lazy(() => import('../pages/admin/settings'))
const AdminUsers = lazy(() => import('../pages/admin/users'))
const AdminResidents = lazy(() => import('../pages/admin/residents'))
const AdminSchedules = lazy(() => import('../pages/admin/schedules'))
const AdminAnnouncements = lazy(() => import('../pages/admin/announcements'))
const AdminBarangay = lazy(() => import('../pages/admin/barangay'))
const AdminTeams = lazy(() => import('../pages/admin/teams'))
const AdminMap = lazy(() => import('../pages/admin/map'))
const AdminReports = lazy(() => import('../pages/admin/reports'))
const PortalLogin = lazy(() => import('../pages/auth/resident-staff/login'))
const PortalForgotPassword = lazy(() => import('../pages/auth/resident-staff/forgotPassword'))
const ResidentResetPassword = lazy(() =>
  import('../pages/auth/resident-staff/resetPassword').then((module) => ({ default: module.ResidentResetPassword })),
)
const StaffResetPassword = lazy(() =>
  import('../pages/auth/resident-staff/resetPassword').then((module) => ({ default: module.StaffResetPassword })),
)
const ResidentRegister = lazy(() => import('../pages/auth/resident-staff/register'))
const ResidentHome = lazy(() => import('../pages/resident/home'))
const ResidentAnnouncements = lazy(() => import('../pages/resident/announcements'))
const ResidentNotifications = lazy(() => import('../pages/resident/notifications'))
const ResidentFeedback = lazy(() => import('../pages/resident/feedback'))
const ResidentSchedules = lazy(() => import('../pages/resident/schedule'))
const ResidentReports = lazy(() => import('../pages/resident/reports'))
const ResidentReportDetail = lazy(() => import('../pages/resident/reportDetail'))
const ResidentProfile = lazy(() => import('../pages/resident/profile'))
const ResidentMap = lazy(() => import('../pages/resident/map'))
const SubmitReport = lazy(() => import('../pages/resident/submitReport'))
const StaffHome = lazy(() => import('../pages/staff/home'))
const StaffJobs = lazy(() => import('../pages/staff/jobs'))
const StaffMap = lazy(() => import('../pages/staff/map'))
const StaffNotifications = lazy(() => import('../pages/staff/notifications'))
const StaffProfile = lazy(() => import('../pages/staff/profile'))

/* -------------------------------------------------------------------------- */
/*  Route configuration                                                       */
/* -------------------------------------------------------------------------- */

// Routes that only signed-in users may enter.
export const privateRoutes = ['/admin', '/staff', '/community', '/resident']

// Routes owned by the auth flow (login, register, forgot/reset password).
export const authRoutes = [
  '/admin/login',
  '/community/login',
  '/staff/login',
  '/login',
  '/community/register',
  '/forgot-password',
  '/community/forgot-password',
  '/staff/forgot-password',
  '/admin/forgot-password',
  '/reset-password',
  '/admin/reset-password',
  '/community/reset-password',
  '/staff/reset-password',
]

// Users arriving from a password-recovery email hold a temporary session.
// They must be allowed to stay on these pages to set a new password.
export const resetRoutes = [
  '/reset-password',
  '/admin/reset-password',
  '/community/reset-password',
  '/staff/reset-password',
]

// Where each section sends signed-out users. Residents and staff share one
// login; the admin console keeps its own.
export const sectionLogin = {
  admin: '/admin/login',
  staff: '/login',
  community: '/login',
}

// PWA manifest per section. `null` means no manifest (admin is not installable).
// Resident and staff portals share one manifest; the public landing page uses it
// too.
export const sectionManifest = {
  admin: null,
  staff: '/community-manifest.webmanifest',
  community: '/community-manifest.webmanifest',
}
export const defaultManifest = '/community-manifest.webmanifest'

/* -------------------------------------------------------------------------- */
/*  Path helpers                                                              */
/* -------------------------------------------------------------------------- */

// Strip trailing slashes so "/admin/login/" behaves like "/admin/login".
export const normalizePath = (path) => (path.length > 1 ? path.replace(/\/+$/, '') : path)

// Exact match or a true sub-path ("/admin" matches "/admin/users", not "/administrator").
export const matches = (path, route) => path === route || path.startsWith(`${route}/`)
export const matchesAny = (path, routes) => routes.some((route) => matches(path, route))

// Build the current section (portal area) from the path.
export const getSection = (path) => {
  if (matches(path, '/admin')) return 'admin'
  if (matches(path, '/staff')) return 'staff'
  if (matches(path, '/community') || matches(path, '/resident')) return 'community'
  return null
}

export const portalForRole = (role) => {
  if (role === 'admin') return '/admin'
  if (role === 'staff') return '/staff'
  return '/community'
}

export const isAllowedSection = (section, role) => {
  if (section === 'admin') return role === 'admin'
  if (section === 'staff') return role === 'staff'
  if (section === 'community') return role === 'resident'
  return true
}

/* -------------------------------------------------------------------------- */
/*  Page tables                                                               */
/* -------------------------------------------------------------------------- */

// Legacy per-portal login URLs (old links, bookmarks) live on as redirects to
// the one shared login.
// Exact-match pages. Built once so lookups are a simple Map.get().
const pageRoutes = new Map([
  // Auth
  ['/admin/login', <AdminLogin />],
  ['/login', <PortalLogin />],
  ['/community/login', <Redirect to="/login" />],
  ['/staff/login', <Redirect to="/login" />],
  ['/community/register', <ResidentRegister />],
  ['/forgot-password', <PortalForgotPassword role="resident" />],
  ['/community/forgot-password', <PortalForgotPassword role="resident" />],
  ['/staff/forgot-password', <PortalForgotPassword role="staff" />],
  ['/admin/forgot-password', <AdminForgotPassword />],
  ['/reset-password', <ResidentResetPassword />],
  ['/community/reset-password', <ResidentResetPassword />],
  ['/staff/reset-password', <StaffResetPassword />],
  ['/admin/reset-password', <AdminResetPassword />],

  // Resident
  ['/community/profile', <ResidentProfile />],
  ['/resident/profile', <ResidentProfile />],
  ['/community/map', <ResidentMap />],
  ['/resident/map', <ResidentMap />],
  ['/community/reports/new', <SubmitReport />],
  ['/resident/reports/new', <SubmitReport />],
  ['/community/submit-report', <SubmitReport />],
  ['/community/reports', <ResidentReports />],
  ['/resident/reports', <ResidentReports />],
  ['/community/schedule', <ResidentSchedules />],
  ['/resident/schedule', <ResidentSchedules />],
  ['/community/announcements', <ResidentAnnouncements />],
  ['/resident/announcements', <ResidentAnnouncements />],
  ['/community/notifications', <ResidentNotifications />],
  ['/resident/notifications', <ResidentNotifications />],
  ['/community/feedback', <ResidentFeedback />],
  ['/resident/feedback', <ResidentFeedback />],

  // Staff
  ['/staff/jobs', <StaffJobs />],
  ['/staff/map', <StaffMap />],
  ['/staff/notifications', <StaffNotifications />],
  ['/staff/profile', <StaffProfile />],

  // Admin
  ['/admin/profile', <AdminProfile />],
  ['/admin/analytics', <AdminAnalytics />],
  ['/admin/audit-logs', <AdminAuditLogs />],
  ['/admin/notifications', <AdminNotifications />],
  ['/admin/settings', <AdminSettings />],
  ['/admin/users', <AdminUsers />],
  ['/admin/residents', <AdminResidents />],
  ['/admin/schedules', <AdminSchedules />],
  ['/admin/announcements', <AdminAnnouncements />],
  ['/admin/barangay', <AdminBarangay />],
  ['/admin/barangays', <AdminBarangay />],
  ['/admin/teams', <AdminTeams />],
  ['/admin/map', <AdminMap />],
  ['/admin/reports', <AdminReports />],
])

// What each section renders when no exact page matches (portal home).
const sectionHome = {
  community: <ResidentHome />,
  staff: <StaffHome />,
  admin: <AdminDashboard />,
}

// Resident report detail pages (one reference per path segment).
const reportDetailPattern = /^\/(?:community|resident)\/reports\/([^/]+)$/

// Pick the page element for a path: exact match, report detail, portal home,
// or the public landing page.
export const resolvePage = (pathname, section) => {
  const page = pageRoutes.get(pathname)
  if (page) return page

  const reportDetailMatch = pathname.match(reportDetailPattern)
  if (reportDetailMatch) {
    return <ResidentReportDetail reportId={decodeURIComponent(reportDetailMatch[1])} />
  }

  return sectionHome[section] ?? <LandingPage />
}
