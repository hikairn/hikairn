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
import { keepDetail } from "./detail.ts";
import { dragEvenly, stayAbove } from "./gestures.ts";
import { showNamesAtOnce } from "./names.ts";
import { makeReliefOpaque } from "./opaque.ts";
import { prepareProjections } from "./projections.ts";
import { MAX_PITCH, thicknessAt } from "./style.ts";
import { chooseTiles } from "./tiles.ts";

setWorkerUrl(workerUrl);

const contours = new contour.DemSource({ url: RELIEF_TILES, encoding: "terrarium", maxzoom: 13, minzoom: 11, sparse: true, worker: true });
contours.setupMaplibre({ addProtocol });
/** Address of the heights written on contour lines, worked out from the relief. The scene draws the lines themselves. */
export const contourTiles = contours.contourProtocolUrl({ thresholds: CONTOURS });

/** View on the first visit. The address then remembers the last one. */
const START = { center: [6.45, 45.02] as LonLat, zoom: 11.5 };

/** Sources that are not layers of the map. */
const CREDITS = [
  '<a href="https://openstreetmap.us">OpenStreetMap US</a>',
  '<a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a>', '<a href="https://photon.komoot.io">Photon</a>', '<a href="https://open-meteo.com">Open-Meteo</a>',
  '<a href="https://source.coop/tge-labs/meta-chm-v2">Meta, WRI</a>',
  '<a href="https://esa-worldcover.org/en/data-access">© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium</a>',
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
  /** Button that goes above the one that finds the user. */
  button: HTMLElement;
}

/** The map with its controls and gestures. It knows nothing of the rest of the interface. */
export function createMap({ container, style, layers, button }: Settings) {
  const map = new MapLibre({
    container, style, ...START, minZoom: 1.5, maxZoom: 17, maxPitch: MAX_PITCH, hash: true,
    attributionControl: false, pixelRatio: Math.min(devicePixelRatio, SHARPEST),
  });
  dragEvenly(map);
  stayAbove(map);
  makeReliefOpaque(map);
  prepareProjections(map);
  chooseTiles(map);
  showNamesAtOnce(map);
  // The scene has its own sky, and these would be drawn for nothing, over the whole screen.
  map.painter.drawFunctions = { ...map.painter.drawFunctions, sky: () => {}, atmosphere: () => {} };
  // The camera only leaves the ground when it moves, and a link may open inside a mountain that was not there yet.
  map.once("load", () => map.easeTo({ duration: 0 }));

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
  locate._container.prepend(button);
  map.addControl(new AttributionControl({ compact: true, customAttribution: CREDITS }), "bottom-right");
  map.addControl(new ScaleControl({ maxWidth: 120 }), "bottom-right");
  // The credits are read once, then fold behind their button.
  const folding = setTimeout(() => container.querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show"), CREDITS_TIME);
  map.once("remove", () => clearTimeout(folding));
  return map;
}
