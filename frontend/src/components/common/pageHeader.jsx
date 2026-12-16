export function PageHeader({
  title,
  description,
  icon: Icon,
  actions,
  children,
  className = '',
}) {
  const rightContent = actions ?? children

  return (
    <header
      className={`pw-fade-up flex flex-wrap items-end justify-between gap-4 border-b border-brand-line/70 pb-4 ${className}`}
    >
      <div className="min-w-0">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-[-0.025em] text-brand-navy sm:text-[28px]">
          {Icon && (
            <span className="pw-pop-in grid size-8 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-blue">
              <Icon className="size-4.5" aria-hidden="true" />
            </span>
          )}
          <span>{title}</span>
        </h1>
        {description && (
          <p className="mt-1 max-w-prose text-[13px] leading-5 text-brand-muted sm:text-sm sm:leading-6">{description}</p>
        )}
      </div>

      {rightContent && (
        <div className="flex flex-wrap items-center gap-2">{rightContent}</div>
      )}
    </header>
  )
}

export default PageHeader
