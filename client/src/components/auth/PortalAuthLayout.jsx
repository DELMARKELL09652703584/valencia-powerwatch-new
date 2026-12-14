import { useState } from 'react'
import electricityIllustration from '../../assets/electricity.png'

export function PortalAuthLayout({ children }) {
  const [illustrationFailed, setIllustrationFailed] = useState(false)

  return (
    <main className="portal-auth-layout relative flex min-h-screen w-full items-center justify-center overflow-x-clip bg-[radial-gradient(circle_at_50%_10%,rgba(36,68,154,0.08),transparent_48%)] bg-brand-paper px-4 py-6 text-brand-navy selection:bg-brand-yellow selection:text-brand-navy sm:px-6 sm:py-10">
      <div className="pointer-events-none absolute -left-40 -top-40 size-[520px] rounded-full border border-brand-line/70" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-64 -right-36 size-[580px] rounded-full border border-brand-line/70" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex w-full max-w-[420px] flex-col items-center gap-3">
        {!illustrationFailed && (
          <div className="pw-fade-up flex w-full max-w-[190px] flex-col items-center justify-center select-none sm:max-w-[230px]">
            <img
              src={electricityIllustration}
              alt="Power transmission tower with a lightning bolt"
              onError={() => setIllustrationFailed(true)}
              className="pw-float w-full max-h-[160px] object-contain drop-shadow-xs sm:max-h-[200px]"
            />
          </div>
        )}
        <div className="pw-fade-up pw-stagger-1 w-full">{children}</div>
      </div>
    </main>
  )
}
