import type { Saved } from "./saved.ts";

/**
 * How long the statistics look back: a month by its days, a year by its months, or everything by
 * its years.
 */
export type Span = "month" | "year" | "all";
export const MEASURES = ["distance", "ascent", "hours"] as const;
export type Measure = (typeof MEASURES)[number];

export const amountOf = ({ summary }: Saved, measure: Measure | "descent") => summary[measure] ?? 0;

/** A stretch of time, in milliseconds, its end left out. */
export interface Period {
  from: number;
  to: number;
}

const within = (hikes: Saved[], { from, to }: Period) =>
  hikes.filter(({ made }) => made >= from && made < to);
const period = (from: Date, to: Date): Period => ({ from: +from, to: +to });
const years = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, i) =>
    period(new Date(first + i, 0), new Date(first + i + 1, 0)),
  );

/**
 * The parts of the span that holds a moment, by the clock of the device. `first` is when the first
 * activity was.
 */
export function partsOf(span: Span, at: number, first: number): Period[] {
  const date = new Date(at);
  const [year, month] = [date.getFullYear(), date.getMonth()];
  if (span === "all") return years(new Date(first).getFullYear(), year);
  if (span === "year")
    return Array.from({ length: 12 }, (_, i) => period(new Date(year, i), new Date(year, i + 1)));
  const days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: days }, (_, i) =>
    period(new Date(year, month, i + 1), new Date(year, month, i + 2)),
  );
}

/** Sums of what was walked. */
function totalsOf(hikes: Saved[]) {
  const sum = (measure: Measure | "descent") =>
    hikes.reduce((total, hike) => total + amountOf(hike, measure), 0);
  return {
    distance: sum("distance"),
    ascent: sum("ascent"),
    descent: sum("descent"),
    hours: sum("hours"),
  };
}

/** The activities of a span, with their sums, in all and for each part. */
export function statisticsOf(activities: Saved[], span: Span, at: number) {
  const parts = partsOf(
    span,
    at,
    activities.reduce((first, { made }) => Math.min(first, made), at),
  );
  const whole = { from: parts[0].from, to: parts.at(-1)!.to };
  const hikes = within(activities, whole);
  return {
    ...whole,
    hikes,
    totals: totalsOf(hikes),
    parts: parts.map((part) => ({ ...part, totals: totalsOf(within(hikes, part)) })),
  };
}

/** The activity with the most of a measure. */
export const bestOf = (hikes: Saved[], measure: Measure) =>
  hikes.reduce((best, hike) => (amountOf(hike, measure) > amountOf(best, measure) ? hike : best));
