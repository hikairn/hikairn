import type { ComponentProps, CSSProperties } from "react";
import { FALL, LOGO_SIZE, STONES } from "./stones.ts";

const falling = (delay: number) => ({
  className: "animate-in fade-in fill-mode-backwards",
  style: {
    animationDelay: `${delay}ms`,
    animationDuration: `${FALL.duration}ms`,
    animationTimingFunction: `cubic-bezier(${FALL.easing})`,
    "--tw-enter-translate-y": `${-FALL.height}px`,
  } as CSSProperties,
});

/** The cairn. Its stones can come one on the other when it shows. */
export const Logo = ({ stacking, ...props }: ComponentProps<"svg"> & { stacking?: boolean }) => (
  <svg viewBox="0 0 100 100" width={LOGO_SIZE} height={LOGO_SIZE} aria-hidden="true" {...props}>
    {STONES.map(({ path, colour, delay }) => <path key={path} d={path} fill={colour} {...(stacking && falling(delay))} />)}
  </svg>
);
