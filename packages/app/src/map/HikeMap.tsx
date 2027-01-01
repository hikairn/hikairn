import { FlatScene, Ground, Scene } from "@hikairn/engine/scene";
import { MapPin } from "lucide-react";
import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { boundsOf } from "@hikairn/engine";
import { isPanelOpen } from "../back.ts";
import { isSign } from "../colors.ts";
import { createPortal } from "react-dom";
import { addressIn, useI18n } from "../i18n.ts";
import { readHikeLink, readLink } from "../data/link.ts";
import { linesOf, unpack } from "../data/trace.ts";
import { askPhone } from "../data/phone.ts";
import { OWN, WEBCAMS } from "../data/sources.ts";
import { groundSource } from "../data/workshop.ts";
import { loadRest } from "../loading.ts";
import { LEGAL } from "../site.ts";
import { isPlanning } from "../planning.ts";
import { useParts, useStore } from "../store.ts";
import { useWalk } from "../useOuting.ts";
import { useStep } from "../useStep.ts";
import { areaOf } from "./area.ts";
import { BLOCK, type Cells, clearance } from "./cells.ts";
import { ControlIcons } from "./ControlIcons.tsx";
import { contourTiles, createMap } from "./createMap.ts";
import { forecastOf } from "./forecast.ts";
import { ForecastControl } from "./ForecastControl.tsx";
import { lookOf } from "./looks.ts";
import "./map.css";
import { MapPointer } from "./MapPointer.tsx";
import { collection, showOverlay, withOverlay } from "./overlay.ts";
import { PointPopup } from "./PointPopup.tsx";
import { receptionOf } from "./reception.ts";
import { ReceptionControl } from "./ReceptionControl.tsx";
import { Pin, PIN, RouteMarkers } from "./RouteMarkers.tsx";
import { Scale } from "./Scale.tsx";
import { parksOf } from "./parks.ts";
import { createStyle, drawIcons } from "./style/index.ts";
import { lineAt, walkAt, type Target, targetAt } from "./targets.ts";
import { TimeControl } from "./TimeControl.tsx";
import { TrailLayer } from "./trails/TrailLayer.ts";
import { useLevel } from "./useLevel.ts";
import { usePalette } from "./usePalette.ts";
import { useTrails } from "./useTrails.ts";

/** Space around a route, for the markers at its ends, in pixels. */
const AROUND = 24;
/** Holds what is drawn among the buttons of the map. */
const createBox = (className = "") => Object.assign(document.createElement("div"), { className });
/** Whether something points at the map before it touches it, which a finger cannot do. */
const HOVERS = matchMedia("(hover: hover)").matches;
/** Places of the colors laid on the ground, from the first one to the one above. */
const [PARKS, RECEPTION] = [0, 1];
/** How long a panel keeps its height before what the map shows is told again, in milliseconds. */
const SETTLED = 100;
/** Closest that the map gets to show an area. */
const CLOSEST = 16;

/**
 * The map and all that shows on it. It is made again, by `onRestored`, when the graphics card has
 * forgotten everything, as phones ask it to in the background.
 */
