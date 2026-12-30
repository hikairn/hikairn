import { FlatScene, Ground, Scene } from "@hikairn/engine/scene";
import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n.ts";
import { groundSource } from "../data/ground.ts";
import { useParts, useStore } from "../store.ts";
import { useHikes } from "../useHikes.ts";
import { useWalk } from "../useOuting.ts";
import { useTheme } from "../theme.ts";
import { areaOf } from "./area.ts";
import { contourTiles, createMap } from "./createMap.ts";
import { lookOf } from "./looks.ts";
import "./map.css";
import { MapPointer } from "./MapPointer.tsx";
import { reducedMotion } from "./motion.ts";
import { drawArrow, withOverlay } from "./overlay.ts";
import { PointPopup } from "./PointPopup.tsx";
import { receptionOf } from "./reception.ts";
import { ReceptionControl } from "./ReceptionControl.tsx";
import { RouteMarkers } from "./RouteMarkers.tsx";
import { Scale } from "./Scale.tsx";
import { createStyle } from "./style.ts";
import { legAt, type Target, targetAt } from "./targets.ts";
import { TiltControl } from "./TiltControl.tsx";
import { TimeControl } from "./TimeControl.tsx";
import { TrailLayer } from "./trails/TrailLayer.ts";
import { useLevel } from "./useLevel.ts";
import { useTrails } from "./useTrails.ts";

/** Space around a route so that it stays clear of the panels, in pixels: a column on wide screens, and a sheet at the bottom of phones. */
const BESIDE_COLUMN = { top: 80, right: 80, bottom: 90, left: 440 };
const [OVER_SHEET, SHEET] = [{ top: 120, right: 70, left: 30 }, 0.5];
const clearance = () => (matchMedia("(width >= 48rem)").matches ? BESIDE_COLUMN : { ...OVER_SHEET, bottom: innerHeight * SHEET });
/** Holds what is drawn among the buttons of the map. */
const createBox = () => document.createElement("div");
/** Whether something points at the map before it touches it. A finger does not. */
const HOVERS = matchMedia("(hover: hover)").matches;
/** Closest that the map gets to show an area. */
const CLOSEST = 16;

export function HikeMap() {
  const { locale } = useI18n();
  const theme = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [tools, setTools] = useState<Pick<ReturnType<typeof createMap>, "follow" | "arrange"> | null>(null);
  const [{ ground, relief, plane }] = useState(() => {
    const ground = new Ground(groundSource);
    return { ground, relief: { trails: new TrailLayer(ground, false), scene: new Scene(ground) }, plane: { trails: new TrailLayer(ground, true), scene: new FlatScene(ground) } };
  });
  const [buttons, scale] = useMemo(() => [createBox(), createBox()], []);
  const [touched, setTouched] = useState<Target | null>(null);
  const { basemap, reception, networks, stops, hikes, selection, focus, moment, outing, units } = useParts(
    "basemap", "reception", "networks", "stops", "hikes", "selection", "focus", "moment", "outing", "units",
  );
  const level = useLevel(map);
  const { trails, scene } = level ? plane : relief;
  const layers = useEffectEvent(() => [[trails, "way"] as const, [scene, trails.id] as const]);
  const palette = basemap === "satellite" ? "satellite" : theme;
  const style = () => createStyle({ palette, locale, units, contourTiles: contourTiles(units), pitch: map?.getPitch() ?? 0, flat: level });

  const walking = !!useWalk();
  const click = useEffectEvent(({ target, lngLat, point, originalEvent }: MapMouseEvent) => {
    // A touch in a pocket must not change what is followed.
    if (walking || originalEvent.target !== target.getCanvas()) return;
    if (touched) return setTouched(null);
    const { addStop, openHike, legs } = useStore.getState();
    const hit = targetAt(target, point, trails, hikes ?? [], stops, locale) ?? { at: lngLat.toArray(), hikes: [] };
    if (stops.length) {
      const leg = hit.stop ? -1 : legAt(target, point, legs);
      return void addStop(hit.at, leg < 0 ? undefined : leg);
    }
    const others = hit.hikes.filter(({ id }) => id !== selection?.id);
    if (!hit.place && others.length === 1) openHike(others[0]);
    else setTouched({ ...hit, hikes: others });
  });

  useEffect(() => {
    const { map: instance, ...tools } = createMap({ container: container.current!, style: withOverlay(style()), layers: () => layers(), buttons, scale });
    const report = () => useStore.getState().moveTo(areaOf(instance), instance.getZoom());
    drawArrow(instance);
    instance.once("style.load", () => {
      setMap(instance);
      setTools(tools);
      report();
    });
    instance.on("moveend", report);
    instance.on("click", click);
    return () => instance.remove();
  }, []);

  useEffect(() => {
    map?.setStyle(style(), { transformStyle: (previous, next) => withOverlay(next, previous) });
    // At once, as our layers for a mode cannot be drawn in the other one.
    tools?.arrange();
  }, [map, palette, locale, units, level]);
  useEffect(() => ground.set(moment, lookOf(palette, units)), [ground, moment, palette, units]);
  useEffect(() => scene.setCover(reception ? receptionOf(networks) : null), [scene, reception, networks]);
  useTrails(map, trails);
  useHikes();
  useEffect(() => { if (outing) tools?.follow(); }, [tools, outing?.id]);

  useEffect(() => {
    if (focus) map?.fitBounds(focus.bounds, { padding: clearance(), maxZoom: CLOSEST, pitch: focus.above ? 0 : map.getPitch(), animate: !reducedMotion() });
  }, [map, focus]);

  return (
    <>
      <div className="absolute! inset-0 isolate" ref={container} />
      {createPortal(<><TiltControl /><TimeControl /><ReceptionControl /></>, buttons)}
      {map && createPortal(<Scale map={map} />, scale)}
      {map && <RouteMarkers map={map} />}
      {map && !touched && HOVERS && <MapPointer map={map} trails={trails} />}
      {map && touched && <PointPopup key={touched.at.join()} map={map} target={touched} onClose={() => setTouched(null)} />}
    </>
  );
}
