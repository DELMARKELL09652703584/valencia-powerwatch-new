import { ClipboardList, House, Map, UserRound } from 'lucide-react'
import powerWatchLogo from '../../assets/logo.svg'
import { useLanguage } from '../../lib/i18n'

const navigation = {
  resident: [
    { label: 'Home', path: '/community', icon: House },
    { label: 'Reports', path: '/community/reports', icon: ClipboardList },
    { label: 'Map', path: '/community/map', icon: Map },
    { label: 'Profile', path: '/community/profile', icon: UserRound },
  ],
  staff: [
    { label: 'Home', path: '/staff', icon: House },
    { label: 'Jobs', path: '/staff/jobs', icon: ClipboardList },
    { label: 'Map', path: '/staff/map', icon: Map },
    { label: 'Profile', path: '/staff/profile', icon: UserRound },
  ],
}

export function PortalMobileNav({ role, onMap = false, desktopDock = false }) {
  const { t } = useLanguage()
  const items = navigation[role] ?? navigation.resident
  const currentPath = (window.location.pathname.replace(/\/+$/, '') || '/')
    .replace(/^\/resident(?=\/|$)/, '/community')

  return (
    <nav
      aria-label={t('Portal navigation')}
      className={`inset-x-0 bottom-0 border-t border-brand-line bg-white/95 px-3 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] pt-2 shadow-[0_-8px_24px_rgba(27,48,80,0.08)] backdrop-blur-md md:mx-auto md:w-full md:rounded-2xl md:border md:px-4 md:shadow-[0_8px_26px_rgba(27,48,80,0.08)] ${role === 'staff' ? 'md:max-w-xl lg:max-w-4xl' : 'md:max-w-3xl lg:max-w-4xl'} ${onMap ? 'absolute z-[800]' : desktopDock ? 'fixed z-30 md:py-2 portal-desktop-dock' : 'fixed z-30 md:static md:mb-4 md:py-2'}`}
    >
      <div className="mx-auto grid max-w-md grid-cols-4 gap-1 lg:max-w-3xl">
        {items.map(({ label, path, icon: Icon }) => {
          const isActive = currentPath === path || (path === '/community/reports' && currentPath.startsWith(`${path}/`))
          return (
            <a
              key={path}
              href={path}
              aria-current={isActive ? 'page' : undefined}
              className={`group flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-xs font-semibold tracking-[.01em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${isActive ? 'text-brand-blue' : 'text-brand-muted hover:bg-brand-paper hover:text-brand-blue'}`}
            >
              <span className={`grid size-8 place-items-center rounded-full transition-colors ${isActive ? 'bg-brand-tint' : 'bg-transparent'}`}>
                <Icon className="size-[21px]" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
              </span>
              <span>{t(label)}</span>
            </a>
          )
        })}
      </div>
    </nav>
  )
}

export function PortalMark({ role }) {
  const { t } = useLanguage()
  return (
    <div className="flex items-center gap-2.5">
      <img src={powerWatchLogo} alt="" className="size-9 shrink-0 rounded-xl shadow-xs" aria-hidden="true" />
      <span>
        <span className="block text-[10px] font-bold uppercase tracking-[.14em] text-brand-muted">{t(role === 'staff' ? 'STAFF PORTAL' : 'Community portal')}</span>
        <span className="block text-base font-extrabold tracking-[-.03em] text-brand-navy">PowerWatch</span>
      </span>
    </div>
  )
}
