import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Flyout } from "./flyout.tsx";

interface ButtonProps extends ComponentProps<"button"> {
  icon: LucideIcon;
  /** Whether what it sets is in use, which a dot tells. */
  on?: boolean;
}

/** One of the buttons beside the map that open something. */
export function MapButton({ icon: Icon, on, ...props }: ButtonProps) {
  return (
    <button type="button" className="relative grid! place-items-center data-[state=open]:bg-selected!" {...props}>
      <Icon className="size-5" />
      {on && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-current" />}
    </button>
  );
}

interface Props {
  icon: LucideIcon;
  label: string;
  on: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

/** The map, and the buttons that move it rather than open something. */
const MOVING = ".maplibregl-map, .maplibregl-ctrl button:not([aria-haspopup])";
/** Lets the map move under what is open, which anything else closes, so that two panels never cover each other. */
const stayOver = (event: Event) => { if ((event.target as Element).closest(MOVING)) event.preventDefault(); };

/** A button of the map that opens a panel beside it. */
export const MapPopover = ({ icon, on, ...props }: Props) =>
  <Flyout side="left" onInteractOutside={stayOver} {...props} button={<MapButton icon={icon} on={on} />} />;
