import { useLiveQuery } from "dexie-react-hooks";
import { saved } from "../data/saved.ts";
import { useI18n } from "../i18n.ts";
import { useParts } from "../store.ts";
import { Choice } from "../ui/choice.tsx";
import { Activities } from "./Activities.tsx";
import { GpxImport } from "./GpxImport.tsx";
import { ListHead } from "./ListHead.tsx";
import { SavedRow } from "./SavedRow.tsx";

/** What is kept on this device, the last ones first: the hikes to do, or those that were walked. */
export function Saved() {
  const { t } = useI18n();
  const { log, setLog } = useParts("log", "setLog");
  const hikes = useLiveQuery(() => saved.orderBy("made").reverse().toArray());
  const kept = hikes?.filter(({ outing }) => !outing);
  return (
    <>
      <ListHead title={t.saved}><GpxImport /></ListHead>
      <div className="px-edge pt-4">
        <Choice label={t.saved} value={log.part} onChange={(part) => setLog({ part })} options={[["kept", t.kept], ["walked", t.activities]]} />
      </div>
      {log.part === "walked" ? hikes && <Activities activities={hikes.filter(({ outing }) => outing)} /> : (
        <>
          {kept?.length === 0 && <p className="px-edge py-4 text-muted-foreground">{t.noneSaved}</p>}
          <ul>{kept?.map((hike) => <li key={hike.id}><SavedRow hike={hike} /></li>)}</ul>
        </>
      )}
    </>
  );
}
