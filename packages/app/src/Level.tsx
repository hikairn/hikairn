import { cn } from "cn";
import type { ComponentProps } from "react";
import { colorOf, inkOn } from "./colors.ts";

/**
 * Something short written on a color of the ramp, or on the unknown one for a step of -1. It is
 * centered by the height of its capitals.
 */
export function Swatch({ step, className, ...props }: ComponentProps<"span"> & { step: number }) {
  return (
    <span
      className={cn(
        "inline-block h-6 min-w-12 content-center rounded-sm px-2 text-center text-xs font-semibold whitespace-nowrap [text-box:trim-both_cap_alphabetic]",
        className,
      )}
      style={{ background: colorOf(step), color: inkOn(step) }}
      {...props}
    />
  );
}

type LevelScale = "T" | "E";
const colorStep = (scale: LevelScale, level: number) => (scale === "T" ? level - 1 : level);

/** Grade or exposure written on its color, such as T3 or E2. */
export function Level({
  scale,
  level,
  atLeast,
}: {
  scale: LevelScale;
  level: number | null;
  atLeast?: boolean;
}) {
  return (
    <Swatch step={level === null ? -1 : colorStep(scale, level)}>
      {atLeast && level !== null && "≥ "}
      {scale}
      {level ?? "?"}
    </Swatch>
  );
}
