import { cn } from "cn"

function Skeleton({
  className,
  ...props
}) {
  return (
    <div
      data-slot="skeleton"
      className={cn("pw-shimmer rounded-md", className)}
      {...props}
    />
  )
}

export { Skeleton }
