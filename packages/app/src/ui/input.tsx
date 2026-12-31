import { cn } from "cn";
import type { ComponentProps } from "react";

/** What a field looks like, also in the windows of the accounts. */
export const INPUT =
  "h-10 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-sm pointer-coarse:text-base transition-[color,box-shadow] focus-ring selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground focus-visible:border-ring dark:bg-border/30";

/** Safari zooms on what is smaller than 16 px when it is touched. */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(INPUT, className)} {...props} />;
}
