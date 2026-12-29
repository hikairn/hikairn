import type { LonLat } from "@rando/engine";
import { Ground, Scene } from "@rando/scene";
import type { Map as MapLibre } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n.ts";
import { groundSource } from "../data/ground.ts";
import type { Hike } from "../data/hikes.ts";
import { useParts, useStore } from "../store.ts";
import { useHikes } from "../useHikes.ts";
import { useTheme } from "../useTheme.ts";
import { areaOf, hikesAt } from "./area.ts";
import { contourTiles, createMap } from "./createMap.ts";
import { HikePointer } from "./HikePointer.tsx";
import { looks } from "./looks.ts";
import "./map.css";
import { cursorFeature, showOverlay, stopFeatures, trackFeatures, withOverlay } from "./overlay.ts";
import { PointPopup } from "./PointPopup.tsx";
import { receptionCover } from "./reception.ts";
import { ReceptionControl } from "./ReceptionControl.tsx";
import { createStyle, MAX_PITCH, palettes, USUAL_PITCH } from "./style.ts";
import { TiltControl } from "./TiltControl.tsx";
import { TimeControl } from "./TimeControl.tsx";
import { TrailLayer } from "./TrailLayer.ts";

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Space around a route so that it stays clear of the panels. */
const clearance = () =>
  (matchMedia("(width >= 64rem)").matches ? { top: 80, right: 80, bottom: 90, left: 440 } : { top: 120, right: 70, bottom: innerHeight * 0.6, left: 30 });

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
  const [touched, setTouched] = useState<{ point: LonLat; hikes: Hike[] } | null>(null);
  const { basemap, flat, reception, colour, stops, hikes, pointed, selection, preview, cursor, focus, moment } = useParts(
    "basemap", "flat", "reception", "colour", "stops", "hikes", "pointed", "selection", "preview", "cursor", "focus", "moment",
  );
  const palette = basemap === "satellite" ? "satellite" : theme;
  const style = () => createStyle({ palette, locale, contourTiles, pitch: map?.getPitch() ?? 0 });

  useEffect(() => {
    const instance = createMap({ container: container.current!, style: withOverlay(style()), layers: [[trails, "stops"], [scene, "trails"]], buttons });
    const report = () => useStore.getState().moveTo(areaOf(instance), instance.getZoom());
    instance.once("style.load", () => {
      setMap(instance);
      report();
    });
    instance.on("moveend", report);
    instance.on("idle", () => useStore.setState({ exposureKnown: trails.exposureKnown() }));
    instance.on("click", ({ lngLat, point: onScreen }) => {
      const point: LonLat = [lngLat.lng, lngLat.lat];
      const { stops, addStop, hikes, selection, openHike } = useStore.getState();
      if (stops.length) return void addStop(point);
      const others = hikesAt(instance, hikes ?? [], onScreen).filter(({ id }) => id !== selection?.id);
      // Several hikes leave a choice, and none leaves the point itself.
      if (others.length === 1) openHike(others[0]);
      else setTouched({ point, hikes: others });
    });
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
  useEffect(() => showOverlay(map, "track", trackFeatures(track, colour)), [map, track, colour]);
  useEffect(() => trails.setTrack(track), [trails, track]);
  useEffect(() => trails.setHikes(hikes ?? [], pointed), [trails, hikes, pointed]);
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
      {map && !touched && <HikePointer map={map} />}
      {map && touched && <PointPopup key={touched.point.join()} map={map} {...touched} onClose={() => setTouched((current) => (current === touched ? null : current))} />}
    </>
  );
}
