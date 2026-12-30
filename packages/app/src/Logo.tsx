import type { ComponentProps } from "react";
import { LOGO_SIZE, NAME, NAME_BOX, NAME_GAP, NAME_HEIGHT, NAME_WIDTH, STONES } from "./stones.ts";

/** The cairn. Its stones can come one on the other when it shows. */
export const Logo = ({ stacking, ...props }: ComponentProps<"svg"> & { stacking?: boolean }) => (
  <svg viewBox="0 0 100 100" width={LOGO_SIZE} height={LOGO_SIZE} aria-hidden="true" {...props}>
    {STONES.map(({ path, color }) => <path key={path} d={path} fill={color} className={stacking ? "falling" : undefined} />)}
  </svg>
);

/** The cairn above the name, for pages that have nothing else to show. */
export const NamedLogo = ({ stacking }: { stacking?: boolean }) => (
  <svg viewBox={`0 0 ${NAME_WIDTH} ${LOGO_SIZE + NAME_GAP + NAME_HEIGHT}`} width={NAME_WIDTH} aria-hidden="true">
    <Logo stacking={stacking} x={(NAME_WIDTH - LOGO_SIZE) / 2} />
    <svg viewBox={NAME_BOX} width={NAME_WIDTH} height={NAME_HEIGHT} y={LOGO_SIZE + NAME_GAP} className={stacking ? "appearing" : undefined}>
      <path d={NAME.letters} fill="currentColor" />
      {NAME.dots.map(({ path, color }) => <path key={path} d={path} fill={color} />)}
    </svg>
  </svg>
);
