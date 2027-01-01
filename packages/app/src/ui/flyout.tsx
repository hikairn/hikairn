import { cn } from "cn";
import type { ComponentProps, ReactElement } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover.tsx";

interface Props extends Omit<ComponentProps<typeof PopoverContent>, "aria-label"> {
  /** Says what it is about, for the button as for what opens. */
  label: string;
  button: ReactElement;
  onOpenChange?: (open: boolean) => void;
  /** Whether its button is one of those beside the map. */
  beside?: boolean;
}

/**
 * A button that opens a small panel beside it. From top to bottom: what turns it on, what to
 * choose, what the colors mean, then the notes.
 */
export function Flyout({
  label,
  button,
  onOpenChange,
  beside,
  children,
  className,
  ...content
}: Props) {
  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger asChild beside={beside} aria-label={label} title={label}>
        {button}
      </PopoverTrigger>
      <PopoverContent
        className={cn("grid w-menu gap-3", className)}
        side={beside ? "left" : undefined}
        beside={beside}
        aria-label={label}
        {...content}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
