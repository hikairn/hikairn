import { Clock } from "lucide-react";
import { Suspense, useRef, useState } from "react";
import { useI18n } from "../i18n.ts";
import { later } from "../loading.ts";
import { useStore } from "../store.ts";
import { MapPopover } from "../ui/map-popover.tsx";
import { Skeleton } from "../ui/skeleton.tsx";

const TimeChoice = later(async () => (await import("./TimeChoice.tsx")).TimeChoice);

/** Opens the choice of the date and time that light the map. */
export function TimeControl() {
  const { t } = useI18n();
  const moment = useStore((state) => state.moment);
  /** Opening shows the light of now. It only stays once a time is chosen. */
  const chosen = useRef(false);
  const [opened, setOpened] = useState(false);
  const setMoment = (value: number | null) => useStore.setState({ moment: value });
  const choose = (value: number | null) => {
    chosen.current = value !== null;
    setMoment(value);
  };
  const toggle = (open: boolean) => {
    setOpened(open);
    if (!chosen.current) setMoment(open ? Date.now() : null);
  };
  return (
    <MapPopover icon={Clock} label={t.sunlight} on={moment !== null} open={opened} onOpenChange={toggle}>
      <Suspense fallback={<Skeleton className="h-44" />}><TimeChoice choose={choose} reset={() => { choose(null); setOpened(false); }} /></Suspense>
    </MapPopover>
  );
}
