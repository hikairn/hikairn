import { Clock } from "lucide-react";
import { centreOf, clockAt } from "../data/sun.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { Slider } from "../ui/slider.tsx";

const LAST_MINUTE = 24 * 60 - 1;
const written = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Chooses the date and time that light the map, on the clocks of the place in view. */
export function TimeControl() {
  const { t } = useI18n();
  const { moment, bounds } = useStore();
  const clock = moment !== null && bounds ? clockAt(moment, centreOf(bounds)) : null;
  const setMoment = (value: number | null) => useStore.setState({ moment: value });
  return (
    <Popover onOpenChange={(open) => { if (open && moment === null) setMoment(Date.now()); }}>
      <PopoverTrigger asChild>
        <button type="button" className="grid! place-items-center aria-pressed:bg-primary! aria-pressed:text-primary-foreground" aria-pressed={moment !== null} aria-label={t.sunlight} title={t.sunlight}>
          <Clock className="size-5" />
        </button>
      </PopoverTrigger>
      {clock && (
        // It stays open while the map moves.
        <PopoverContent side="left" className="grid w-72 gap-2" aria-label={t.sunlight} onInteractOutside={(event) => event.preventDefault()}>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-xl font-semibold tabular-nums">{written(clock.minutes)}</strong>
            <span className="text-xs text-muted-foreground tabular-nums">
              {clock.sunrise !== null && clock.sunset !== null && t.sunHours(written(clock.sunrise), written(clock.sunset))}
            </span>
          </div>
          <Slider
            aria-label={t.time} aria-valuetext={written(clock.minutes)} min={0} max={LAST_MINUTE} step={5} value={[clock.minutes]}
            onValueChange={([minutes]) => setMoment(clock.toTime(clock.day, minutes))}
          />
          <Input type="date" aria-label={t.date} value={clock.day} onChange={({ target }) => { if (target.value) setMoment(clock.toTime(target.value, clock.minutes)); }} />
          <Button variant="outline" onClick={() => setMoment(null)}>{t.usualLight}</Button>
        </PopoverContent>
      )}
    </Popover>
  );
}
