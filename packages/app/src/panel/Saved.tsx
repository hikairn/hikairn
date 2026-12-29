import { useLiveQuery } from "dexie-react-hooks";
import { Footprints } from "lucide-react";
import { type Saved as Hike, saved } from "../data/saved.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { GpxImport } from "./GpxImport.tsx";
import { HikeRow } from "./HikeRow.tsx";
import { ListHead } from "./ListHead.tsx";

function SavedRow({ hike }: { hike: Hike }) {
  const { t } = useI18n();
  return (
    <HikeRow
      walk={{ ...hike.summary, level: hike.summary.grade }} onClick={() => useStore.getState().openSaved(hike)}
      heading={<>{hike.outing && <Footprints role="img" aria-label={t.walked} className="mr-1.5 inline size-4 align-[-2px] text-muted-foreground" />}{hike.name}</>}
    />
  );
}

/** Hikes kept on this device, the last ones first. */
export function Saved() {
  const { t } = useI18n();
  const hikes = useLiveQuery(() => saved.orderBy("made").reverse().toArray());
  return (
    <>
      <ListHead title={t.saved}><GpxImport /></ListHead>
      {hikes?.length === 0 && <p className="px-edge py-4 text-muted-foreground">{t.noneSaved}</p>}
      <ul>{hikes?.map((hike) => <li key={hike.id}><SavedRow hike={hike} /></li>)}</ul>
    </>
  );
}
