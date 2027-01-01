import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { Dot } from "./dot.tsx";
import { Flyout } from "./flyout.tsx";
import { LabeledSwitch, Switch } from "./switch.tsx";

interface ButtonProps extends ComponentProps<"button"> {
  icon: ComponentType<{ className?: string }>;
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
  children: ReactNode;
}

/**
 * A button of the map that shows something as soon as it opens its panel, which starts with a
 * switch for it. Closing the panel leaves the map as it is.
 */
export const MapPopover = ({ icon, label, on, onSwitch, title, children }: Props) => (
  <Flyout
    beside
    label={label}
    stays
    onOpenChange={(open) => {
      if (open && !on) onSwitch(true);
    }}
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
