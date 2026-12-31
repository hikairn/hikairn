import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group.tsx";

interface Props {
  /** Dates such as 2026-12-30, for a week at most. */
  dates: string[];
  day: number;
  onDay: (day: number) => void;
  /** What to tell of each day, under its name. */
  children?: (day: number) => ReactNode;
}

/** A week at a glance, of which one day is chosen. */
export function Days({ dates, day, onDay, children }: Props) {
  const { t, format } = useI18n();
  return (
    <ToggleGroup
      type="single"
      className="-mx-2 grid w-auto auto-cols-fr grid-flow-col gap-0.5"
      aria-label={t.day}
      value={String(day)}
      onValueChange={(value) => value && onDay(+value)}
    >
      {dates.map((date, i) => (
        <ToggleGroupItem
          key={date}
          value={String(i)}
          aria-label={format.day(date)}
          className="h-auto min-h-(--small) flex-col gap-0 rounded-md! px-0 py-2 tabular-nums"
        >
          <span className="text-xs font-normal first-letter:uppercase">{format.weekday(date)}</span>
          {children?.(i)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
