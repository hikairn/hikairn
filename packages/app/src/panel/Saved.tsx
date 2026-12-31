import { useLiveQuery } from "dexie-react-hooks";
import { listSaved } from "../data/database.ts";
import { useI18n } from "../i18n.ts";
import { GpxImport } from "./GpxImport.tsx";
import { PanelHead } from "./PanelHead.tsx";
import { SavedRow } from "./SavedRow.tsx";

/** Hikes kept on this device to be walked, the last ones first. */
export function Saved() {
  const { t } = useI18n();
  const hikes = useLiveQuery(() => listSaved(false));
  return (
    <>
      <PanelHead title={t.saved}>
        <GpxImport />
      </PanelHead>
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
