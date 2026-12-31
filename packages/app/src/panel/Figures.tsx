import { energyOf, hoursOf, type Way } from "@hikairn/engine";
import { cn } from "cn";
import {
  Clock,
  Flame,
  type LucideIcon,
  MoveHorizontal,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";

/** A way, with the hours that it took once it is walked. */
export type Walk = Way & { hours?: number };

/** Hours of a walk: the real ones, or those that the pace of the user gives. */
export function useHours() {
  const pace = useStore((state) => state.pace);
  return (walk: Walk) => walk.hours ?? hoursOf(walk, pace);
}

/** The figures that tell most of a walk, on one line, for lists. */
export function Figures({ summary }: { summary: Walk }) {
  const { t, format } = useI18n();
  const hours = useHours()(summary);
  const figures = [
    [Clock, t.hours, format.hours(hours)],
    [MoveHorizontal, t.distance, format.length(summary.distance)],
    [TrendingUp, t.climb, format.height(summary.ascent)],
  ] as const;
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1 caption tabular-nums">
      {figures.map(([Icon, label, value]) => (
        <span key={label} title={label} className="flex items-center gap-1 whitespace-nowrap">
          <Icon role="img" aria-label={label} className="size-4" />
          {value}
        </span>
      ))}
    </span>
  );
}

/** Figures in three columns, each above its name. */
export function FigureGrid({
  figures,
  large,
}: {
  figures: readonly (readonly [label: string, value: string, icon?: LucideIcon])[];
  large?: boolean;
}) {
  return (
    <dl className="grid grid-cols-3 gap-x-3 gap-y-4 tabular-nums">
      {figures.map(([label, value, Icon]) => (
        <div key={label} className="flex flex-col-reverse justify-end gap-1">
          <dt className="flex items-center gap-1 caption">
            {Icon && <Icon className="size-4 shrink-0" aria-hidden />}
            {label}
          </dt>
          <dd className={cn("font-semibold whitespace-nowrap", large ? "text-xl" : "text-base")}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Time, length, climb, descent and energy of a walk, whose time is a guess until it is walked. */
export function AllFigures({ summary, walked }: { summary: Walk; walked?: boolean }) {
  const { t, format } = useI18n();
  const weight = useStore((state) => state.weight);
  const hours = useHours()(summary);
  return (
    <FigureGrid
      figures={[
        [walked ? t.duration : t.hours, format.hours(hours), Clock],
        [t.distance, format.length(summary.distance), MoveHorizontal],
        [t.climb, format.height(summary.ascent), TrendingUp],
        [t.descent, format.height(summary.descent), TrendingDown],
        [t.energy, format.energy(energyOf({ ...summary, hours }, weight)), Flame],
      ]}
    />
  );
}
