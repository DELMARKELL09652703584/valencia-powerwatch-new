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

export function PortalMobileNav({ role, onMap = false }) {
  const { t } = useLanguage()
  const items = navigation[role] ?? navigation.resident
  const currentPath = (window.location.pathname.replace(/\/+$/, '') || '/')
    .replace(/^\/resident(?=\/|$)/, '/community')

  return (
    <nav
      aria-label={t('Portal navigation')}
      className={`inset-x-0 bottom-0 border-t border-brand-line/90 bg-white/94 px-3 pb-[calc(0.55rem+env(safe-area-inset-bottom,0px))] pt-1.5 shadow-[0_-8px_28px_rgba(20,38,92,0.08)] backdrop-blur-lg md:mx-auto md:w-full md:max-w-md md:rounded-2xl md:border md:px-4 md:shadow-[0_10px_30px_rgba(20,38,92,0.1)] ${onMap ? 'absolute z-[800]' : 'fixed z-30 md:bottom-3 md:py-2'}`}
    >
      <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
        {items.map(({ label, path, icon: Icon }) => {
          const isActive = currentPath === path || (path === '/community/reports' && currentPath.startsWith(`${path}/`))
          return (
            <a
              key={path}
              href={path}
              aria-current={isActive ? 'page' : undefined}
              className={`group flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold tracking-[0.01em] transition-all duration-150 ease-out active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${isActive ? 'text-brand-blue' : 'text-brand-muted hover:bg-brand-paper hover:text-brand-blue'}`}
            >
              <span className={`grid h-7 w-11 place-items-center rounded-full transition-all duration-200 ease-out ${isActive ? 'scale-100 bg-brand-tint text-brand-blue shadow-2xs' : 'scale-95 bg-transparent group-hover:scale-100'}`}>
                <Icon className="size-[19px]" strokeWidth={isActive ? 2.35 : 1.9} aria-hidden="true" />
              </span>
              <span className={isActive ? 'font-bold' : ''}>{t(label)}</span>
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
      <img src={powerWatchLogo} alt="" className="size-9 shrink-0 rounded-xl shadow-xs ring-1 ring-black/5" aria-hidden="true" />
      <span>
        <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-brand-muted">{t(role === 'staff' ? 'STAFF PORTAL' : 'Community portal')}</span>
        <span className="block text-[15px] font-bold tracking-[-0.02em] text-brand-navy">PowerWatch</span>
      </span>
    </div>
  )
}
