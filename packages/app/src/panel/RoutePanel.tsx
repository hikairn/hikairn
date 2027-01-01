import { isSame, summarize } from "@hikairn/engine";
import { ArrowLeftRight, LocateFixed, Repeat, Trash2, Undo2 } from "lucide-react";
import { useMemo } from "react";
import { useI18n } from "../i18n.ts";
import { useParts } from "../store.ts";
import { Button, IconButton } from "../ui/button.tsx";
import { Details } from "./Details.tsx";
import { Figures } from "./Figures.tsx";
import { KeepButtons } from "./KeepButtons.tsx";
import { PanelHead } from "./PanelHead.tsx";
import { Name } from "./Name.tsx";
import { Stops } from "./Stops.tsx";

/**
 * The route being made. As long as it is open, each touch on the map adds a stop. Its head tells
 * enough for phones, where the map needs the room.
 */
export function RoutePanel() {
  const { t } = useI18n();
  const { route, past, position, undo, clearRoute, addStop, setStops } = useParts(
    "route",
    "past",
    "position",
    "undo",
    "clearRoute",
    "addStop",
    "setStops",
  );
  const { stops = [], track, needs, saved } = route ?? {};
  const name = route?.name ?? t.route;
  const summary = useMemo(() => track && summarize(track), [track]);
  const open = stops.length > 1 && !isSame(stops[0], stops.at(-1)!);
  return (
    <>
      <PanelHead
        title={saved ? <Name saved={saved}>{name}</Name> : t.itinerary}
        below={
          route && summary ? (
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <Figures summary={summary} />
              <KeepButtons {...route} name={name} />
            </div>
          ) : (
            <p className="text-muted-foreground">{stops.length ? t.nextStop : t.firstStop}</p>
          )
        }
      >
        <IconButton lively label={t.undo} disabled={!past.length} onClick={undo}>
          <Undo2 />
        </IconButton>
        {route && (
          <IconButton label={t.clear} onClick={clearRoute}>
            <Trash2 />
          </IconButton>
        )}
      </PanelHead>
      <div className="grid gap-4 p-edge empty:hidden">
        {!route && position && (
          <Button onClick={() => addStop(position.at)}>
            <LocateFixed />
            {t.fromPosition}
          </Button>
        )}
        {route && (
          <div className="grid gap-1">
            <Stops {...route} />
            <p className="caption">{t.moveStop}</p>
          </div>
        )}
        {open && (
          <div className="flex flex-wrap gap-2">
            <Button
              lively
              variant="secondary"
              className="flex-1"
              onClick={() => setStops([...stops, stops[0]])}
            >
              <Repeat />
              {t.closeLoop}
            </Button>
            <Button
              lively
              variant="secondary"
              className="flex-1"
              onClick={() => setStops([...stops, ...stops.slice(0, -1).reverse()])}
            >
              <ArrowLeftRight />
              {t.sameWayBack}
            </Button>
          </div>
        )}
        {track && <Details name={name} track={track} rough={false} needs={needs} />}
      </div>
    </>
  );
}
