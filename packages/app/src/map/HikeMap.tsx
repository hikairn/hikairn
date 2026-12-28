import type { LonLat } from "@rando/engine";
import { Ground, Scene } from "@rando/scene";
import type { GeoJSONSource, Map as MapLibre } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n.ts";
import { groundSource } from "../data/ground.ts";
import { useParts, useStore } from "../store.ts";
import { useTheme } from "../useTheme.ts";
import { contourTiles, createMap } from "./createMap.ts";
import { looks } from "./looks.ts";
import "./map.css";
import { cursorFeature, type overlaySources, stopFeatures, trackFeatures, withOverlay } from "./overlay.ts";
import { PointPopup } from "./PointPopup.tsx";
import { createStyle } from "./style.ts";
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
  const timeButton = useMemo(() => document.createElement("div"), []);
  const [touched, setTouched] = useState<LonLat | null>(null);
  const { basemap, colour, limits, stops, selection, preview, cursor, focus, moment, realistic } = useParts(
    "basemap", "colour", "limits", "stops", "selection", "preview", "cursor", "focus", "moment", "realistic",
  );
  const satellite = basemap === "satellite";

  const style = () => createStyle({ theme, satellite, locale, contourTiles, pitch: map?.getPitch() ?? 0 });

  useEffect(() => {
    const instance = createMap({ container: container.current!, style: withOverlay(style()), layers: [[trails, "stops"], [scene, "trails"]], button: timeButton });
    const report = () => {
      const [[west, south], [east, north]] = instance.getBounds().toArray();
      useStore.getState().moveTo([west, south, east, north], instance.getZoom());
    };
    instance.once("style.load", () => {
      setMap(instance);
      report();
    });
    instance.on("moveend", report);
    instance.on("idle", () => useStore.setState({ exposureKnown: trails.exposureKnown() }));
    instance.on("click", ({ lngLat }) => {
      const point: LonLat = [lngLat.lng, lngLat.lat];
      if (useStore.getState().stops.length) useStore.getState().addStop(point);
      else setTouched(point);
    });
    return () => instance.remove();
  }, []);

  useEffect(() => {
    map?.setStyle(style(), { transformStyle: (previous, next) => withOverlay(next, previous) });
  }, [map, theme, basemap, locale]);
  useEffect(() => ground.set(moment, looks[satellite ? "photos" : theme]), [ground, moment, satellite, theme]);
  useEffect(() => scene.setRealistic(realistic), [scene, realistic]);
  useEffect(() => trails.setLook(colour, limits), [trails, colour, limits]);

  const show = (source: (typeof overlaySources)[number], data: GeoJSON.FeatureCollection) =>
    void map?.getSource<GeoJSONSource>(source)?.setData(data);
  const track = selection?.track ?? preview ?? undefined;
  useEffect(() => show("track", trackFeatures(track, colour)), [map, track, colour]);
  useEffect(() => trails.setTrack(track), [trails, track]);
  useEffect(() => show("stops", stopFeatures(stops)), [map, stops]);
  useEffect(() => show("cursor", cursorFeature(track, cursor)), [map, track, cursor]);

  useEffect(() => {
    if (focus) map?.fitBounds(focus, { padding: clearance(), maxZoom: 16, pitch: map.getPitch(), animate: !reducedMotion() });
  }, [map, focus]);

  return (
    <>
      <div className="absolute! inset-0 isolate" ref={container} />
      {createPortal(<TimeControl />, timeButton)}
      {map && touched && <PointPopup key={touched.join()} map={map} point={touched} onClose={() => setTouched(null)} />}
    </>
  );
}
