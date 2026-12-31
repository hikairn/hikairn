import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { type State, useStore } from "../store.ts";
import { MapPopover } from "../ui/map-popover.tsx";
import { LabeledSwitch } from "../ui/switch.tsx";

interface Props {
  icon: LucideIcon;
  label: string;
  /** Whether the map shows it. */
  on: boolean;
  onChange: (on: boolean) => void;
  /** Zoom from which it shows, then what to say before. */
  from?: readonly [zoom: number, message: string];
  children: ReactNode;
}

/** A button that shows something on the map as soon as it opens, with all that goes with it. Closing it leaves the map as it is. */
export function LayerPopover({ onChange, from: [first, message] = [0, ""], children, ...props }: Props) {
  const far = useStore(({ zoom }) => zoom < first);
  return (
    <MapPopover {...props} onOpenChange={(open) => { if (open) onChange(true); }}>
      <LabeledSwitch label={props.label} checked={props.on} onCheckedChange={onChange} />
      <p role="status" className="font-medium empty:hidden">{far && message}</p>
      {children}
    </MapPopover>
  );
}

/** The same for what is painted on the ground, which takes the place of what was. */
export function PaintPopover({ paint, ...props }: Omit<Props, "on" | "onChange"> & { paint: NonNullable<State["painted"]> }) {
  const on = useStore((state) => state.painted === paint);
  return <LayerPopover {...props} on={on} onChange={(on) => useStore.setState({ painted: on ? paint : null })} />;
}
