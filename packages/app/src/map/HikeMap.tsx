import type { LonLat } from "@hikairn/engine";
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
import { cursorFeature, drawArrow, showOverlay, wayFeature, withOverlay } from "./overlay.ts";
import { PointPopup } from "./PointPopup.tsx";
import { receptionOf } from "./reception.ts";
import { ReceptionControl } from "./ReceptionControl.tsx";
import { RouteMarkers } from "./RouteMarkers.tsx";
import { createStyle, MAX_PITCH, USUAL_PITCH } from "./style.ts";
import { legAt, type Target, targetAt } from "./targets.ts";
import { TiltControl } from "./TiltControl.tsx";
import { TimeControl } from "./TimeControl.tsx";
import { TrailLayer } from "./trails/TrailLayer.ts";

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const NONE: LonLat[][] = [];

/** Space around a route so that it stays clear of the panels, in pixels: a column on wide screens, and a sheet at the bottom of phones. */
const BESIDE_COLUMN = { top: 80, right: 80, bottom: 90, left: 440 };
const [OVER_SHEET, SHEET] = [{ top: 120, right: 70, left: 30 }, 0.5];
const clearance = () => (matchMedia("(width >= 48rem)").matches ? BESIDE_COLUMN : { ...OVER_SHEET, bottom: innerHeight * SHEET });
/** Whether something points at the map before it touches it. A finger does not. */
const HOVERS = matchMedia("(hover: hover)").matches;
/** Closest that the map gets to show an area. */
const CLOSEST = 16;

export function HikeMap() {
  const { locale } = useI18n();
  const theme = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [tools, setTools] = useState<Pick<ReturnType<typeof createMap>, "follow" | "arrange" | "setUnits"> | null>(null);
  const [{ ground, relief, plane }] = useState(() => {
    const ground = new Ground(groundSource);
    return { ground, relief: { trails: new TrailLayer(ground, false), scene: new Scene(ground) }, plane: { trails: new TrailLayer(ground, true), scene: new FlatScene(ground) } };
  });
  const buttons = useMemo(() => document.createElement("div"), []);
  const [touched, setTouched] = useState<Target | null>(null);
  const { basemap, flat, reception, networks, colour, stops, hikes, hikeTiles, pointed, selection, preview, cursor, focus, moment, list, outing, units } = useParts(
    "basemap", "flat", "reception", "networks", "colour", "stops", "hikes", "hikeTiles", "pointed", "selection", "preview", "cursor", "focus", "moment", "list", "outing", "units",
  );
  /** Whether the map has no relief. It only loses it once it is seen straight from above, and gets it back before it tilts. */
  const [level, setLevel] = useState(flat);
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
    const { map: instance, ...tools } = createMap({ container: container.current!, style: withOverlay(style()), layers: () => layers(), buttons });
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
  useEffect(() => tools?.setUnits(units), [tools, units]);
  useEffect(() => {
    if (!map || (flat && map.getMaxPitch() === 0)) return;
    if (!flat && level) return setLevel(false);
    const lock = () => {
      map.setMaxPitch(0);
      setLevel(true);
    };
    if (flat) map.once("moveend", lock);
    else if (map.getMaxPitch() === MAX_PITCH) return;
    map.setMaxPitch(MAX_PITCH);
    map.easeTo({ pitch: flat ? 0 : USUAL_PITCH, animate: !reducedMotion() });
    return () => void map.off("moveend", lock);
  }, [map, flat, level]);
  useEffect(() => ground.set(moment, lookOf(palette, units)), [ground, moment, palette, units]);
  useEffect(() => scene.setCover(reception ? receptionOf(networks) : null), [scene, reception, networks]);
  useEffect(() => trails.setColour(colour), [trails, colour]);

  const track = selection?.track ?? preview ?? undefined;
  const lines = selection?.lines ?? NONE;
  useEffect(() => trails.setTrack(track, lines), [trails, track, lines]);
  // Beside the one that is open too, as another can be chosen.
  const outlined = (list === "nearby" || !!selection) && !stops.length;
  useEffect(() => trails.setHikes(outlined ? hikeTiles : []), [trails, hikeTiles, outlined]);
  useEffect(() => trails.setPointed(pointed), [trails, pointed]);
  useHikes();
  useEffect(() => showOverlay(map, "way", wayFeature(selection?.track)), [map, selection]);
  useEffect(() => trails.setWalked(outing?.parts.map((part) => part.map(({ at }) => at)) ?? []), [trails, outing]);
  useEffect(() => { if (outing) tools?.follow(); }, [tools, outing?.id]);
  useEffect(() => showOverlay(map, "cursor", cursorFeature(track, cursor)), [map, track, cursor]);

  useEffect(() => {
    if (focus) map?.fitBounds(focus.bounds, { padding: clearance(), maxZoom: CLOSEST, pitch: focus.above ? 0 : map.getPitch(), animate: !reducedMotion() });
  }, [map, focus]);

  return (
    <>
      <div className="absolute! inset-0 isolate" ref={container} />
      {createPortal(<><TiltControl /><TimeControl /><ReceptionControl /></>, buttons)}
      {map && <RouteMarkers map={map} />}
      {map && !touched && HOVERS && <MapPointer map={map} trails={trails} />}
      {map && touched && <PointPopup key={touched.at.join()} map={map} target={touched} onClose={() => setTouched(null)} />}
    </>
  );
}
