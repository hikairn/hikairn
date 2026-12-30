import type { LucideIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useI18n } from "../i18n.ts";
import { Button } from "./button.tsx";
import { MapPopover } from "./map-popover.tsx";

interface Props {
  icon: LucideIcon;
  label: string;
  /** Whether the map shows it. */
  on: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}

/** A button that shows something on the map as soon as it opens, with all that goes with it. Closing it leaves the map as it is. */
export function LayerPopover({ on, onChange, children, ...props }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const toggle = (open: boolean) => {
    setOpen(open);
    if (open) onChange(true);
  };
  const hide = () => {
    setOpen(false);
    onChange(false);
  };
  return (
    <MapPopover {...props} on={on} open={open} onOpenChange={toggle}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">{props.label}</p>
        <Button variant="outline" className="h-8 px-2.5" onClick={hide}>{t.hide}</Button>
      </div>
      {children}
    </MapPopover>
  );
}
