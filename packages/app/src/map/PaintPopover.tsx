import type { ComponentProps } from "react";
import { type State, useStore } from "../store.ts";
import { MapPopover } from "../ui/map-popover.tsx";

interface Props extends Omit<ComponentProps<typeof MapPopover>, "on" | "onSwitch"> {
  paint: NonNullable<State["painted"]>;
}

/** A button that paints something on the ground, in the place of what was. */
export function PaintPopover({ paint, ...props }: Props) {
  const on = useStore((state) => state.painted === paint);
  return (
    <MapPopover
      {...props}
      on={on}
      onSwitch={(on) => useStore.setState({ painted: on ? paint : null })}
    />
  );
}
