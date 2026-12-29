import type { Summary } from "@rando/engine";
import { Clock, MoveHorizontal, TrendingDown, TrendingUp } from "lucide-react";
import { useI18n } from "../i18n.ts";

/** Time, length, climb and descent of a hike, on one line. */
export function Figures({ summary }: { summary: Summary }) {
  const { t, format } = useI18n();
  const figures = [
    [Clock, t.hours, format.hours(summary.hours)],
    [MoveHorizontal, t.distance, format.length(summary.distance)],
    [TrendingUp, t.climb, format.metres(summary.ascent)],
    [TrendingDown, t.descent, format.metres(summary.descent)],
  ] as const;
  return (
    <span className="flex flex-wrap justify-between gap-x-2 gap-y-1 tabular-nums">
      {figures.map(([Icon, label, value]) => (
        <span key={label} title={label} className="flex items-center gap-1 whitespace-nowrap"><Icon role="img" aria-label={label} className="size-4 text-muted-foreground" />{value}</span>
      ))}
    </span>
  );
}
