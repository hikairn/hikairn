import { exposureAt } from "@rando/engine";
import { Route } from "lucide-react";
import { type Map as MapLibre, Popup } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { rating } from "../data/rating.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { around, useParts } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { type Target, titleOf } from "./targets.ts";

/** Space for the bars and the buttons around the map, in pixels. */
const CLEAR = { top: 72, right: 72, bottom: 80, left: 24 };

/** What is known about a touched point, with the hikes that pass there and the option to start a route from it. */
export function PointPopup({ map, target: { at: point, place, hikes }, onClose }: { map: MapLibre; target: Target; onClose: () => void }) {
  const { t, format } = useI18n();
  const content = useMemo(() => document.createElement("div"), []);
  const [ground, setGround] = useState<{ altitude: number; slope: number } | null>(null);
  const { index, rate, addStop, openHike, point: show } = useParts("index", "rate", "addStop", "openHike", "point");
  const near = index?.nearest(point, 60);
  const title = place ? titleOf(place, t) : near?.trail.name;
  const altitude = place?.altitude ?? ground?.altitude;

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
    rating.measure(point).then(setGround, () => {});
    rate(around(point));
    show(hikes);
    return () => {
      show([]);
      document.removeEventListener("keydown", escape);
      resized.disconnect();
      popup.remove();
    };
  }, []);

  const segment = near && Math.min(near.index, near.trail.grade.length - 1);
  return createPortal(
    <div className="grid gap-3">
      {title && <strong className="text-base font-semibold">{title}</strong>}
      <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 [&_dd]:text-right [&_dd]:font-semibold [&_dt]:text-muted-foreground">
        <dt>{t.altitude}</dt>
        <dd>{altitude === undefined ? t.unknown : format.metres(altitude)}</dd>
        <dt>{t.slope}</dt>
        <dd>{ground ? `${format.number(ground.slope)}°` : t.unknown}</dd>
        {near && (
          <>
            <dt>{t.grade}</dt>
            <dd><Level scale="T" level={+near.trail.grade[segment!]} prefix={near.trail.source[segment!] === "e" ? "≥ " : ""} /></dd>
            <dt>{t.exposure}</dt>
            <dd><Level scale="E" level={exposureAt(near.trail, segment!)} prefix={near.trail.coarse[segment!] === "1" && exposureAt(near.trail, segment!) !== null ? "≥ " : ""} /></dd>
          </>
        )}
      </dl>
      {hikes.length > 0 && (
        <div className="grid gap-1 border-t pt-3">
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
