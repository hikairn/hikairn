import { cn } from "cn";
import type { ComponentProps } from "react";
import { STONES } from "./stones.ts";

/** The cairn, whose stones come one on the other when it shows. */
export const Logo = ({ className, ...props }: ComponentProps<"svg">) => (
  <svg viewBox="0 0 100 100" aria-hidden="true" className={cn("size-24", className)} {...props}>
    {STONES.map(({ path, colour }, i) => (
      <path
        key={path} d={path} fill={colour} className="animate-in fade-in slide-in-from-top-2 duration-300 fill-mode-backwards"
        style={{ animationDelay: `${(STONES.length - 1 - i) * 150}ms` }}
      />
    ))}
  </svg>
);
