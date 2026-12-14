import electricityIllustration from '../../assets/electricity.png'

export function AdminAuthLayout({ children }) {
  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-x-clip bg-[radial-gradient(circle_at_15%_15%,rgba(36,68,154,0.08),transparent_45%),radial-gradient(circle_at_85%_85%,rgba(255,213,0,0.08),transparent_40%)] bg-brand-paper px-4 py-8 text-brand-navy selection:bg-brand-yellow selection:text-brand-navy sm:px-6 sm:py-10 lg:p-12">
      {/* Decorative Faint Orbital Circles */}
      <div
        className="pointer-events-none absolute -left-44 -top-44 size-[640px] rounded-full border border-brand-line/70"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-72 -right-44 size-[720px] rounded-full border border-brand-line/70"
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto flex w-full max-w-[1160px] flex-col items-center justify-center gap-4 sm:gap-6 md:flex-row md:justify-between md:gap-16 lg:gap-24">
        {/* Illustration & Utility Identity */}
        <div className="pw-fade-up flex w-full max-w-[240px] sm:max-w-[300px] md:max-w-[440px] flex-col items-center justify-center select-none md:items-start">
          <img
            src={electricityIllustration}
            alt="Power transmission tower with a lightning bolt"
            className="pw-float w-full max-h-[210px] sm:max-h-[260px] md:max-h-[400px] object-contain drop-shadow-sm"
          />
          <div className="mt-4 hidden max-w-sm md:block">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-line bg-white/85 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] text-brand-blue shadow-xs">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Valencia City Operations
            </span>
            <p className="mt-2.5 text-sm leading-6 text-brand-muted">
              Centralized grid incident intake, crew dispatch coordination, and restoration tracking.
            </p>
          </div>
        </div>

        {/* Login Card */}
        <div className="pw-fade-up pw-stagger-1 w-full max-w-[390px] sm:max-w-[430px] shrink-0">
          {children}
        </div>
      </div>
    </main>
  )
}
