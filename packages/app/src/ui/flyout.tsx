import { cn } from "cn";
import type { ComponentProps, ReactElement } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover.tsx";

interface Props extends Omit<ComponentProps<typeof PopoverContent>, "aria-label"> {
  /** Says what it is about, for the button as for what opens. */
  label: string;
  button: ReactElement;
  onOpenChange?: (open: boolean) => void;
}

/**
 * A button that opens a small panel beside it. From top to bottom: what turns it on, what to
 * choose, what the colors mean, then the notes.
 */
export function Flyout({ label, button, onOpenChange, children, className, ...content }: Props) {
  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger asChild aria-label={label} title={label}>
        {button}
      </PopoverTrigger>
      <PopoverContent className={cn("grid w-72 gap-3", className)} aria-label={label} {...content}>
        {children}
      </PopoverContent>
    </Popover>
  );
}
