import { boundsOf } from "@hikairn/engine";
import { useLiveQuery } from "dexie-react-hooks";
import { ChartColumn } from "lucide-react";
import { useEffect } from "react";
import { listSaved } from "../data/database.ts";
import type { Saved } from "../data/saved.ts";
import { workshop } from "../data/workshop.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { IconButton } from "../ui/button.tsx";
import { useAnswer } from "../useAnswer.ts";
import { PanelHead } from "./PanelHead.tsx";
import { PeriodChoice, usePeriod } from "./Period.tsx";
import { SavedRow } from "./SavedRow.tsx";

/** All that was walked in a period, together on the map and beside it. */
function Period({ activities }: { activities: Saved[] }) {
  const { t } = useI18n();
  const { from, to, hikes } = usePeriod(activities);
  const walks = useAnswer(
    () => workshop.outline(hikes.map(({ trace }) => trace)),
    [hikes.map(({ id, changed }) => `${id}/${changed}`).join()],
  );
  useEffect(() => {
    if (!walks) return;
    useStore.setState({
      walks,
      ...(walks.length && { focus: { bounds: boundsOf(walks.flat(2)), above: true } }),
    });
    return () => void useStore.setState({ walks: [] });
  }, [walks]);
  return (
    <>
      <div className="grid gap-4 border-b p-edge">
        <PeriodChoice activities={activities} from={from} to={to} />
      </div>
      {!hikes.length && <p className="px-edge py-4 text-muted-foreground">{t.nonePeriod}</p>}
      <ul>
        {hikes.map((hike) => (
          <li key={hike.id}>
            <SavedRow hike={hike} />
          </li>
        ))}
      </ul>
    </>
  );
}

export function Walks() {
  const { t } = useI18n();
  const activities = useLiveQuery(() => listSaved(true));
  return (
    <>
      <PanelHead title={t.activities}>
        <IconButton
          label={t.statistics}
          onClick={() => useStore.getState().setLog({ onMap: false })}
        >
          <ChartColumn />
        </IconButton>
      </PanelHead>
      {activities && <Period activities={activities} />}
    </>
  );
}
