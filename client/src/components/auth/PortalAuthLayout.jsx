import { useState } from 'react'
import electricityIllustration from '../../assets/electricity.png'

export function PortalAuthLayout({ children }) {
  const [illustrationFailed, setIllustrationFailed] = useState(false)

  return (
    <main className="portal-auth-layout relative flex min-h-screen w-full items-center justify-center overflow-x-clip bg-brand-paper px-4 py-8 text-brand-navy selection:bg-brand-yellow selection:text-brand-navy sm:px-6 sm:py-10 lg:p-8">
      <div className="pointer-events-none absolute -left-40 -top-40 size-[520px] rounded-full border border-brand-line" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-64 -right-36 size-[580px] rounded-full border border-brand-line" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex w-full max-w-[430px] flex-col items-center gap-2 sm:gap-4">
        {!illustrationFailed && (
          <div className="-mb-2 flex w-full max-w-[270px] flex-col items-center justify-center select-none sm:-mb-3 sm:max-w-[320px]">
            <img
              src={electricityIllustration}
              alt="Power transmission tower with a lightning bolt"
              onError={() => setIllustrationFailed(true)}
              className="w-full max-h-[250px] object-contain drop-shadow-sm transition-transform duration-300 hover:scale-[1.01] sm:max-h-[290px]"
            />
          </div>
        )}
        <div className="w-full max-w-[430px]">{children}</div>
      </div>
    </main>
  )
}
