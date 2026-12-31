import { Clock } from "lucide-react";
import { Suspense, useRef } from "react";
import { useI18n } from "../i18n.ts";
import { later } from "../loading.ts";
import { useStore } from "../store.ts";
import { MapPopover } from "../ui/map-popover.tsx";
import { Skeleton } from "../ui/skeleton.tsx";

export const TimeChoice = later(async () => (await import("./TimeChoice.tsx")).TimeChoice);

/** Opens the choice of the date and time that light the map. */
export function TimeControl() {
  const { t } = useI18n();
  const moment = useStore((state) => state.moment);
  /** Opening shows the light of now. It only stays once a time is chosen. */
  const opening = useRef<number>(null);
  const setMoment = (value: number | null) => useStore.setState({ moment: value });
  const toggle = (open: boolean) => {
    if (open && moment === null) setMoment((opening.current = Date.now()));
    if (!open && moment === opening.current) setMoment(null);
  };
  return (
    <MapPopover
      icon={Clock}
      label={t.sunlight}
      on={moment !== null}
      onSwitch={(on) => setMoment(on ? Date.now() : null)}
      onOpenChange={toggle}
    >
      <Suspense fallback={<Skeleton className="h-28" />}>
        <TimeChoice time={moment} onChange={setMoment} />
      </Suspense>
    </MapPopover>
  );
}
