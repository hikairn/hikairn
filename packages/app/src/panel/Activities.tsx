import { useLiveQuery } from "dexie-react-hooks";
import { Map as MapIcon } from "lucide-react";
import { amountOf, bestOf, MEASURES, type Measure } from "../data/activities.ts";
import { listSaved } from "../data/database.ts";
import type { Saved } from "../data/saved.ts";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Bars } from "../ui/bars.tsx";
import { Button } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { Card } from "./Card.tsx";
import { AllFigures } from "./Figures.tsx";
import { PanelHead } from "./PanelHead.tsx";
import { PeriodChoice, usePeriod } from "./Period.tsx";
import { SavedRow } from "./SavedRow.tsx";

/** A month, a year or everything, with its sums, its best walks and the walks themselves. */
function Statistics({ activities }: { activities: Saved[] }) {
  const { t, format } = useI18n();
  const { log, setLog } = useParts("log", "setLog");
  const { span, measure } = log;
  const { from, to, hikes, totals, parts } = usePeriod(activities);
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
    <div className="mx-auto max-w-4xl md:grid md:grid-cols-2 md:items-start">
      <div className="grid gap-4 px-edge py-4 max-md:border-b">
        <PeriodChoice activities={activities} from={from} to={to} />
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
            bars={parts.map((part) => ({
              value: part.totals[measure],
              mark: format.brief(part.from, inner),
              label: `${format.moment(part.from, inner)}: ${write[measure](part.totals[measure])}`,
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
      {!hikes.length && <p className="px-edge py-4 text-muted-foreground">{t.nonePeriod}</p>}
      <ul className="empty:hidden">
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
  const { setLog } = useStore.getState();
  return (
    <section
      aria-label={t.activities}
      className="absolute inset-0 z-1 overflow-y-auto bg-background"
    >
      <PanelHead title={t.activities}>
        {!!activities?.length && (
          <Button variant="outline" size="small" onClick={() => setLog({ onMap: true })}>
            <MapIcon />
            {t.showOnMap}
          </Button>
        )}
      </PanelHead>
      {activities && <Statistics activities={activities} />}
    </section>
  );
}
