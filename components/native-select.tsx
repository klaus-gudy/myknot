import type { ComponentProps } from "react"
import { cn } from "cn"

/** The browser's own select, for forms: phones show it in the way people know. */
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-9 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm",
        className
      )}
      {...props}
    />
  )
}
