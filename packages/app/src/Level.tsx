import { cn } from "cn";
import type { ComponentProps } from "react";
import { colourOf, inkOn } from "./colours.ts";

/** Something short written on a colour of the ramp, or on the unknown one for a step of -1. */
export function Swatch({ step, className, ...props }: ComponentProps<"span"> & { step: number }) {
  return (
    <span
      className={cn("inline-grid h-6 min-w-8 place-items-center rounded-sm px-2 text-xs font-semibold whitespace-nowrap", className)}
      style={{ background: colourOf(step), color: inkOn(step) }} {...props}
    />
  );
}

/** Grade or exposure written on its colour, such as T3 or E2. */
export function Level({ scale, level, atLeast }: { scale: "T" | "E"; level: number | null; atLeast?: boolean }) {
  return <Swatch step={level === null ? -1 : scale === "T" ? level - 1 : level}>{atLeast && level !== null && "≥ "}{scale}{level ?? "?"}</Swatch>;
}
