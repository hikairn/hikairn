import { cn } from "cn";
import { ExternalLink, Route } from "lucide-react";
import { type Map as MapLibre, Popup } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useBack } from "../back.ts";
import { rating } from "../data/rating.ts";
import { siteOf } from "../data/webcams.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { SendPlace } from "../SendPlace.tsx";
import { useParts } from "../store.ts";
import { Buttons } from "../ui/buttons.tsx";
import { Button, buttonVariants } from "../ui/button.tsx";
import { STAGE } from "../ui/popover.tsx";
import { useAnswer } from "../useAnswer.ts";
import { type Cells, clearance } from "./cells.ts";
import { Figure } from "./Figure.tsx";
import { LayerFigures } from "./LayerFigures.tsx";
import { type Target, titleOf } from "./targets.ts";

/**
 * What is known about a touched point, with the hikes that pass there and the option to start a
 * route from it.
 */
export function PointPopup({
  map,
  cells,
  target: { at: point, place, way = false, hikes, webcams = [], time },
  onClose,
}: {
  map: MapLibre;
  cells: Cells;
  target: Target;
  onClose: () => void;
}) {
  const { t, format } = useI18n();
  const content = useMemo(() => document.createElement("div"), []);
  const ground = useAnswer(() => rating.measure(point), [point]);
  const near = useAnswer(way && (() => rating.describeTrail(point)), [point, way]);
  const {
    route,
    addStop,
    openHike,
    point: show,
  } = useParts("route", "addStop", "openHike", "point");
  const title = time ? t.positionAt(format.when(time)) : place ? titleOf(place, t) : near?.name;
  const altitude = place?.altitude ?? (ground && ground.altitude);

  useBack(true, onClose);
  useEffect(() => {
    const { top, bottom } = clearance(map, cells);
    const { clientHeight } = map.getContainer();
    const middle = (top + clientHeight - bottom) / 2;
    // On the side with more room, for good. MapLibre would change it while the map makes room for
    // the rest.
    const anchor = map.project(point).y < middle ? "top" : "bottom";
    // MapLibre would put the keyboard on its first button, which then shows a frame that nobody
    // asked for.
    const popup = new Popup({
      focusAfterOpen: false,
      closeOnClick: false,
      closeButton: false,
      maxWidth: "var(--spacing-menu)",
      anchor,
    })
      .setLngLat(point)
      .setDOMContent(content)
      .addTo(map);
    const frame = popup.getElement();
    // The bars would cover its end where the screen is short.
    const resized = new ResizeObserver(() => {
      const { width, height, right } = map.getContainer().getBoundingClientRect();
      // It goes over the buttons beside the map, up to where they end.
      const side = right - document.getElementById(STAGE)!.getBoundingClientRect().right;
      const clear = { ...clearance(map, cells), right: side };
      frame.style.maxHeight = `${height - clear.top - clear.bottom}px`;
      const box = frame.getBoundingClientRect();
      const missing = (start: number, end: number, least: number, most: number) =>
        Math.min(start - least, 0) || Math.max(end - most, 0);
      const move = [
        missing(box.left, box.right, clear.left, width - clear.right),
        missing(box.top, box.bottom, clear.top, height - clear.bottom),
      ] as [number, number];
      if (move.some(Boolean)) map.panBy(move);
    });
    resized.observe(frame);
    resized.observe(map.getContainer());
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
        <Figure label={t.altitude}>
          {typeof altitude === "number" ? format.height(altitude) : altitude}
        </Figure>
        <Figure label={t.slope}>{ground && `${format.number(ground.slope)}°`}</Figure>
        <LayerFigures point={point} altitude={altitude} />
        {way && (
          <>
            <Figure label={t.grade}>{near && <Level scale="T" level={near.grade} />}</Figure>
            <Figure label={t.exposure}>
              {near && <Level scale="E" level={near.exposure} atLeast={near.atLeast} />}
            </Figure>
          </>
        )}
      </dl>
      {webcams.length > 0 && (
        <ul className="grid max-h-48 gap-2 overflow-y-auto">
          {webcams.map(({ name, url }) => (
            <li key={url}>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "w-full focus-visible:ring-inset",
                )}
              >
                <ExternalLink />
                <span className="grid min-w-0">
                  {name && name !== title && <span className="truncate">{name}</span>}
                  <span className="wrap-anywhere">{t.webcamOn(siteOf(url))}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {hikes.length > 0 && (
        <div className="grid gap-2 border-t pt-4">
          <h3 className="text-muted-foreground">{t.hikesHere}</h3>
          <ul className="-mx-2 max-h-48 overflow-y-auto">
            {hikes.map((hike) => (
              <li key={hike.id}>
                <Button
                  variant="ghost"
                  size="row"
                  onClick={() => {
                    openHike(hike);
                    onClose();
                  }}
                  onPointerEnter={() => show([hike])}
                  onPointerLeave={() => show(hikes)}
                >
                  {hike.name}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Buttons className="flex-col">
        <Button
          onClick={() => {
            addStop(point);
            onClose();
          }}
        >
          <Route />
          {route ? t.addHere : t.startHere}
        </Button>
        <SendPlace place={{ at: point, time }} name={title} altitude={altitude ?? undefined}>
          {t.send}
        </SendPlace>
      </Buttons>
    </div>,
    content,
  );
}
