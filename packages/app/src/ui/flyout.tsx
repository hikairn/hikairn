import type { ComponentProps, ReactElement } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover.tsx";

interface Props extends Omit<ComponentProps<typeof PopoverContent>, "aria-label"> {
  /** Says what it is about, for the button as for what opens. */
  label: string;
  button: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** A button that opens a small panel beside it. */
export function Flyout({ label, button, open, onOpenChange, children, className = "grid w-72 gap-4", ...content }: Props) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild aria-label={label} title={label}>{button}</PopoverTrigger>
      {children && <PopoverContent className={className} aria-label={label} {...content}>{children}</PopoverContent>}
    </Popover>
  );
}
