import { boundsOf } from "@hikairn/engine";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo } from "react";
import {
  amountOf,
  bestOf,
  MEASURES,
  type Measure,
  type Period,
  statisticsOf,
} from "../data/activities.ts";
import { listSaved } from "../data/database.ts";
import type { Saved } from "../data/saved.ts";
import { workshop } from "../data/workshop.ts";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Bars } from "../ui/bars.tsx";
import { Button, IconButton } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { useAnswer } from "../useAnswer.ts";
import { Card } from "./Card.tsx";
import { AllFigures } from "./Figures.tsx";
import { PanelHead } from "./PanelHead.tsx";
import { SavedRow } from "./SavedRow.tsx";

/** Draws some walks together on the map, which moves to show them all. */
function useOnMap(hikes: Saved[]) {
  const walks = useAnswer(async () => {
    const lines = await workshop.outline(hikes.map(({ trace }) => trace));
    return hikes.map(({ summary }, i) => ({ parts: lines[i], grade: summary.grade }));
  }, [hikes.map(({ id, changed }) => `${id}/${changed}`).join()]);
  useEffect(() => {
    if (!walks?.length) return;
    const bounds = boundsOf(walks.flatMap(({ parts }) => parts.flat()));
    useStore.setState({ walks, focus: { bounds, above: true } });
    return () => void useStore.setState({ walks: [] });
  }, [walks]);
}

/** Chooses a month, a year or everything. */
function PeriodChoice({ activities, from, to }: Period & { activities: Saved[] }) {
  const { t, format } = useI18n();
  const {
    log: { span },
    setLog,
  } = useParts("log", "setLog");
  return (
    <>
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
            {format.moment(from, span)}
          </strong>
          <IconButton label={t.next} disabled={to > Date.now()} onClick={() => setLog({ at: to })}>
            <ChevronRight />
          </IconButton>
        </div>
      )}
    </>
  );
}

/** What was walked in a period: on the map, as bars and sums, and one by one. */
function Statistics({ activities }: { activities: Saved[] }) {
  const { t, format } = useI18n();
  const {
    log: { span, at, measure },
    setLog,
  } = useParts("log", "setLog");
  // Everything always goes on until now, wherever one was looking.
  const chosen = span === "all" ? null : at;
  const { from, to, hikes, totals, parts } = useMemo(
    () => statisticsOf(activities, span, chosen ?? Date.now()),
    [activities, span, chosen],
  );
  useOnMap(hikes);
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
  const inner = ({ month: "day", year: "month", all: "year" } as const)[span];
  const most = Math.max(...parts.map((part) => part.totals[measure]));
  return (
    <>
      <div className="grid gap-4 border-b p-edge">
        <PeriodChoice activities={activities} from={from} to={to} />
        {hikes.length ? (
          <>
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
                bars={parts.map((part) => ({
                  value: part.totals[measure],
                  mark: format.brief(part.from, inner),
                  label: `${format.moment(part.from, inner)}: ${write[measure](part.totals[measure])}`,
                }))}
                onOpen={
                  inner === "day" ? undefined : (i) => setLog({ span: inner, at: parts[i].from })
                }
              />
            </Card>
            <Card title={t.walks(hikes.length)}>
              <AllFigures summary={totals} walked />
            </Card>
          </>
        ) : (
          <p className="text-muted-foreground">{t.nonePeriod}</p>
        )}
      </div>
      <ul>
        {hikes.map((hike) => (
          <li key={hike.id}>
            <SavedRow hike={hike} />
          </li>
        ))}
      </ul>
      {hikes.length > 1 && (
        <div className="p-edge">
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
        </div>
      )}
    </>
  );
}

export function Activities() {
  const { t } = useI18n();
  const activities = useLiveQuery(() => listSaved(true));
  return (
    <>
      <PanelHead title={t.activities} />
      {activities && <Statistics activities={activities} />}
    </>
  );
}
