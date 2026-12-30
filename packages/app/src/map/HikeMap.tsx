import { centerOf } from "@hikairn/engine";
import { FlatScene, Ground, Scene, sunAt } from "@hikairn/engine/scene";
import { hourOf, stepOf } from "@hikairn/forecast";
import { MapPin } from "lucide-react";
import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { addressIn, useI18n } from "../i18n.ts";
import { readLink } from "../data/link.ts";
import { askPhone } from "../data/phone.ts";
import { WEBCAMS } from "../data/webcams.ts";
import { groundSource } from "../data/workshop.ts";
import { loadRest } from "../loading.ts";
import { LEGAL } from "../site.ts";
import { useParts, useStore } from "../store.ts";
import { useHikes } from "../useHikes.ts";
import { useWalk } from "../useOuting.ts";
import { useTime } from "../useTime.ts";
import { useTheme } from "../theme.ts";
import { areaOf } from "./area.ts";
import { type Cells, clearance } from "./cells.ts";
import { contourTiles, createMap } from "./createMap.ts";
import { forecastOf } from "./forecast.ts";
import { ForecastControl } from "./ForecastControl.tsx";
import { lookOf } from "./looks.ts";
import "./map.css";
import { MapPointer } from "./MapPointer.tsx";
import { reducedMotion } from "./motion.ts";
import { collection, drawArrow, showOverlay, withOverlay } from "./overlay.ts";
import { PointPopup } from "./PointPopup.tsx";
import { receptionOf } from "./reception.ts";
import { ReceptionControl } from "./ReceptionControl.tsx";
import { Pin, PIN, RouteMarkers } from "./RouteMarkers.tsx";
import { Scale } from "./Scale.tsx";
import { createStyle } from "./style.ts";
import { legAt, type Target, targetAt } from "./targets.ts";
import { TiltControl } from "./TiltControl.tsx";
import { TimeControl } from "./TimeControl.tsx";
import { TrailLayer } from "./trails/TrailLayer.ts";
import { useLevel } from "./useLevel.ts";
import { useTrails } from "./useTrails.ts";
import { WebcamControl } from "./WebcamControl.tsx";

/** Space around a route, for the markers at its ends, in pixels. */
const AROUND = 24;
/** Holds what is drawn among the buttons of the map. */
const createBox = () => document.createElement("div");
/** Whether something points at the map before it touches it. A finger does not. */
const HOVERS = matchMedia("(hover: hover)").matches;
/** Closest that the map gets to show an area. */
const CLOSEST = 16;

