import { PortalMark } from './PortalMobileNav'
import { OfflineSyncBanner } from '../common/OfflineSyncBanner'
import { useLanguage } from '../../lib/i18n'

export function PortalHeader({ role = 'resident', children }) {
  const { t } = useLanguage()
  const isStaff = role === 'staff'

  return (
    <header className="sticky top-0 z-20 border-b border-brand-line/90 bg-white/92 px-4 py-2.5 backdrop-blur-lg sm:py-3">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-10 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        {t('Skip to content')}
      </a>
      <div className="mx-auto flex min-h-11 max-w-md items-center justify-between gap-3">
        <a href={isStaff ? '/staff' : '/community'} className="pw-interactive min-w-0 rounded-xl no-underline">
          <PortalMark role={role} />
        </a>
        {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
      </div>
      <OfflineSyncBanner compact className="mx-auto mt-2 max-w-md" />
    </header>
  )
}
