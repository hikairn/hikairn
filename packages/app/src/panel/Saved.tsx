import { useLiveQuery } from "dexie-react-hooks";
import { Footprints } from "lucide-react";
import { type Saved as Hike, saved } from "../data/saved.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { useStore } from "../store.ts";
import { Figures } from "./Figures.tsx";
import { GpxImport } from "./GpxImport.tsx";
import { ListHead } from "./ListHead.tsx";
import { ROW } from "./row.ts";

function SavedRow({ hike }: { hike: Hike }) {
  const { t } = useI18n();
  const { grade, estimated } = hike.summary;
  return (
    <button className={ROW} onClick={() => useStore.getState().openSaved(hike)}>
      <span className="flex items-start justify-between gap-3">
        <span className="font-semibold wrap-anywhere">{hike.outing && <Footprints role="img" aria-label={t.walked} className="mr-1.5 inline size-4 align-[-2px] text-muted-foreground" />}{hike.name}</span>
        <Level scale="T" level={grade} prefix={estimated ? "≥ " : ""} />
      </span>
      <span className="text-xs text-muted-foreground"><Figures summary={hike.summary} /></span>
    </button>
  );
}

/** Hikes kept on this device, the last ones first. */
export function Saved() {
  const { t } = useI18n();
  const hikes = useLiveQuery(() => saved.orderBy("made").reverse().toArray());
  return (
    <>
      <ListHead title={t.saved}><GpxImport /></ListHead>
      {hikes?.length === 0 && <p className="px-4 py-3 text-muted-foreground">{t.noneSaved}</p>}
      <ul>{hikes?.map((hike) => <li key={hike.id}><SavedRow hike={hike} /></li>)}</ul>
    </>
  );
}
