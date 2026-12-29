import { energyOf, type Summary } from "@hikairn/engine";
import { Clock, Flame, MoveHorizontal, TrendingDown, TrendingUp } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";

/** Time, length, climb, descent and energy of a walk, planned, under way or done. */
export function Figures({ summary }: { summary: Pick<Summary, "hours" | "distance" | "ascent" | "descent"> }) {
  const { t, format } = useI18n();
  const weight = useStore((state) => state.weight);
  const figures = [
    [Clock, t.hours, format.hours(summary.hours)],
    [MoveHorizontal, t.distance, format.length(summary.distance)],
    [TrendingUp, t.climb, format.metres(summary.ascent)],
    [TrendingDown, t.descent, format.metres(summary.descent)],
    [Flame, t.energy, format.energy(energyOf(summary, weight))],
  ] as const;
  return (
    <span className="flex flex-wrap justify-between gap-x-2 gap-y-1 tabular-nums">
      {figures.map(([Icon, label, value]) => (
        <span key={label} title={label} className="flex items-center gap-1 whitespace-nowrap"><Icon role="img" aria-label={label} className="size-4 text-muted-foreground" />{value}</span>
      ))}
    </span>
  );
}
