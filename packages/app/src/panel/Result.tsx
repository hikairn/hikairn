import { Waypoints, X } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { type Selection, useStore } from "../store.ts";
import { Button, IconButton } from "../ui/button.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { Card } from "./Card.tsx";
import { Details, WaitingAnswer, WaitingRatings } from "./Details.tsx";
import { KeepButtons } from "./KeepButtons.tsx";
import { Name } from "./Name.tsx";

/** A hike under its name. The rest comes as it is worked out. */
export function Result(hike: Selection) {
  const { t } = useI18n();
  const { saved, track, rough, needs, stops, name = t.route } = hike;
  const { close, editRoute } = useStore.getState();
  return (
    <div className="grid gap-4 p-edge max-md:pt-2">
      <div data-head className="-mt-1.5 -mr-2 -mb-2 flex items-start gap-1 pb-2">
        <h2 className="mr-auto min-w-0 flex-1 pt-1.5 text-xl font-semibold text-balance wrap-anywhere"><Name saved={saved}>{name}</Name></h2>
        <KeepButtons {...hike} name={name} />
        <IconButton label={t.close} onClick={close}><X /></IconButton>
      </div>
      {stops && <Button variant="secondary" onClick={editRoute}><Waypoints />{t.editRoute}</Button>}
      {track ? <Details name={name} track={track} rough={!!rough} needs={needs} /> : (
        <>
          <WaitingAnswer />
          <Card><div className="grid grid-cols-3 gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div></Card>
          <Card title={t.profile}><Skeleton className="h-24" /></Card>
          <WaitingRatings />
        </>
      )}
    </div>
  );
}
