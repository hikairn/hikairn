import type { ComponentProps } from "react";
import { type State, useStore } from "../store.ts";
import { MapPopover } from "../ui/map-popover.tsx";

interface Props extends Omit<
  ComponentProps<typeof MapPopover>,
  "on" | "onSwitch" | "onOpenChange"
> {
  paint: NonNullable<State["painted"]>;
}

/**
 * A button that paints something on the ground as soon as it opens, in the place of what was, with
 * all that goes with it. Closing it leaves the map as it is.
 */
export function PaintPopover({ paint, ...props }: Props) {
  const on = useStore((state) => state.painted === paint);
  const show = (on: boolean) => useStore.setState({ painted: on ? paint : null });
  return (
    <MapPopover
      {...props}
      on={on}
      onSwitch={show}
      onOpenChange={(open) => {
        if (open) show(true);
      }}
    />
  );
}
