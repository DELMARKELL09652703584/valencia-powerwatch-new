import { Bell, CheckCircle2, ChevronRight, CloudSun, FilePlus2, MapPinned, ShieldCheck } from 'lucide-react'
import { PortalMobileNav, PortalMark } from './PortalMobileNav'

export function PortalHome({ role }) {
  const isStaff = role === 'staff'
  const copy = isStaff
    ? {
        title: 'Today’s response desk',
        place: 'Valencia City operations',
        statusTitle: 'All assigned work is on track',
        statusText: 'You have 3 scheduled tasks today. Review the queue before heading out.',
        primaryLabel: 'Open response queue',
        primaryPath: '/staff/jobs',
        secondaryLabel: 'Open field map',
        secondaryPath: '/staff/map',
      }
    : {
        title: 'Your area',
        place: 'Brgy. Guinyoran',
        statusTitle: 'No active outage incidents recorded',
        statusText: 'Walay active outage incident nga naa sa system para sa imong barangay karon.',
        primaryLabel: 'Report an outage',
        primaryPath: '/community/reports/new',
        secondaryLabel: 'View outage map',
        secondaryPath: '/community/map',
      }

  return (
    <div className="min-h-screen bg-brand-paper text-brand-navy">
      <header className="sticky top-0 z-20 border-b border-brand-line bg-white/95 px-5 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <a href={isStaff ? '/staff' : '/community'} className="no-underline">
            <PortalMark role={role} />
          </a>
          <div className="flex items-center gap-2">
            <button type="button" className="grid size-10 place-items-center rounded-xl border border-brand-line bg-white text-brand-muted transition-colors hover:bg-brand-paper" aria-label="Notifications">
              <Bell className="size-[19px]" aria-hidden="true" />
            </button>
            <span className="grid size-10 place-items-center rounded-full bg-brand-tint text-sm font-bold text-brand-blue" aria-label="Signed in as J">J</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 pb-32 pt-8 md:pb-10">
        <div className="pw-fade-up mb-7 flex items-end justify-between gap-5">
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-[.14em] text-brand-muted">{copy.title}</p>
            <h1 className="text-[clamp(1.7rem,6vw,2.4rem)] font-extrabold leading-[1.05] tracking-[-.045em] text-brand-navy">{copy.place}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2 rounded-full border border-brand-line bg-white px-3 py-2 text-xs font-semibold text-brand-muted">
            <CloudSun className="size-4 text-brand-blue" aria-hidden="true" />
            <span>28°C</span>
          </div>
        </div>

        <section className={`pw-fade-up pw-stagger-1 relative overflow-hidden rounded-2xl border p-5 shadow-[0_10px_28px_rgba(23,43,104,0.06)] ${isStaff ? 'border-brand-line bg-brand-tint' : 'border-[#a9e3cb] bg-[#ecfbf4]'}`} aria-labelledby="portal-status">
          <div className="relative z-10">
            <div className={`mb-5 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-[.08em] ${isStaff ? 'bg-brand-tint text-brand-blue' : 'bg-[#d9f9e8] text-[#11834b]'}`}>
              {isStaff ? <ShieldCheck className="size-4" aria-hidden="true" /> : <CheckCircle2 className="size-4" aria-hidden="true" />}
              {isStaff ? 'Response desk ready' : 'Grid normal'}
            </div>
            <h2 id="portal-status" className="max-w-[24ch] text-xl font-extrabold leading-tight text-[#1d5d39]">{copy.statusTitle}</h2>
            <p className="mt-2 max-w-[48ch] text-sm leading-6 text-brand-muted">{copy.statusText}</p>
          </div>
          <span className="absolute -right-10 -top-14 size-40 rounded-full border border-current opacity-10" aria-hidden="true" />
          <span className="absolute -bottom-16 right-10 size-32 rounded-full border border-current opacity-10" aria-hidden="true" />
        </section>

        <section className="pw-fade-up pw-stagger-2 mt-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-extrabold tracking-[-.02em] text-brand-navy">{isStaff ? 'Your next move' : 'Quick actions'}</h2>
            <span className="text-xs font-semibold text-brand-muted">{isStaff ? '3 tasks today' : 'Stay informed'}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <a href={copy.primaryPath} className="pw-interactive group flex min-h-24 items-center justify-between gap-4 rounded-2xl bg-brand-blue p-5 text-white no-underline shadow-[0_10px_24px_rgba(36,68,154,0.18)] hover:-translate-y-0.5">
              <span className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-white/15"><FilePlus2 className="size-5" aria-hidden="true" /></span><span className="text-sm font-bold">{copy.primaryLabel}</span></span>
              <ChevronRight className="size-5 opacity-80 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </a>
            <a href={copy.secondaryPath} className="pw-card-interactive group flex min-h-24 items-center justify-between gap-4 p-5 text-brand-navy no-underline">
              <span className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-brand-tint text-brand-blue"><MapPinned className="size-5" aria-hidden="true" /></span><span className="text-sm font-bold">{copy.secondaryLabel}</span></span>
              <ChevronRight className="size-5 text-brand-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </a>
          </div>
        </section>
      </main>

      <PortalMobileNav role={role} />
    </div>
  )
}
