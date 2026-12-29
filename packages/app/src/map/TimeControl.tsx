import { centreOf } from "@hikairn/engine";
import { Clock } from "lucide-react";
import { useRef, useState } from "react";
import { clockAt } from "../data/clock.ts";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { MapPopover } from "../ui/map-popover.tsx";
import { Slider } from "../ui/slider.tsx";

const LAST_MINUTE = 24 * 60 - 1;
/** Minutes from a time that can be chosen to the next. */
const STEP = 5;
const written = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Chooses the date and time that light the map, on the clocks of the place in view. */
export function TimeControl() {
  const { t } = useI18n();
  const { moment, bounds } = useParts("moment", "bounds");
  const clock = moment !== null && bounds ? clockAt(moment, centreOf(bounds)) : null;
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
      {clock && (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-xl font-semibold tabular-nums">{written(clock.minutes)}</strong>
            <span className="caption tabular-nums">
              {clock.sunrise !== null && clock.sunset !== null && t.sunHours(written(clock.sunrise), written(clock.sunset))}
            </span>
          </div>
          <Slider
            aria-label={t.time} aria-valuetext={written(clock.minutes)} min={0} max={LAST_MINUTE} step={STEP} value={[clock.minutes]}
            onValueChange={([minutes]) => choose(clock.toTime(clock.day, minutes))}
          />
          <Input type="date" aria-label={t.date} value={clock.day} onChange={({ target }) => { if (target.value) choose(clock.toTime(target.value, clock.minutes)); }} />
          <Button variant="outline" onClick={() => { choose(null); setOpened(false); }}>{t.usualLight}</Button>
        </>
      )}
    </MapPopover>
  );
}
