import { Waypoints } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { Card } from "./Card.tsx";
import { Details, WaitingAnswer, WaitingRatings } from "./Details.tsx";
import { KeepButtons } from "./KeepButtons.tsx";
import { PanelHead } from "./PanelHead.tsx";
import { Name } from "./Name.tsx";

/** A hike under its name. The rest comes as it is worked out. */
export function Result() {
  const { t } = useI18n();
  const hike = useStore((state) => state.selection);
  if (!hike) return null;
  const { saved, track, rough, needs, stops, name = t.route } = hike;
  const { close, editRoute } = useStore.getState();
  return (
    <>
      <PanelHead
        title={
          <span className="block text-xl text-balance">
            <Name saved={saved}>{name}</Name>
          </span>
        }
        below={<KeepButtons {...hike} name={name} />}
        onClose={close}
      />
      <div className="grid gap-4 p-edge">
        {stops && (
          <Button variant="secondary" onClick={editRoute}>
            <Waypoints />
            {t.editRoute}
          </Button>
        )}
        {track ? (
          <Details name={name} track={track} rough={!!rough} needs={needs} />
        ) : (
          <>
            <WaitingAnswer />
            <Card>
              <div className="grid grid-cols-3 gap-3">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            </Card>
            <Card title={t.profile}>
              <Skeleton className="h-24" />
            </Card>
            <WaitingRatings />
          </>
        )}
      </div>
    </>
  );
}
