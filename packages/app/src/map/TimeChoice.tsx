import { DAYS, hourOf, type LayerName, LAYERS, stepAt, timeOf } from "@hikairn/forecast";
import { clockAt } from "../data/clock.ts";
import { useI18n } from "../i18n.ts";
import { Days } from "../ui/days.tsx";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { DateField } from "../ui/date-field.tsx";
import { Slider } from "../ui/slider.tsx";

const [HOUR, DAY] = [60, 24 * 60];
/** Minutes from a time that can be chosen to the next. */
const STEP = 5;
const written = (minutes: number) =>
  `${String(Math.floor(minutes / HOUR)).padStart(2, "0")}:${String(minutes % HOUR).padStart(2, "0")}`;

/** A date some days after another one. */
function dateAfter(date: string, days: number) {
  const after = new Date(date);
  after.setUTCDate(after.getUTCDate() + days);
  return after.toISOString().slice(0, 10);
}

interface Props {
  /** The time that is chosen, or `null` for now. */
  time: number | null;
  onChange: (time: number | null) => void;
  /**
   * Layer of the forecast whose days and steps are those to choose from. Without one, any time can
   * be chosen.
   */
  layer?: LayerName;
}

/**
 * Chooses a time, on the clocks of the place in view. Those of every place in the world weigh a
 * lot, so this comes apart.
 */
export function TimeChoice({ time, onChange, layer }: Props) {
  const { t } = useI18n();
  const place = useStore((state) => state.center);
  if (!place) return null;
  const now = clockAt(Date.now(), place);
  const clock = time === null ? now : clockAt(time, place);
  // The forecast follows the present by itself, and the sun stays where it was set.
  const isNow = layer
    ? time === null
    : now.day === clock.day && Math.abs(now.minutes - clock.minutes) < STEP;
  const dates = Array.from({ length: layer ? DAYS : 0 }, (_, i) => dateAfter(now.day, i));
  /** The time, or from when to when the forecast that shows is. */
  const step = layer && stepAt(layer, hourOf(time ?? Date.now()));
  /** Minutes of the day when the step of a forecast starts, and those between two of them. */
  const apart = layer ? LAYERS[layer].hours * 60 : STEP;
  const startOf = (time: number) => {
    const start = clockAt(timeOf(stepAt(layer!, hourOf(time)) * LAYERS[layer!].hours), place);
    // A step may start the day before.
    return start.minutes - (start.day < clock.day ? DAY : 0);
  };
  const chosen =
    step === undefined
      ? written(clock.minutes)
      : t.fromTo(
          ...([step, step + 1].map((step) =>
            written(clockAt(timeOf(step * LAYERS[layer!].hours), place).minutes),
          ) as [string, string]),
        );
  return (
    <>
      {/* Another day first shows at noon. */}
      {layer ? (
        <Days
          dates={dates}
          day={dates.indexOf(clock.day)}
          onDay={(day) =>
            onChange(day ? clock.toTime(dates[day], time === null ? DAY / 2 : clock.minutes) : null)
          }
        />
      ) : (
        <DateField
          label={t.date}
          day={clock.day}
          onChange={(day) => onChange(clock.toTime(day, clock.minutes))}
        />
      )}
      {!(layer && LAYERS[layer].hours * HOUR === DAY) && (
        <div>
          <div className="flex items-center justify-between gap-2">
            <strong className="tabular-nums">{chosen}</strong>
            {/* The forecast then goes on with the clock. The light would become the usual one. */}
            <Button
              variant="link"
              size="small"
              className="-my-1 -mr-2"
              disabled={isNow}
              onClick={() => onChange(layer ? null : Date.now())}
            >
              {t.now}
            </Button>
          </div>
          <Slider
            aria-label={t.time}
            aria-valuetext={chosen}
            // A forecast says nothing of what is over.
            min={layer ? startOf(Math.max(Date.now(), clock.toTime(clock.day, 0))) : 0}
            max={DAY - 1}
            step={apart}
            value={[layer ? startOf(time ?? Date.now()) : clock.minutes]}
            onValueChange={([minutes]) => onChange(clock.toTime(clock.day, Math.max(minutes, 0)))}
          />
          {!layer && clock.sunrise !== null && clock.sunset !== null && (
            <p className="caption tabular-nums">
              {t.sunHours(written(clock.sunrise), written(clock.sunset))}
            </p>
          )}
        </div>
      )}
    </>
  );
}
