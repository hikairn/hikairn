import { centerOf } from "@hikairn/engine";
import { clockAt } from "../data/clock.ts";
import { useI18n } from "../i18n.ts";
import { useParts } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { Slider } from "../ui/slider.tsx";

const LAST_MINUTE = 24 * 60 - 1;
/** Minutes from a time that can be chosen to the next. */
const STEP = 5;
const written = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** The date and time that light the map, on the clocks of the place in view. Those of every place in the world weigh a lot, so this comes apart. */
export function TimeChoice({ choose, reset }: { choose: (moment: number) => void; reset: () => void }) {
  const { t } = useI18n();
  const { moment, bounds } = useParts("moment", "bounds");
  if (moment === null || !bounds) return null;
  const clock = clockAt(moment, centerOf(bounds));
  return (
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
      <Button variant="outline" onClick={reset}>{t.usualLight}</Button>
    </>
  );
}
