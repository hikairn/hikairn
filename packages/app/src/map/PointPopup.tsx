import { Route } from "lucide-react";
import { type Map as MapLibre, Popup } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useBack } from "../back.ts";
import { rating } from "../data/rating.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { SendPlace } from "../panel/SendPlace.tsx";
import { useParts } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { useAnswer } from "../useAnswer.ts";
import { type Cells, clearance } from "./cells.ts";
import { type Target, titleOf } from "./targets.ts";

/** How far a trail can be from the point that it describes, in meters. */
const BESIDE = 60;

/** What is known about a touched point, with the hikes that pass there and the option to start a route from it. */
export function PointPopup({ map, cells, target: { at: point, place, hikes, time }, onClose }: { map: MapLibre; cells: Cells; target: Target; onClose: () => void }) {
  const { t, format } = useI18n();
  const content = useMemo(() => document.createElement("div"), []);
  const ground = useAnswer(() => rating.measure(point), [point]);
  const near = useAnswer(() => rating.describeTrail(point, BESIDE), [point]);
  const { addStop, openHike, point: show } = useParts("addStop", "openHike", "point");
  const title = time ? t.positionAt(format.when(time)) : place ? titleOf(place, t) : near?.name;
  const altitude = place?.altitude ?? ground?.altitude;
  /** A figure, once it is known. */
  const figure = (value?: string | null) => value ?? (ground === undefined ? <Skeleton className="ml-auto h-5 w-14" /> : t.unknown);

  useBack(true, onClose);
  useEffect(() => {
    const popup = new Popup({ closeOnClick: false, closeButton: false, maxWidth: "18rem", padding: clearance(map, cells) }).setLngLat(point).setDOMContent(content).addTo(map);
    // The bars would cover its end where the screen is short.
    const resized = new ResizeObserver(() => {
      const clear = clearance(map, cells);
      const [box, { width, height }] = [content.getBoundingClientRect(), map.getContainer().getBoundingClientRect()];
      const missing = (start: number, end: number, least: number, most: number) => Math.min(start - least, 0) || Math.max(end - most, 0);
      const move = [missing(box.left, box.right, clear.left, width - clear.right), missing(box.top, box.bottom, clear.top, height - clear.bottom)] as [number, number];
      if (move.some(Boolean)) map.panBy(move);
    });
    resized.observe(content);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", escape);
    show(hikes);
    return () => {
      show([]);
      document.removeEventListener("keydown", escape);
      resized.disconnect();
      popup.remove();
    };
  }, []);

  return createPortal(
    <div className="grid gap-4">
      {title && <strong className="text-base font-semibold">{title}</strong>}
      <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 [&_dd]:text-right [&_dd]:font-semibold [&_dt]:text-muted-foreground">
        <dt>{t.altitude}</dt>
        <dd>{figure(altitude === undefined ? null : format.height(altitude))}</dd>
        <dt>{t.slope}</dt>
        <dd>{figure(ground && `${format.number(ground.slope)}°`)}</dd>
        {near && (
          <>
            <dt>{t.grade}</dt>
            <dd><Level scale="T" level={near.grade} atLeast={near.estimated} /></dd>
            <dt>{t.exposure}</dt>
            <dd><Level scale="E" level={near.exposure} atLeast={near.atLeast} /></dd>
          </>
        )}
      </dl>
      {hikes.length > 0 && (
        <div className="grid gap-2 border-t pt-4">
          <h3 className="text-muted-foreground">{t.hikesHere}</h3>
          <ul className="-mx-2 max-h-48 overflow-y-auto [scrollbar-width:thin]">
            {hikes.map((hike) => (
              <li key={hike.id}>
                <Button
                  variant="ghost" size="row"
                  onClick={() => { openHike(hike); onClose(); }} onPointerEnter={() => show([hike])} onPointerLeave={() => show(hikes)}
                >
                  {hike.name}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button onClick={() => { addStop(point); onClose(); }}><Route />{t.startHere}</Button>
      <SendPlace place={{ at: point, time }} name={title} altitude={altitude}>{t.send}</SendPlace>
    </div>,
    content,
  );
}
