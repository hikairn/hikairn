import type { LucideIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { MapPopover } from "../ui/map-popover.tsx";

interface Props {
  icon: LucideIcon;
  label: string;
  /** What the store says of it. */
  shown: "forecast" | "reception" | "webcams";
  children: ReactNode;
}

/** A button that shows something on the map as soon as it opens, with all that goes with it. Closing it leaves the map as it is. */
export function LayerPopover({ shown, children, ...props }: Props) {
  const { t } = useI18n();
  const on = useStore((state) => state[shown]);
  const [open, setOpen] = useState(false);
  const show = (on: boolean) => useStore.setState({ [shown]: on });
  const toggle = (open: boolean) => {
    setOpen(open);
    if (open) show(true);
  };
  const hide = () => {
    setOpen(false);
    show(false);
  };
  return (
    <MapPopover {...props} on={on} open={open} onOpenChange={toggle}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">{props.label}</p>
        <Button variant="outline" size="small" onClick={hide}>{t.hide}</Button>
      </div>
      {children}
    </MapPopover>
  );
}
