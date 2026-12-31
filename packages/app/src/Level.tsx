import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";
import { colorOf, INK, inkOn } from "./colors.ts";
import { palettes } from "./map/style.ts";

/** Something short written on a color of the ramp, or on the unknown one for a step of -1. */
export function Swatch({ step, className, ...props }: ComponentProps<"span"> & { step: number }) {
  return (
    <span
      className={cn("inline-grid h-6 min-w-8 place-items-center rounded-sm px-2 text-xs font-semibold whitespace-nowrap", className)}
      style={{ background: colorOf(step), color: inkOn(step) }} {...props}
    />
  );
}

/** Closed ways, as the map draws them: a dashed line on pale ground. */
export const ClosedSwatch = ({ className, ...props }: ComponentProps<"span">) => (
  <span className={cn("inline-flex h-6 min-w-8 items-center justify-center rounded-sm", className)} style={{ background: palettes.light.bare }} {...props}>
    <svg className="size-4" viewBox="0 0 16 16" aria-hidden="true"><path d="M0 8H16" stroke={INK} strokeWidth="2.5" strokeDasharray="4 2" /></svg>
  </span>
);

type LevelScale = "T" | "E";
const colorStep = (scale: LevelScale, level: number) => (scale === "T" ? level - 1 : level);

/** Grade or exposure written on its color, such as T3 or E2. */
export function Level({ scale, level, atLeast }: { scale: LevelScale; level: number | null; atLeast?: boolean }) {
  return <Swatch step={level === null ? -1 : colorStep(scale, level)}>{atLeast && level !== null && "≥ "}{scale}{level ?? "?"}</Swatch>;
}

/** Something written over the colors of the levels that it stands for. It is no wider for it. */
export function Underlined({ scale, levels: [least, most], children }: { scale: LevelScale; levels: [number, number]; children: ReactNode }) {
  return (
    <span className="relative">
      {children}
      <span className="absolute inset-x-0 -bottom-1 flex h-[3px] overflow-hidden rounded-full">
        {Array.from({ length: most - least + 1 }, (_, i) => <span key={i} className="flex-1" style={{ background: colorOf(colorStep(scale, least + i)) }} />)}
      </span>
    </span>
  );
}
