import { cn } from "cn";
import type { ComponentProps } from "react";

/** Safari zooms on what is smaller than 16 px when it is touched. */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-10 w-full min-w-0 rounded-md border border-border bg-transparent px-3 py-1 text-sm pointer-coarse:text-base transition-[color,box-shadow] focus-ring selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground focus-visible:border-ring dark:bg-border/30",
        className,
      )}
      {...props}
    />
  );
}
