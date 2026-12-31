import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import {
  amountOf,
  bestOf,
  MEASURES,
  type Measure,
  type Period,
  type Span,
  statisticsOf,
} from "../data/activities.ts";
import { listSaved } from "../data/database.ts";
import type { Saved } from "../data/saved.ts";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Bars } from "../ui/bars.tsx";
import { Button, IconButton } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { Card } from "./Card.tsx";
import { AllFigures } from "./Figures.tsx";
import { PanelHead } from "./PanelHead.tsx";
import { SavedRow } from "./SavedRow.tsx";

/** Days between two marks under the days of a month. */
const WEEK = 7;

/** A month, a year or everything, with its sums, its best walks and the walks themselves. */
function Statistics({ activities }: { activities: Saved[] }) {
  const { t, format } = useI18n();
  const { log, setLog } = useParts("log", "setLog");
  const { span, measure } = log;
  // Everything always goes on until now, wherever one was looking.
  const chosen = span === "all" ? null : log.at;
  const { from, to, hikes, totals, parts } = useMemo(
    () => statisticsOf(activities, span, chosen ?? Date.now()),
    [activities, span, chosen],
  );
  if (!activities.length)
    return <p className="px-edge py-4 text-muted-foreground">{t.noneWalked}</p>;

  const names: Record<Measure, string> = {
    distance: t.distance,
    ascent: t.climb,
    hours: t.duration,
  };
  const write: Record<Measure, (value: number) => string> = {
    distance: format.length,
    ascent: format.height,
    hours: format.hours,
  };
  const nameOf = ({ from }: Period, span: Span | "day") => format.moment(from, span);
  const inner = ({ month: "day", year: "month", all: "year" } as const)[span];
  const markOf = (part: Period, i: number) =>
    span === "month"
      ? i % WEEK
        ? ""
        : `${i + 1}`
      : span === "year"
        ? format.initial(part.from)
        : nameOf(part, "year");
  const most = Math.max(...parts.map((part) => part.totals[measure]));
  return (
    <div className="mx-auto max-w-4xl md:grid md:grid-cols-2 md:items-start">
      <div className="grid gap-4 px-edge py-4 max-md:border-b">
        <Choice
          label={t.period}
          value={span}
          onChange={(span) => setLog({ span })}
          options={[
            ["month", t.month],
            ["year", t.year],
            ["all", t.everything],
          ]}
        />
        {span !== "all" && (
          <div className="flex items-center justify-between">
            <IconButton
              label={t.previous}
              disabled={activities.every(({ made }) => made >= from)}
              onClick={() => setLog({ at: from - 1 })}
            >
              <ChevronLeft />
            </IconButton>
            <strong className="text-base font-semibold first-letter:uppercase">
              {nameOf({ from, to }, span)}
            </strong>
            <IconButton
              label={t.next}
              disabled={to > Date.now()}
              onClick={() => setLog({ at: to })}
            >
              <ChevronRight />
            </IconButton>
          </div>
        )}
        <Card title={t.walks(hikes.length)}>
          <AllFigures summary={totals} walked />
        </Card>
        <Card>
          <Choice
            small
            label={t.measure}
            value={measure}
            onChange={(measure) => setLog({ measure })}
            options={MEASURES.map((name) => [name, names[name]])}
          />
          <Bars
            highest={most ? t.best[inner](write[measure](most)) : "\u00a0"}
            bars={parts.map((part, i) => ({
              value: part.totals[measure],
              mark: markOf(part, i),
              label: `${nameOf(part, inner)}: ${write[measure](part.totals[measure])}`,
            }))}
            onOpen={inner === "day" ? undefined : (i) => setLog({ span: inner, at: parts[i].from })}
          />
        </Card>
        {hikes.length > 1 && (
          <Card title={t.records}>
            <div className="-mx-2">
              {MEASURES.map((name) => {
                const best = bestOf(hikes, name);
                return (
                  <Button
                    key={name}
                    variant="ghost"
                    size="row"
                    onClick={() => useStore.getState().openSaved(best)}
                  >
                    <span className="mr-auto">
                      {names[name]}
                      <span className="caption block font-normal">{best.name}</span>
                    </span>
                    <span className="tabular-nums">{write[name](amountOf(best, name))}</span>
                  </Button>
                );
              })}
            </div>
          </Card>
        )}
      </div>
      <ul>
        {hikes.map((hike) => (
          <li key={hike.id}>
            <SavedRow hike={hike} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What was walked, on a page of its own. */
export function Activities() {
  const { t } = useI18n();
  const activities = useLiveQuery(() => listSaved(true));
  return (
    <section
      aria-label={t.activities}
      className="absolute inset-0 z-1 overflow-y-auto bg-background"
    >
      <PanelHead title={t.activities} />
      {activities && <Statistics activities={activities} />}
    </section>
  );
}
