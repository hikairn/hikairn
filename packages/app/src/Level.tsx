import { cn } from "cn";
import type { ComponentProps } from "react";
import { colourOf, INK, inkOn } from "./colours.ts";

/** Something short written on a colour of the ramp, or on the unknown one for a step of -1. */
export function Swatch({ step, className, ...props }: ComponentProps<"span"> & { step: number }) {
  return (
    <span
      className={cn("inline-grid h-6 min-w-8 place-items-center rounded-sm px-2 text-xs font-semibold whitespace-nowrap", className)}
      style={{ background: colourOf(step), color: inkOn(step) }} {...props}
    />
  );
}

/** Closed ways, as the map draws them: a dashed line on pale ground. */
export const ClosedSwatch = ({ className, ...props }: ComponentProps<"span">) => (
  <span className={cn("inline-flex h-6 min-w-8 items-center justify-center rounded-sm bg-[#dfe3d6]", className)} {...props}>
    <svg className="size-4" viewBox="0 0 16 16" aria-hidden="true"><path d="M0 8H16" stroke={INK} strokeWidth="2.5" strokeDasharray="4 2" /></svg>
  </span>
);

/** Grade or exposure written on its colour, such as T3 or E2. */
export function Level({ scale, level, atLeast }: { scale: "T" | "E"; level: number | null; atLeast?: boolean }) {
  return <Swatch step={level === null ? -1 : scale === "T" ? level - 1 : level}>{atLeast && level !== null && "≥ "}{scale}{level ?? "?"}</Swatch>;
}
