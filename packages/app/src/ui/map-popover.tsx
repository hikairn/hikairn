import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Dot } from "./dot.tsx";
import { Flyout } from "./flyout.tsx";
import { LabeledSwitch, Switch } from "./switch.tsx";

interface ButtonProps extends ComponentProps<"button"> {
  icon: LucideIcon;
  /** Whether what it sets is in use, which a dot tells. */
  on?: boolean;
}

/** One of the buttons beside the map that open something. */
export function MapButton({ icon: Icon, on, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className="relative grid! place-items-center data-[state=open]:bg-selected!"
      {...props}
    >
      <Icon className="size-5" />
      {on && <Dot />}
    </button>
  );
}

interface Props {
  icon: LucideIcon;
  label: string;
  /** Whether the map shows it, then what a switch does to change that. */
  on: boolean;
  onSwitch: (on: boolean) => void;
  /** What chooses what it shows, in the place of its name. */
  title?: ReactNode;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

/** The map, and its buttons that open nothing. */
const MOVING = ".maplibregl-map, .maplibregl-ctrl button:not([aria-haspopup])";
/**
 * Lets the map move under what is open, which anything else closes, so that two panels never cover
 * each other.
 */
const stayOver = (event: Event) => {
  if ((event.target as Element).closest(MOVING)) event.preventDefault();
};

/** A button of the map that opens a panel beside it, which starts with a switch for what it shows. */
export const MapPopover = ({ icon, label, on, onSwitch, title, onOpenChange, children }: Props) => (
  <Flyout
    side="left"
    label={label}
    onInteractOutside={stayOver}
    onOpenChange={onOpenChange}
    button={<MapButton icon={icon} on={on} />}
  >
    {title ? (
      <div className="flex items-center gap-3">
        {title}
        <Switch aria-label={label} checked={on} onCheckedChange={onSwitch} />
      </div>
    ) : (
      <LabeledSwitch label={label} checked={on} onCheckedChange={onSwitch} />
    )}
    {children}
  </Flyout>
);
