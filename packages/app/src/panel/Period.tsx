import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { type Period, statisticsOf } from "../data/activities.ts";
import type { Saved } from "../data/saved.ts";
import { useI18n } from "../i18n.ts";
import { useParts } from "../store.ts";
import { IconButton } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";

/** What was walked in the month, the year or all the time that is looked at. */
export function usePeriod(activities: Saved[]) {
  const { span, at } = useParts("log").log;
  // Everything always goes on until now, wherever one was looking.
  const chosen = span === "all" ? null : at;
  return useMemo(
    () => statisticsOf(activities, span, chosen ?? Date.now()),
    [activities, span, chosen],
  );
}

/** Chooses it, for the statistics and for the map. */
export function PeriodChoice({ activities, from, to }: Period & { activities: Saved[] }) {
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
