import { Clock } from "lucide-react";
import { useRef, useState } from "react";
import { centreOf, clockAt } from "../data/clock.ts";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { Slider } from "../ui/slider.tsx";

const LAST_MINUTE = 24 * 60 - 1;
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
    <Popover open={opened} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <button type="button" className="relative grid! place-items-center data-[state=open]:bg-primary! data-[state=open]:text-primary-foreground" aria-label={t.sunlight} title={t.sunlight}>
          <Clock className="size-5" />
          {moment !== null && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-current" />}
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
            onValueChange={([minutes]) => choose(clock.toTime(clock.day, minutes))}
          />
          <Input type="date" aria-label={t.date} value={clock.day} onChange={({ target }) => { if (target.value) choose(clock.toTime(target.value, clock.minutes)); }} />
          <Button variant="outline" onClick={() => { choose(null); setOpened(false); }}>{t.usualLight}</Button>
        </PopoverContent>
      )}
    </Popover>
  );
}
