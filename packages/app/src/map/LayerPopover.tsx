import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { type State, useStore } from "../store.ts";
import { MapPopover } from "../ui/map-popover.tsx";
import { Switch } from "../ui/switch.tsx";

interface Props {
  icon: LucideIcon;
  label: string;
  /** Whether the map shows it. */
  on: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}

/** A button that shows something on the map as soon as it opens, with all that goes with it. Closing it leaves the map as it is. */
export function LayerPopover({ onChange, children, ...props }: Props) {
  return (
    <MapPopover {...props} onOpenChange={(open) => { if (open) onChange(true); }}>
      <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
        {props.label}
        <Switch checked={props.on} onCheckedChange={onChange} />
      </label>
      {children}
    </MapPopover>
  );
}

/** The same for what is painted on the ground, which takes the place of what was. */
export function PaintPopover({ paint, ...props }: Omit<Props, "on" | "onChange"> & { paint: NonNullable<State["painted"]> }) {
  const on = useStore((state) => state.painted === paint);
  return <LayerPopover {...props} on={on} onChange={(on) => useStore.setState({ painted: on ? paint : null })} />;
}
