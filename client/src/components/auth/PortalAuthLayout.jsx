import electricityIllustration from '../../assets/electricity.png'

export function PortalAuthLayout({ children }) {
  return (
    <main className="portal-auth-layout relative flex min-h-screen w-full items-center justify-center overflow-x-clip bg-brand-paper px-4 py-8 text-brand-navy selection:bg-brand-yellow selection:text-brand-navy sm:px-6 sm:py-10 lg:p-8">
      <div className="pointer-events-none absolute -left-40 -top-40 size-[520px] rounded-full border border-brand-line" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-64 -right-36 size-[580px] rounded-full border border-brand-line" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-col items-center gap-2 sm:gap-4 xl:flex-row xl:justify-between xl:gap-16 2xl:gap-24">
        <div className="flex w-full max-w-[270px] flex-col items-center justify-center select-none -mb-2 sm:max-w-[320px] sm:-mb-3 xl:mb-0 xl:max-w-[440px] xl:flex-1">
          <img
            src={electricityIllustration}
            alt="Power transmission tower with a lightning bolt"
            className="w-full max-h-[250px] object-contain drop-shadow-sm transition-transform duration-300 hover:scale-[1.01] sm:max-h-[290px] xl:max-h-[440px]"
          />
        </div>
        <div className="w-full max-w-[380px] sm:max-w-[430px] xl:max-w-[450px] xl:shrink-0">{children}</div>
      </div>
    </main>
  )
}
