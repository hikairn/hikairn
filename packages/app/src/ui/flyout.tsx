import { cn } from "cn";
import type { ComponentProps, ReactElement } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover.tsx";

interface Props extends Omit<ComponentProps<typeof PopoverContent>, "aria-label"> {
  /** Says what it is about, for the button as for what opens. */
  label: string;
  button: ReactElement;
  onOpenChange?: (open: boolean) => void;
  /** Whether it stays open while the map is moved and touched. */
  stays?: boolean;
  /** Whether its button is one of those beside the map. */
  beside?: boolean;
}

/** The map, and its buttons that open nothing. */
const MAP = ".maplibregl-map, .maplibregl-ctrl button:not([aria-haspopup])";
/** Anything but the map closes what stays, so that two panels never cover each other. */
const stayOver = (event: Event) => {
  if ((event.target as Element).closest(MAP)) event.preventDefault();
};

/**
 * A button that opens a small panel beside it. From top to bottom: what turns it on, what to
 * choose, what the colors mean, then the notes.
 */
export function Flyout({
  label,
  button,
  onOpenChange,
  stays,
  beside,
  children,
  className,
  ...content
}: Props) {
  return (
    <Popover onOpenChange={onOpenChange} stays={stays}>
      <PopoverTrigger asChild beside={beside} aria-label={label} title={label}>
        {button}
      </PopoverTrigger>
      <PopoverContent
        className={cn("grid w-72 gap-3", className)}
        side={beside ? "left" : undefined}
        beside={beside}
        aria-label={label}
        onInteractOutside={stays ? stayOver : undefined}
        {...content}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
