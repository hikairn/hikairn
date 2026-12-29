import { Ground, Scene } from "@rando/engine/scene";
import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n.ts";
import { groundSource } from "../data/ground.ts";
import { useParts, useStore } from "../store.ts";
import { useHikes } from "../useHikes.ts";
import { useTheme } from "../useTheme.ts";
import { areaOf } from "./area.ts";
import { contourTiles, createMap } from "./createMap.ts";
import { looks } from "./looks.ts";
import "./map.css";
import { MapPointer } from "./MapPointer.tsx";
import { cursorFeature, showOverlay, stopFeatures, withOverlay } from "./overlay.ts";
import { PointPopup } from "./PointPopup.tsx";
import { receptionCover } from "./reception.ts";
import { ReceptionControl } from "./ReceptionControl.tsx";
import { createStyle, MAX_PITCH, palettes, USUAL_PITCH } from "./style.ts";
import { type Target, targetAt } from "./targets.ts";
import { TiltControl } from "./TiltControl.tsx";
import { TimeControl } from "./TimeControl.tsx";
import { TrailLayer } from "./TrailLayer.ts";

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Space around a route so that it stays clear of the panels. */
const clearance = () =>
  (matchMedia("(width >= 48rem)").matches ? { top: 80, right: 80, bottom: 90, left: 440 } : { top: 120, right: 70, bottom: innerHeight * 0.6, left: 30 });

export function HikeMap() {
  const { locale } = useI18n();
  const theme = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [{ trails, ground, scene }] = useState(() => {
    const ground = new Ground(groundSource);
    return { trails: new TrailLayer(ground), ground, scene: new Scene(ground) };
  });
  const buttons = useMemo(() => document.createElement("div"), []);
  const [touched, setTouched] = useState<Target | null>(null);
  const { basemap, flat, reception, colour, stops, hikes, pointed, selection, preview, cursor, focus, moment } = useParts(
    "basemap", "flat", "reception", "colour", "stops", "hikes", "pointed", "selection", "preview", "cursor", "focus", "moment",
  );
  const palette = basemap === "satellite" ? "satellite" : theme;
  const style = () => createStyle({ palette, locale, contourTiles, pitch: map?.getPitch() ?? 0 });

  const click = useEffectEvent(({ target, lngLat, point }: MapMouseEvent) => {
    if (touched) return setTouched(null);
    const { addStop, openHike } = useStore.getState();
    const hit = targetAt(target, point, trails, hikes ?? [], locale) ?? { at: lngLat.toArray(), hikes: [] };
    if (stops.length) return void addStop(hit.at);
    const others = hit.hikes.filter(({ id }) => id !== selection?.id);
    if (!hit.place && others.length === 1) openHike(others[0]);
    else setTouched({ ...hit, hikes: others });
  });

  useEffect(() => {
    const instance = createMap({ container: container.current!, style: withOverlay(style()), layers: [[trails, "stops"], [scene, "trails"]], shows: () => ground.ready, buttons });
    const report = () => useStore.getState().moveTo(areaOf(instance), instance.getZoom());
    instance.once("style.load", () => {
      setMap(instance);
      report();
    });
    instance.on("moveend", report);
    instance.on("idle", () => useStore.setState({ exposureKnown: trails.exposureKnown() }));
    instance.on("click", click);
    return () => instance.remove();
  }, []);

  useEffect(() => {
    map?.setStyle(style(), { transformStyle: (previous, next) => withOverlay(next, previous) });
  }, [map, palette, locale]);
  useEffect(() => {
    if (!map || flat === (map.getMaxPitch() === 0)) return;
    const lock = () => map.setMaxPitch(0);
    map.setMaxPitch(MAX_PITCH);
    map.easeTo({ pitch: flat ? 0 : USUAL_PITCH, animate: !reducedMotion() });
    if (flat) map.once("moveend", lock);
    return () => void map.off("moveend", lock);
  }, [map, flat]);
  useEffect(() => ground.set(moment, looks[palette]), [ground, moment, palette]);
  useEffect(() => scene.setCover(reception ? receptionCover : null), [scene, reception]);
  useEffect(() => trails.setLook(colour, palettes[palette].ink), [trails, colour, palette]);

  const track = selection?.track ?? preview ?? undefined;
  useEffect(() => trails.setTrack(track), [trails, track]);
  useEffect(() => trails.setHikes(hikes ?? []), [trails, hikes]);
  useEffect(() => trails.setPointed(pointed), [trails, pointed]);
  useHikes();
  useEffect(() => showOverlay(map, "stops", stopFeatures(stops)), [map, stops]);
  useEffect(() => showOverlay(map, "cursor", cursorFeature(track, cursor)), [map, track, cursor]);

  useEffect(() => {
    if (focus) map?.fitBounds(focus, { padding: clearance(), maxZoom: 16, pitch: map.getPitch(), animate: !reducedMotion() });
  }, [map, focus]);

  return (
    <>
      <div className="absolute! inset-0 isolate" ref={container} />
      {createPortal(<><TiltControl /><TimeControl /><ReceptionControl /></>, buttons)}
      {map && !touched && <MapPointer map={map} trails={trails} />}
      {map && touched && <PointPopup key={touched.at.join()} map={map} target={touched} onClose={() => setTouched(null)} />}
    </>
  );
}
