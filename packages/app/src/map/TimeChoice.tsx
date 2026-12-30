import { centerOf } from "@hikairn/engine";
import { daysOf, hourOf, type LayerName, LAYERS, stepOf, timeOf } from "@hikairn/forecast";
import { clockAt } from "../data/clock.ts";
import { useI18n } from "../i18n.ts";
import { Days } from "../panel/Days.tsx";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { Slider } from "../ui/slider.tsx";

const [HOUR, DAY] = [60, 24 * 60];
/** Minutes from a time that can be chosen to the next. */
const STEP = 5;
const written = (minutes: number) => `${String(Math.floor(minutes / HOUR)).padStart(2, "0")}:${String(minutes % HOUR).padStart(2, "0")}`;

/** A date some days after another one. */
function dateAfter(date: string, days: number) {
  const after = new Date(date);
  after.setUTCDate(after.getUTCDate() + days);
  return after.toISOString().slice(0, 10);
}

interface Props {
  /** Goes back to the usual light. */
  reset?: () => void;
  /** Layer of the forecast whose days and steps are those to choose from. Without one, any time can be chosen. */
  layer?: LayerName;
}

/**
 * The time that the map shows, for its light as for the forecast, on the clocks of the place in view. Those of every place in the world weigh a
 * lot, so this comes apart.
 */
export function TimeChoice({ reset, layer }: Props) {
  const { t } = useI18n();
  const { moment, bounds } = useParts("moment", "bounds");
  if (!bounds) return null;
  const place = centerOf(bounds);
  const now = clockAt(Date.now(), place);
  const clock = moment === null ? now : clockAt(moment, place);
  const choose = (value: number | null) => useStore.setState({ moment: value });
  const dates = Array.from({ length: layer ? daysOf(layer) : 0 }, (_, i) => dateAfter(now.day, i));
  /** From when to when the forecast that shows is. */
  const step = layer && stepOf(layer, hourOf(moment ?? Date.now()));
  const ends = step === undefined ? [] : [step, step + 1].map((step) => written(clockAt(timeOf(step * LAYERS[layer!].hours), place).minutes));
  return (
    <>
      {/* Another day is first seen in the light of noon. */}
      {layer && <Days dates={dates} day={dates.indexOf(clock.day)} onDay={(day) => choose(day ? clock.toTime(dates[day], moment === null ? DAY / 2 : clock.minutes) : null)}>{(day) => <span className="font-semibold text-foreground">{Number(dates[day].slice(-2))}</span>}</Days>}
      {!(layer && LAYERS[layer].hours * HOUR === DAY) && (
        <div className="grid">
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-xl font-semibold tabular-nums">{written(clock.minutes)}</strong>
            <span className="caption tabular-nums">
              {layer ? t.fromTo(ends[0], ends[1])
                : clock.sunrise !== null && clock.sunset !== null && t.sunHours(written(clock.sunrise), written(clock.sunset))}
            </span>
          </div>
          <Slider
            aria-label={t.time} aria-valuetext={written(clock.minutes)} min={0} max={DAY - 1} step={STEP} value={[clock.minutes]}
            onValueChange={([minutes]) => choose(clock.toTime(clock.day, minutes))}
          />
        </div>
      )}
      {!layer && <Input type="date" aria-label={t.date} value={clock.day} onChange={({ target }) => { if (target.value) choose(clock.toTime(target.value, clock.minutes)); }} />}
      {reset && <Button variant="outline" onClick={reset}>{t.usualLight}</Button>}
    </>
  );
}
