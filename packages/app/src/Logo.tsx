import { cn } from "cn";
import type { ComponentProps } from "react";
import { LOGO_SIZE, NAME, NAME_BOX, NAME_HEIGHT, NAME_WIDTH, STONES } from "./stones.ts";

/** The cairn. */
export const Logo = ({
  stones = STONES,
  ...props
}: ComponentProps<"svg"> & { stones?: typeof STONES }) => (
  <svg viewBox="0 0 100 100" width={LOGO_SIZE} height={LOGO_SIZE} aria-hidden="true" {...props}>
    {stones.map(({ path, color }) => (
      <path key={path} d={path} fill={color} />
    ))}
  </svg>
);

/** The name, with stones for the dots of its letters. */
export const Name = (props: ComponentProps<"svg">) => (
  <svg viewBox={NAME_BOX} width={NAME_WIDTH} height={NAME_HEIGHT} aria-hidden="true" {...props}>
    <path d={NAME.letters} fill="currentColor" />
    {NAME.dots.map(({ path, color }) => (
      <path key={path} d={path} fill={color} />
    ))}
  </svg>
);

/**
 * The cairn above the name, for pages that have nothing else to show. Its stones can come one on
 * the other. Each one is then a picture of its own, which the graphics card moves alone, so they
 * fall smoothly even while the page is busy.
 */
export const NamedLogo = ({ stacking }: { stacking?: boolean }) => (
  <div className="grid justify-items-center gap-4" aria-hidden="true">
    <div className="grid *:[grid-area:1/1]">
      {STONES.map((stone) => (
        <Logo key={stone.path} stones={[stone]} className={cn(stacking && "falling")} />
      ))}
    </div>
    <Name className={cn(stacking && "appearing")} />
  </div>
);
