import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { type State, useStore } from "../store.ts";
import { MapPopover } from "../ui/map-popover.tsx";
import { LabeledSwitch } from "../ui/switch.tsx";

interface Props {
  icon: LucideIcon;
  label: string;
  paint: NonNullable<State["painted"]>;
  children: ReactNode;
}

/** A button that paints something on the ground as soon as it opens, in the place of what was, with all that goes with it. Closing it leaves the map as it is. */
export function PaintPopover({ paint, children, ...props }: Props) {
  const on = useStore((state) => state.painted === paint);
  const show = (on: boolean) => useStore.setState({ painted: on ? paint : null });
  return (
    <MapPopover {...props} on={on} onOpenChange={(open) => { if (open) show(true); }}>
      <LabeledSwitch label={props.label} checked={on} onCheckedChange={show} />
      {children}
    </MapPopover>
  );
}
