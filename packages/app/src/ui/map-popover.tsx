import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover.tsx";

interface Props {
  icon: LucideIcon;
  label: string;
  /** Whether what it sets is in use, which a dot tells. */
  on: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

/** A button of the map that opens a panel beside it. The panel stays open while the map moves. */
export function MapPopover({ icon: Icon, label, on, children, ...state }: Props) {
  return (
    <Popover {...state}>
      <PopoverTrigger className="relative grid! place-items-center data-[state=open]:bg-selected!" aria-label={label} title={label}>
        <Icon className="size-5" />
        {on && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-current" />}
      </PopoverTrigger>
      {children && <PopoverContent side="left" className="grid w-72 gap-3" aria-label={label} onInteractOutside={(event) => event.preventDefault()}>{children}</PopoverContent>}
    </Popover>
  );
}
