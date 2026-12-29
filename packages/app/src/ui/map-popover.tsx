import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Flyout } from "./flyout.tsx";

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
export function MapPopover({ icon: Icon, on, ...props }: Props) {
  return (
    <Flyout
      side="left" onInteractOutside={(event) => event.preventDefault()} {...props}
      button={(
        <button type="button" className="relative grid! place-items-center data-[state=open]:bg-selected!">
          <Icon className="size-5" />
          {on && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-current" />}
        </button>
      )}
    />
  );
}
