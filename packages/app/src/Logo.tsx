import type { ComponentProps } from "react";
import { LOGO_SIZE, STONES } from "./stones.ts";

/** The cairn. Its stones can come one on the other when it shows. */
export const Logo = ({ stacking, ...props }: ComponentProps<"svg"> & { stacking?: boolean }) => (
  <svg viewBox="0 0 100 100" width={LOGO_SIZE} height={LOGO_SIZE} aria-hidden="true" {...props}>
    {STONES.map(({ path, color }) => <path key={path} d={path} fill={color} className={stacking ? "falling" : undefined} />)}
  </svg>
);
