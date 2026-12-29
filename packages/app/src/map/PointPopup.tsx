import { Route } from "lucide-react";
import { type Map as MapLibre, Popup } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { rating } from "../data/rating.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { during } from "../loading.ts";
import { useParts } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { type Target, titleOf } from "./targets.ts";

/** How far a trail can be from the point that it describes, in metres. */
const BESIDE = 60;
/** Space for the bars and the buttons around the map, in pixels. */
const CLEAR = { top: 72, right: 72, bottom: 80, left: 24 };

/** What is known about a touched point, with the hikes that pass there and the option to start a route from it. */
export function PointPopup({ map, target: { at: point, place, hikes }, onClose }: { map: MapLibre; target: Target; onClose: () => void }) {
  const { t, format } = useI18n();
  const content = useMemo(() => document.createElement("div"), []);
  const [ground, setGround] = useState<{ altitude: number; slope: number } | null>();
  const [near, setNear] = useState<Awaited<ReturnType<typeof rating.snap>>>(null);
  const { addStop, openHike, point: show } = useParts("addStop", "openHike", "point");
  const title = place ? titleOf(place, t) : near?.name;
  const altitude = place?.altitude ?? ground?.altitude;
  /** A figure, once it is known. */
  const figure = (value?: string | null) => value ?? (ground === undefined ? <Skeleton className="ml-auto h-5 w-14" /> : t.unknown);

  useEffect(() => {
    const popup = new Popup({ closeOnClick: false, closeButton: false, maxWidth: "18rem", padding: CLEAR }).setLngLat(point).setDOMContent(content).addTo(map);
    // The bars would cover its end where the screen is short.
    const resized = new ResizeObserver(() => {
      const [box, { width, height }] = [content.getBoundingClientRect(), map.getContainer().getBoundingClientRect()];
      const missing = (start: number, end: number, least: number, most: number) => Math.min(start - least, 0) || Math.max(end - most, 0);
      const move = [missing(box.left, box.right, CLEAR.left, width - CLEAR.right), missing(box.top, box.bottom, CLEAR.top, height - CLEAR.bottom)] as [number, number];
      if (move.some(Boolean)) map.panBy(move);
    });
    resized.observe(content);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", escape);
    during(rating.measure(point)).then(setGround, () => setGround(null));
    during(rating.snap(point, BESIDE)).then(setNear, () => {});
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
        <dd>{figure(altitude === undefined ? null : format.metres(altitude))}</dd>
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
                  variant="ghost" className="h-auto w-full justify-start px-2 text-left whitespace-normal"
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
    </div>,
    content,
  );
}
