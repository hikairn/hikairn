import { useLiveQuery } from "dexie-react-hooks";
import { ChartColumn, Heart } from "lucide-react";
import { listSaved } from "../data/database.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Choice } from "../ui/choice.tsx";
import { Activities } from "./Activities.tsx";
import { GpxImport } from "./GpxImport.tsx";
import { PanelHead } from "./PanelHead.tsx";
import { SavedRow } from "./SavedRow.tsx";

/** Hikes to be walked, the last ones first. */
function ToDo() {
  const { t } = useI18n();
  const hikes = useLiveQuery(() => listSaved(false));
  return (
    <>
      {hikes?.length === 0 && <p className="px-edge py-4 text-muted-foreground">{t.noneSaved}</p>}
      <ul>
        {hikes?.map((hike) => (
          <li key={hike.id}>
            <SavedRow hike={hike} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** The hikes of the user: those that they keep to walk them, and those that they walked. */
export function Saved() {
  const { t } = useI18n();
  const mine = useStore((state) => state.mine);
  return (
    <>
      <PanelHead
        title={t.saved}
        below={
          <Choice
            small
            label={t.saved}
            value={mine}
            onChange={(mine) => useStore.setState({ mine })}
            options={[
              [
                "toDo",
                <>
                  <Heart />
                  {t.toDo}
                </>,
              ],
              [
                "done",
                <>
                  <ChartColumn />
                  {t.done}
                </>,
              ],
            ]}
          />
        }
      >
        <GpxImport />
      </PanelHead>
      {mine === "toDo" ? <ToDo /> : <Activities />}
    </>
  );
}
