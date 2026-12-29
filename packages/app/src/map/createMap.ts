import type { LonLat } from "@rando/engine";
import contour from "maplibre-contour";
import {
  addProtocol, AttributionControl, type CustomLayerInterface, GeolocateControl, Map as MapLibre, NavigationControl, ScaleControl, setWorkerUrl,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { RELIEF_TILES } from "../data/sources.ts";
import { CONTOURS } from "./contours.ts";
import { keepDetail, paintLittle } from "./detail.ts";
import { dragEvenly, stayAbove } from "./gestures.ts";
import { showNamesAtOnce } from "./names.ts";
import { drawPhoto } from "./photos.ts";
import { prepareRareKinds } from "./rare.ts";
import { MAX_PITCH, thicknessAt } from "./style.ts";
import { chooseTiles } from "./tiles.ts";

setWorkerUrl(workerUrl);

const contours = new contour.DemSource({ url: RELIEF_TILES, encoding: "terrarium", maxzoom: 13, minzoom: 11, sparse: true, worker: true });
contours.setupMaplibre({ addProtocol });
addProtocol("photo", drawPhoto);
/** Address of the heights written on contour lines, worked out from the relief. The scene draws the lines themselves. */
export const contourTiles = contours.contourProtocolUrl({ thresholds: CONTOURS });

/** View on the first visit. The address then remembers the last one. */
const START = { center: [6.45, 45.02] as LonLat, zoom: 11.5 };

/** Sources that are not layers of the map. */
const CREDITS = [
  '<a href="https://opencellid.org">OpenCelliD</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>)',
  '<a href="https://openstreetmap.us">OpenStreetMap US</a>',
  '<a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a>', '<a href="https://photon.komoot.io">Photon</a>', '<a href="https://open-meteo.com">Open-Meteo</a>',
];
/** Pixels drawn for each point of the screen, at most. Phones have more, but nobody sees them. */
const SHARPEST = 2;
/** How long the credits stay open, in milliseconds. */
const CREDITS_TIME = 5000;

interface Settings {
  container: HTMLElement;
  style: StyleSpecification;
  /** Layers of our own, each with the one it goes under. */
  layers: (readonly [layer: CustomLayerInterface, next: string])[];
  /** Whether the first picture is there. */
  shows: () => boolean;
  /** Buttons that go above the one that finds the user. */
  buttons: HTMLElement;
}

/** The map with its controls and gestures. It knows nothing of the rest of the interface. */
export function createMap({ container, style, layers, shows, buttons }: Settings) {
  const map = new MapLibre({
    container, style, ...START, minZoom: 1.5, maxZoom: 17, maxPitch: MAX_PITCH, hash: true,
    attributionControl: false, pixelRatio: Math.min(devicePixelRatio, SHARPEST),
    // Smoothing the edges takes a fifth of the time of the ground, and dense screens hardly show it.
    canvasContextAttributes: { antialias: devicePixelRatio < SHARPEST },
  });
  dragEvenly(map);
  stayAbove(map);
  prepareRareKinds(map, shows);
  chooseTiles(map);
  paintLittle(map);
  showNamesAtOnce(map);
  // The scene has its own sky, and these would be drawn for nothing, over the whole screen.
  map.painter.drawFunctions = { ...map.painter.drawFunctions, sky: () => {}, atmosphere: () => {} };

  map.on("styledata", () => {
    // A new style drops the layers it does not know, or puts its own above them.
    for (const [layer, next] of layers) {
      const order = map.getLayersOrder();
      if (!order.includes(next)) break;
      if (!order.includes(layer.id)) map.addLayer(layer, next);
      else if (order[order.indexOf(next) - 1] !== layer.id) map.moveLayer(layer.id, next);
    }
    keepDetail(map);
  });
  const thinLines = () => map.setGlobalStateProperty("thickness", thicknessAt(map.getPitch()));
  map.once("style.load", thinLines);
  map.on("pitchend", thinLines);

  const locate = new GeolocateControl({ trackUserLocation: true });
  map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
  map.addControl(locate, "top-right");
  locate._container.prepend(buttons);
  map.addControl(new AttributionControl({ compact: true, customAttribution: CREDITS }), "bottom-right");
  map.addControl(new ScaleControl({ maxWidth: 100 }), "bottom-right");
  // The credits are read once, then fold behind their button.
  const folding = setTimeout(() => container.querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show"), CREDITS_TIME);
  map.once("remove", () => clearTimeout(folding));
  return map;
}
