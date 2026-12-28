import type { LonLat } from "@rando/engine";
import contour from "maplibre-contour";
import {
  addProtocol, AttributionControl, type CustomLayerInterface, GeolocateControl, Map as MapLibre, NavigationControl, ScaleControl, setMaxParallelImageRequests, setWorkerUrl,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { RELIEF_TILES } from "../data/sources.ts";
import { stayAbove } from "./scene/camera.ts";
import { MAX_PITCH, thicknessAt } from "./style.ts";

setWorkerUrl(workerUrl);
// Esri answers many requests at once, and four times as many photos then come twice as fast.
setMaxParallelImageRequests(64);

const contours = new contour.DemSource({ url: RELIEF_TILES, encoding: "terrarium", maxzoom: 13, minzoom: 11, sparse: true, worker: true });
contours.setupMaplibre({ addProtocol });
/** Address of the contour lines, worked out from the relief. */
export const contourTiles = contours.contourProtocolUrl({
  thresholds: { 11: [200, 1000], 12: [100, 500], 13: [50, 250], 14: [20, 100], 15: [10, 50] },
});

/** View on the first visit. The address then remembers the last one. */
const START = { center: [6.45, 45.02] as LonLat, zoom: 11.5 };

/** Sources that are not layers of the map. */
const CREDITS = [
  '<a href="https://openstreetmap.us">OpenStreetMap US</a>',
  '<a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a>', '<a href="https://photon.komoot.io">Photon</a>', '<a href="https://open-meteo.com">Open-Meteo</a>',
  '<a href="https://source.coop/tge-labs/meta-chm-v2">Meta, WRI</a>',
];
/** Pixels drawn for each point of the screen, at most. Phones have more, but nobody sees them. */
const SHARPEST = 2;
/** How long the credits stay open, in milliseconds. */
const CREDITS_TIME = 5000;

/** Zooms on screen up to the horizon when only the distance counts, and how many more tiles that may take. */
const EVEN_DETAIL = [6.5, 10] as const;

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

interface Settings {
  container: HTMLElement;
  style: StyleSpecification;
  /** Layers of our own, each with the one it goes under. */
  layers: (readonly [layer: CustomLayerInterface, next: string])[];
  /** Button that goes above the one that finds the user. */
  button: HTMLElement;
}

/** The map with its controls and gestures. It knows nothing of the rest of the interface. */
export function createMap({ container, style, layers, button }: Settings) {
  const map = new MapLibre({
    container, style, ...START, minZoom: 1.5, maxZoom: 17, maxPitch: MAX_PITCH, hash: true,
    attributionControl: false, pixelRatio: Math.min(devicePixelRatio, SHARPEST), canvasContextAttributes: { antialias: true },
  });
  dragEvenly(map);
  map.setTransformCameraUpdate(stayAbove(map));
  // The camera only leaves the ground when it moves, and a link may open inside a mountain that was not there yet.
  map.once("load", () => map.jumpTo({ zoom: map.getZoom() }));

  map.on("styledata", () => {
    // A new style drops the layers it does not know, or puts its own above them.
    for (const [layer, next] of layers) {
      const order = map.getLayersOrder();
      if (!order.includes(next)) break;
      if (!order.includes(layer.id)) map.addLayer(layer, next);
      else if (order[order.indexOf(next) - 1] !== layer.id) map.moveLayer(layer.id, next);
    }
    // The engine drops the detail of slanted ground, where mountains show their faces. Only the distance should count.
    const photos = map.getSource("photos");
    if (photos && !photos.calculateTileZoom) map.setSourceTileLodParams(...EVEN_DETAIL, "photos");
  });
  const thinLines = () => map.setGlobalStateProperty("thickness", thicknessAt(map.getPitch()));
  map.once("style.load", thinLines);
  map.on("pitchend", thinLines);

  const locate = new GeolocateControl({ trackUserLocation: true });
  map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
  map.addControl(locate, "top-right");
  locate._container.prepend(button);
  map.addControl(new AttributionControl({ compact: true, customAttribution: CREDITS }), "bottom-right");
  map.addControl(new ScaleControl({ maxWidth: 120 }), "bottom-right");
  // The credits are read once, then fold behind their button.
  const folding = setTimeout(() => container.querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show"), CREDITS_TIME);
  map.once("remove", () => clearTimeout(folding));
  return map;
}