export function HikeMap({ cells }: { cells: Cells }) {
  const { locale, t } = useI18n();
  const theme = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [tools, setTools] = useState<Pick<ReturnType<typeof createMap>, "follow" | "arrange"> | null>(null);
  const [{ ground, trails, relief, plane, shown }] = useState(() => {
    const { promise: shown, resolve } = Promise.withResolvers<void>();
    const ground = new Ground(groundSource);
    // The logo then leaves, here or in the phone app.
    ground.onShown = () => {
      document.querySelector(".opening")?.classList.add("leaving");
      askPhone({ type: "shown" });
      resolve();
    };
    return { ground, trails: new TrailLayer(ground), relief: new Scene(ground), plane: new FlatScene(ground), shown };
  });
  const [buttons, scale] = useMemo(() => [createBox(), createBox()], []);
  // The map then writes its own view in the address.
  const [sent] = useState(() => readLink(location.hash));
  const [touched, setTouched] = useState<Target | null>(sent && { ...sent, hikes: [] });
  const { basemap, reception, networks, webcams, forecast, layer, steep, stops, hikes, selection, focus, moment, outing, units } = useParts(
    "basemap", "reception", "networks", "webcams", "forecast", "layer", "steep", "stops", "hikes", "selection", "focus", "moment", "outing", "units",
  );
  const level = useLevel(map);
  const scene = level ? plane : relief;
  const layers = useEffectEvent(() => [[trails, "way"] as const, [scene, trails.id] as const]);
  const palette = basemap === "satellite" ? "satellite" : theme;
  const style = () => createStyle({ palette, locale, units, contourTiles: contourTiles(units), pitch: map?.getPitch() ?? 0, flat: level });

  const walking = !!useWalk();
  const click = useEffectEvent(({ target, lngLat, point, originalEvent }: MapMouseEvent) => {
    // A touch in a pocket must not change what is followed.
    if (walking || originalEvent.target !== target.getCanvas()) return;
    if (touched) return setTouched(null);
    const { addStop, openHike, legs, position } = useStore.getState();
    const hit = targetAt(target, point, trails, hikes ?? [], stops, position, locale) ?? { at: lngLat.toArray(), hikes: [] };
    if (stops.length) {
      const leg = hit.stop ? -1 : legAt(target, point, legs);
      return void addStop(hit.at, leg < 0 ? undefined : leg);
    }
    const others = hit.hikes.filter(({ id }) => id !== selection?.id);
    if (!hit.place && others.length === 1) openHike(others[0]);
    else setTouched({ ...hit, hikes: others });
  });

  useEffect(() => {
    const { map: instance, ...tools } = createMap({
      container: container.current!, tools: cells.tools.current!, credits: cells.credits.current!, style: withOverlay(style()), layers: () => layers(), buttons, scale,
      legal: `<a href="${addressIn(locale, LEGAL)}">${t.legal}</a>`, shown,
      onFound: (position) => useStore.setState({ position }), ...(sent && { center: sent.at, zoom: CLOSEST }),
    });
    const report = () => useStore.getState().moveTo(areaOf(instance), instance.getZoom());
    drawArrow(instance);
    instance.once("style.load", () => {
      setMap(instance);
      setTools(tools);
      report();
    });
    instance.once("idle", loadRest);
    instance.on("moveend", report);
    instance.on("click", click);
    return () => instance.remove();
  }, []);

  useEffect(() => {
    map?.setStyle(style(), { transformStyle: (previous, next) => withOverlay(next, previous) });
    // At once, as our layers for a mode cannot be drawn in the other one.
    tools?.arrange();
  }, [map, palette, locale, units, level]);
  // The colors of the forecast could not be read at night, so it comes in the usual light.
  const dark = useStore((state) => state.forecast && state.moment !== null && state.bounds !== null && sunAt(state.moment, centerOf(state.bounds)).altitude < 0);
  const light = dark ? null : moment;
  useEffect(() => ground.set(light, lookOf(palette, units)), [ground, light, palette, units]);
  useEffect(() => ground.setCover(reception ? receptionOf(networks) : null), [ground, reception, networks]);
  useEffect(() => showOverlay(map, "webcams", webcams ? WEBCAMS : collection()), [map, webcams]);
  const step = stepOf(layer, hourOf(useTime()));
  useEffect(() => ground.setForecast(forecast ? forecastOf(layer, step, steep) : null), [ground, forecast, layer, step, steep]);
  useTrails(map, trails);
  useHikes();
  useEffect(() => { if (outing) tools?.follow(); }, [tools, outing?.id]);

  useEffect(() => {
    if (map && focus) map.fitBounds(focus.bounds, { padding: clearance(map, cells, AROUND), maxZoom: CLOSEST, pitch: focus.above ? 0 : map.getPitch(), animate: !reducedMotion() });
  }, [map, focus]);

  return (
    <>
      <div className="absolute! inset-0 isolate" ref={container} />
      {createPortal(<><TiltControl /><TimeControl /><ForecastControl /><ReceptionControl /><WebcamControl /></>, buttons)}
      {map && createPortal(<Scale map={map} />, scale)}
      {map && <RouteMarkers map={map} />}
      {map && sent && <Pin map={map} at={sent.at}><button type="button" className={PIN} aria-label={t.sentPlace} title={t.sentPlace} onClick={() => setTouched({ ...sent, hikes: [] })}><span><MapPin /></span></button></Pin>}
      {map && !touched && HOVERS && <MapPointer map={map} trails={trails} />}
      {map && touched && <PointPopup key={touched.at.join()} map={map} cells={cells} target={touched} onClose={() => setTouched(null)} />}
    </>
  );
}
