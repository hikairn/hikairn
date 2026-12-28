import type { LonLat } from "@rando/engine";
import contour from "maplibre-contour";
import {
  addProtocol, AttributionControl, GeolocateControl, type GeoJSONSource, Map as MapLibre, NavigationControl, ScaleControl, setMaxParallelImageRequests, setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RELIEF_TILES } from "../data/sources.ts";
import { centreOf, MORNING, sunAt } from "../data/sun.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { useTheme } from "../useTheme.ts";
import { Ground } from "./Ground.ts";
import { Heights } from "./Heights.ts";
import "./map.css";
import { cursorFeature, type overlaySources, stopFeatures, trackFeatures, withOverlay } from "./overlay.ts";
import { PointPopup } from "./PointPopup.tsx";
import { Scene } from "./Scene.ts";
import { backdrop, createStyle, MAX_PITCH, skyOf, thicknessAt } from "./style.ts";
import { TimeControl } from "./TimeControl.tsx";
import { TrailLayer } from "./TrailLayer.ts";

setWorkerUrl(workerUrl);
// Esri answers many requests at once, and four times as many photos then come twice as fast.
setMaxParallelImageRequests(64);

const contours = new contour.DemSource({ url: RELIEF_TILES, encoding: "terrarium", maxzoom: 13, minzoom: 11, sparse: true, worker: true });
contours.setupMaplibre({ addProtocol });
const contourTiles = contours.contourProtocolUrl({
  thresholds: { 11: [200, 1000], 12: [100, 500], 13: [50, 250], 14: [20, 100], 15: [10, 50] },
});

/** View on the first visit. The address then remembers the last one. */
const START = { center: [6.45, 45.02] as LonLat, zoom: 11.5 };

/** Sources that are not layers of the map. */
const CREDITS = [
  '<a href="https://openstreetmap.us">OpenStreetMap US</a>',
  '<a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a>', '<a href="https://photon.komoot.io">Photon</a>', '<a href="https://open-meteo.com">Open-Meteo</a>',
];
/** How long the credits stay open, in milliseconds. */
const CREDITS_TIME = 5000;

/** Zooms on screen up to the horizon when only the distance counts, and how many more tiles that may take. */
const EVEN_DETAIL = [6.5, 10] as const;

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Space around a route so that it stays clear of the panels. */
const clearance = () =>
  (matchMedia("(width >= 64rem)").matches ? { top: 80, right: 80, bottom: 90, left: 440 } : { top: 120, right: 70, bottom: innerHeight * 0.6, left: 30 });

interface Gestures {
  _terrainGesture: { inFlight: boolean };
  _terrainGestureElevation: (...args: unknown[]) => number | undefined;
}

/**
 * MapLibre pulls the point that was grabbed. On a far ridge, a short drag then flies over whole valleys, from its first frame.
 * Without that point, and once the height of the view is held, the ground follows the hand.
 */
function dragEvenly(map: MapLibre) {
  const gestures = map["_handlerManager"] as unknown as Gestures;
  const grab = gestures._terrainGestureElevation.bind(gestures);
  gestures._terrainGestureElevation = (...args) => {
    const { drag, zoom } = args[4] as { drag?: object; zoom?: object };
    if (zoom || !drag) return grab(...args);
    if (!gestures._terrainGesture.inFlight) {
      gestures._terrainGesture.inFlight = true;
      map["_camera"].holdElevation("gesture");
    }
  };
}

export function HikeMap() {
  const { locale } = useI18n();
  const theme = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [{ trails, ground, scene }] = useState(() => {
    const heights = new Heights();
    const ground = new Ground();
    return { trails: new TrailLayer(heights, ground), ground, scene: new Scene(ground) };
  });
  const timeButton = useMemo(() => document.createElement("div"), []);
  const [touched, setTouched] = useState<LonLat | null>(null);
  const { basemap, colour, limits, stops, selection, preview, cursor, focus, moment, bounds } = useStore();
  const satellite = basemap === "satellite";
  const sun = useMemo(() => (moment !== null && bounds ? sunAt(moment, centreOf(bounds)) : MORNING), [moment, bounds]);

  const style = () => createStyle({ theme, satellite, locale, contourTiles, pitch: map?.getPitch() ?? 0 });

  useEffect(() => {
    const instance = new MapLibre({
      container: container.current!, style: withOverlay(style()), ...START, minZoom: 1.5, maxZoom: 17, maxPitch: MAX_PITCH, hash: true,
      attributionControl: false, canvasContextAttributes: { antialias: true },
    });
    dragEvenly(instance);
    // A new style drops the layers it does not know, or puts its own above them.
    instance.on("styledata", () => {
      for (const [layer, next] of [[trails, "stops"], [scene, "trails"]] as const) {
        const order = instance.getLayersOrder();
        if (!order.includes(next)) return;
        if (!order.includes(layer.id)) instance.addLayer(layer, next);
        else if (order[order.indexOf(next) - 1] !== layer.id) instance.moveLayer(layer.id, next);
      }
    });
    // The engine drops the detail of slanted ground, where mountains show their faces. Only the distance should count.
    instance.on("styledata", () => {
      const source = instance.getSource("photos");
      if (source && !source.calculateTileZoom) instance.setSourceTileLodParams(...EVEN_DETAIL, "photos");
    });
    instance.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
    const locate = new GeolocateControl({ trackUserLocation: true });
    instance.addControl(locate, "top-right");
    locate._container.prepend(timeButton);
    instance.addControl(new AttributionControl({ compact: true, customAttribution: CREDITS }), "bottom-right");
    instance.addControl(new ScaleControl({ maxWidth: 120 }), "bottom-right");
    // The credits are read once, then fold behind their button.
    const folding = setTimeout(() => container.current?.querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show"), CREDITS_TIME);

    const report = () => {
      const [[west, south], [east, north]] = instance.getBounds().toArray();
      useStore.getState().moveTo([west, south, east, north], instance.getZoom());
    };
    instance.once("style.load", () => {
      setMap(instance);
      report();
      thinLines();
    });
    const thinLines = () => instance.setGlobalStateProperty("thickness", thicknessAt(instance.getPitch()));
    instance.on("moveend", report);
    instance.on("pitchend", thinLines);
    instance.on("idle", () => useStore.setState({ exposureKnown: trails.exposureKnown() }));
    instance.on("click", ({ lngLat }) => {
      const point: LonLat = [lngLat.lng, lngLat.lat];
      if (useStore.getState().stops.length) useStore.getState().addStop(point);
      else setTouched(point);
    });
    return () => {
      clearTimeout(folding);
      instance.remove();
    };
  }, []);

  useEffect(() => {
    map?.setStyle(style(), { transformStyle: (previous, next) => withOverlay(next, previous) });
  }, [map, theme, basemap, locale]);
  useEffect(() => ground.set(sun, satellite ? 0.5 : 0.85), [ground, sun, satellite]);
  useEffect(() => trails.setLook(colour, limits), [trails, colour, limits]);

  useEffect(() => {
    if (!map) return;
    const paint = () => void (map.getContainer().style.background = backdrop(theme, satellite, map.getZoom()));
    paint();
    return map.on("zoom", paint).unsubscribe;
  }, [map, theme, satellite]);
  useEffect(() => void map?.setSky(skyOf(theme, satellite)), [map, theme, satellite]);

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
