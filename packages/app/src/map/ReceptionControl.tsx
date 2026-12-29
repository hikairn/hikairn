import { COLOUR, SCALE } from "@hikairn/coverage";
import { Signal } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { MapPopover } from "../ui/map-popover.tsx";
import { Switch } from "../ui/switch.tsx";

/** Shows where a phone should find a network, and what that is worth. */
export function ReceptionControl() {
  const { t, format } = useI18n();
  const reception = useStore((state) => state.reception);
  return (
    <MapPopover icon={Signal} label={t.reception} on={reception}>
        <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
          {t.reception}
          <Switch checked={reception} onCheckedChange={(value) => useStore.setState({ reception: value })} />
        </label>
        <div className="grid gap-1 text-xs text-muted-foreground tabular-nums">
          <p className="text-sm text-foreground">{t.receptionChance}</p>
          <div className="h-3 rounded-sm border" style={{ background: `linear-gradient(to right, transparent, rgb(${COLOUR.join(" ")}))` }} />
          <div className="relative h-4">
            {SCALE.map(({ chance, at }) => (
              <span key={chance} className="absolute" style={{ left: `${at * 100}%`, transform: `translateX(-${at * 100}%)` }}>{format.percent(chance)}</span>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t.receptionLimits}</p>
    </MapPopover>
  );
}
