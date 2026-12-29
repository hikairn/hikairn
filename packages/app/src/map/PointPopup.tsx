import { exposureAt, type LonLat } from "@rando/engine";
import { Route } from "lucide-react";
import { type Map as MapLibre, Popup } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { rating } from "../data/rating.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import type { Hike } from "../data/hikes.ts";
import { around, useParts } from "../store.ts";
import { Button } from "../ui/button.tsx";

/** What is known about a touched point, with the hikes that pass there and the option to start a route from it. */
export function PointPopup({ map, point, hikes, onClose }: { map: MapLibre; point: LonLat; hikes: Hike[]; onClose: () => void }) {
  const { t, format } = useI18n();
  const content = useMemo(() => document.createElement("div"), []);
  const [ground, setGround] = useState<{ altitude: number; slope: number } | null>(null);
  const { index, rate, addStop, openHike, point: show } = useParts("index", "rate", "addStop", "openHike", "point");
  const near = index?.nearest(point, 60);

  useEffect(() => {
    const popup = new Popup({ closeButton: false, maxWidth: "18rem" }).setLngLat(point).setDOMContent(content).addTo(map);
    popup.on("close", onClose);
    rating.measure(point).then(setGround, () => {});
    rate(around(point));
    show(hikes);
    return () => {
      show([]);
      popup.off("close", onClose);
      popup.remove();
    };
  }, []);

  const segment = near && Math.min(near.index, near.trail.grade.length - 1);
  return createPortal(
    <div className="grid gap-3">
      {near?.trail.name && <strong className="text-base font-semibold">{near.trail.name}</strong>}
      <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 [&_dd]:text-right [&_dd]:font-semibold [&_dt]:text-muted-foreground">
        <dt>{t.altitude}</dt>
        <dd>{ground ? format.metres(ground.altitude) : t.unknown}</dd>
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