export function HikeMap({ cells, onRestored }: { cells: Cells; onRestored: () => void }) {
  const { locale, t } = useI18n();
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [tools, setTools] = useState<Pick<
    ReturnType<typeof createMap>,
    "follow" | "arrange"
  > | null>(null);
  const [{ ground, trails, relief, plane, shown }] = useState(() => {
    const { promise: shown, resolve } = Promise.withResolvers<void>();
    const ground = new Ground(groundSource);
    // The logo then leaves, here or in the phone app.
    ground.onShown = () => {
      document.querySelector(".opening")?.classList.add("leaving");
      askPhone({ type: "shown" });
      resolve();
    };
    return {
      ground,
      trails: new TrailLayer(ground),
      relief: new Scene(ground),
      plane: new FlatScene(ground),
      shown,
    };
  });
  const [buttons, scale] = useMemo(() => [createBox(BLOCK), createBox()], []);
  // The map then writes its own view in the address.
  const [sent] = useState(() => readLink(location.hash));
  const [linked] = useState(() => readHikeLink(location.hash));
  const [touched, setTouched] = useState<Target | null>(sent && { ...sent, hikes: [] });
  const { painted, networks, hidden, layer, steep, list, selection, focus, moment, outing, units } =
    useParts(
      "painted",
      "networks",
      "hidden",
      "layer",
      "steep",
      "list",
      "selection",
      "focus",
      "moment",
      "outing",
      "units",
    );
  const level = useLevel(map);
  const scene = level ? plane : relief;
  const layers = useEffectEvent(() => [[trails, "way"] as const, [scene, trails.id] as const]);
  const palette = usePalette();
  const signs = hidden.filter(isSign);
  const style = () =>
    createStyle({
      palette,
      locale,
      units,
      contourTiles: contourTiles(units),
      pitch: map?.getPitch() ?? 0,
      flat: level,
      hidden: signs,
    });

  const walking = !!useWalk();
  /** Whether the touch that starts closes a panel, which is then all that it does. */
  const closing = useRef(false);
  const click = useEffectEvent(({ target, lngLat, point, originalEvent }: MapMouseEvent) => {
    // A touch in a pocket must not change what is followed.
    if (walking || closing.current || originalEvent.target !== target.getCanvas()) return;
    if (touched) return setTouched(null);
    const state = useStore.getState();
    const { addStop, route } = state;
    const planning = isPlanning(state);
    const walk = walkAt(target, point, state.walks);
    if (walk) return void state.openSaved(walk);
    const hit = targetAt(target, point, trails, state, locale) ?? {
      at: lngLat.toArray(),
      hikes: [],
    };
    if (planning) {
      const legs = route?.legs.map((leg) => leg?.points ?? []) ?? [];
      const leg = hit.stop ? -1 : lineAt(target, point, legs);
      return void addStop(hit.at, leg < 0 ? undefined : leg);
    }
    setTouched({ ...hit, hikes: hit.hikes.filter(({ id }) => id !== selection?.id) });
  });

  useEffect(() => {
    const { map: instance, ...tools } = createMap({
      container: container.current!,
      tools: cells.tools.current!,
      credits: cells.credits.current!,
      clearance: (map) => clearance(map, cells),
      style: withOverlay(style()),
      layers: () => layers(),
      buttons,
      scale,
      help: {
        "Map.Title": t.map,
        "NavigationControl.ZoomIn": t.zoomIn,
        "NavigationControl.ZoomOut": t.zoomOut,
        "NavigationControl.ResetBearing": t.northUp,
        "GeolocateControl.FindMyLocation": t.findMe,
        "GeolocateControl.LocationNotAvailable": t.findMe,
        "AttributionControl.ToggleAttribution": t.sources,
      },
      legal: `<a href="${addressIn(locale, LEGAL)}">${t.legal}</a>`,
      shown,
      onFound: (position) => useStore.setState({ position }),
      // Straight to what a link shows, instead of flying there from the whole Earth.
      start: sent
        ? { center: sent.at, zoom: CLOSEST }
        : linked && linked !== "damaged"
          ? { bounds: boundsOf(linesOf(unpack(linked.trace)).flat()) }
          : null,
    });
    drawIcons(instance);
    instance.once("style.load", () => {
      setMap(instance);
      setTools(tools);
      if (linked === "damaged") useStore.setState({ notice: "linkFailed" });
      else if (linked) useStore.getState().openTrace(linked.name, linked.trace);
    });
    instance.once("idle", loadRest);
    instance.on("click", click);
    instance.on("webglcontextrestored", onRestored);
    return () => {
      // MapLibre takes its view out of the address, where the next map looks for it.
      const { href } = location;
      instance.remove();
      history.replaceState(history.state, "", href);
    };
  }, []);

  useEffect(() => {
    map?.setStyle(style(), { transformStyle: (previous, next) => withOverlay(next, previous) });
    // At once, as our layers for a mode cannot be drawn in the other one.
    tools?.arrange();
  }, [map, palette, locale, units, level, signs.join()]);
  useEffect(() => ground.set(moment, lookOf(palette, units)), [ground, moment, palette, units]);
  const [parks, webcams] = ["park", "webcam"].map((name) => !hidden.includes(name));
  useEffect(
    () => ground.setCover(PARKS, parks ? parksOf(palette) : null),
    [ground, palette, parks],
  );
  useEffect(
    () => ground.setCover(RECEPTION, painted === "reception" ? receptionOf(networks) : null),
    [ground, painted, networks],
  );
  useEffect(
    () => showOverlay(map, "webcams", webcams ? OWN.webcams + WEBCAMS : collection()),
    [map, webcams],
  );
  const step = useStep(layer);
  useEffect(
    () => ground.setForecast(painted === "forecast" ? forecastOf(layer, step, steep) : null),
    [ground, painted, layer, step, steep],
  );
  useTrails(map, trails);
  useEffect(() => {
    if (outing) tools?.follow();
  }, [tools, outing?.id]);

  useEffect(() => {
    if (!map) return;
    const report = () =>
      useStore.getState().moveTo(areaOf(map, clearance(map, cells)), map.getZoom());
    report();
    let settling: ReturnType<typeof setTimeout>;
    const watch = new ResizeObserver(() => {
      clearTimeout(settling);
      settling = setTimeout(report, SETTLED);
    });
    for (const cell of [cells.view.current, cells.panel.current!.lastElementChild])
      if (cell) watch.observe(cell);
    map.on("moveend", report);
    return () => {
      clearTimeout(settling);
      watch.disconnect();
      map.off("moveend", report);
    };
  }, [map, list, selection]);

  useEffect(() => {
    if (!map || !focus) return;
    if ("zoom" in focus) map.easeTo({ zoom: focus.zoom });
    else
      map.fitBounds(focus.bounds, {
        padding: clearance(map, cells, AROUND),
        // The padding already moves it out of what is covered.
        offset: [0, 0],
        maxZoom: CLOSEST,
        pitch: focus.above ? 0 : map.getPitch(),
      });
    // Once is enough, or a map that is made again would go back there.
    useStore.setState({ focus: null });
  }, [map, focus]);

  return (
    <>
      <div
        className="absolute! inset-0 isolate"
        ref={container}
        onPointerDownCapture={() => {
          closing.current = isPanelOpen();
        }}
      />
      {createPortal(
        <>
          <TimeControl />
          <ForecastControl />
          <ReceptionControl />
        </>,
        buttons,
      )}
      {map && createPortal(<Scale map={map} />, scale)}
      {map && <ControlIcons tools={cells.tools} />}
      {map && <RouteMarkers map={map} />}
      {map && sent && (
        <Pin map={map} at={sent.at}>
          <button
            type="button"
            className={PIN}
            aria-label={t.sentPlace}
            title={t.sentPlace}
            onClick={() => setTouched({ ...sent, hikes: [] })}
          >
            <span>
              <MapPin />
            </span>
          </button>
        </Pin>
      )}
      {map && !touched && HOVERS && <MapPointer map={map} trails={trails} />}
      {map && touched && (
        <PointPopup
          key={touched.at.join()}
          map={map}
          cells={cells}
          target={touched}
          onClose={() => setTouched(null)}
        />
      )}
    </>
  );
}
