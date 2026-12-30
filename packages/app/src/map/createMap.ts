import { FINEST, type LonLat, TILE_SIZE } from "@hikairn/engine";
import contour from "maplibre-contour";
import {
  addProtocol, AttributionControl, type CustomLayerInterface, Map as MapLibre, NavigationControl, setWorkerUrl,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { ROOM } from "../data/fetch.ts";
import type { Sent } from "../data/link.ts";
import { RELIEF_TILES } from "../data/sources.ts";
import { INK, OWN_COLOR, PAPER } from "../colors.ts";
import { measuresOf, type Units } from "../units.ts";
import { CONTOUR_RELIEF, CONTOURS } from "./contours.ts";
import { addLocate } from "./locate.ts";
import { adapt, hang, keepDetail } from "./maplibre/index.ts";
import { drawPhoto, drawRelief } from "./pictures.ts";
import { MAX_PITCH, thicknessAt } from "./style.ts";

setWorkerUrl(workerUrl);

/** Heights of a tile of relief, in bytes. */
const HEIGHTS = 4 * TILE_SIZE ** 2;
const contours = new contour.DemSource({ url: RELIEF_TILES, encoding: "terrarium", ...CONTOUR_RELIEF, sparse: true, worker: true, cacheSize: ROOM / HEIGHTS });
contours.setupMaplibre({ addProtocol });
addProtocol("photo", drawPhoto);
addProtocol("relief", drawRelief);
/** Address of the heights written on the stronger contour lines, worked out from the relief. The scene draws the lines themselves. */
export const contourTiles = (units: Units) => contours.contourProtocolUrl({
  multiplier: 1 / measuresOf(units).height.size, thresholds: Object.fromEntries(Object.entries(CONTOURS[units]).map(([zoom, [, strong]]) => [zoom, strong])),
});

/** Least zoom, which shows the whole Earth. */
const WHOLE = 1.5;
/** View until the user is found, when the address holds none: the Earth, on the side where it is the time of their clock, and in the north, where most land is. */
const EARTH = { center: [-new Date().getTimezoneOffset() / 4, 30] as LonLat, zoom: WHOLE };
/** Zoom that shows the hikes around the user. */
const AROUND = 11.5;
/** Age up to which a position that is already known will do, in milliseconds. */
const RECENT = 600_000;

/** Opens the map where the user is, unless it moved in the meantime. */
function startAtUser(map: MapLibre) {
  let moved = false;
  map.once("movestart", () => { moved = true; });
  navigator.geolocation?.getCurrentPosition(({ coords }) => {
    if (!moved) map.jumpTo({ center: [coords.longitude, coords.latitude], zoom: AROUND });
  }, () => {}, { maximumAge: RECENT });
}

/** Sources that are not layers of the map. */
const CREDITS = [
  '<a href="https://www.ecmwf.int/en/forecasts/datasets/open-data">ECMWF</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)',
  '<a href="https://opencellid.org">OpenCelliD</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>)',
  'Tiles by <a href="https://tiles.openstreetmap.us">OSM US</a>',
  '<a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a>', '<a href="https://photon.komoot.io">Photon</a>', '<a href="https://open-meteo.com">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)',
];
/** Pixels drawn for each point of the screen, at most. Phones have more, but nobody sees them. */
const SHARPEST = 2;
/** How long the credits stay open, in milliseconds. */
const CREDITS_TIME = 5000;

/** Tiles kept out of view, for each one that would cover the screen from above. A view up to the horizon has several times as many. */
const KEPT = 10;

interface Settings {
  container: HTMLElement;
  /** Where the buttons go, then the scale and the credits. */
  tools: HTMLElement;
  credits: HTMLElement;
  style: StyleSpecification;
  /** Layers of our own at this moment, each with the one it goes under. */
  layers: () => (readonly [layer: CustomLayerInterface, next: string])[];
  /** Buttons that go above the one that finds the user. */
  buttons: HTMLElement;
  scale: HTMLElement;
  /** Link that goes after the credits. */
  legal: string;
  /** When the map can be seen, as something else hides it first. */
  shown: Promise<void>;
  /** Told where the user is, then `null` once nobody asks. */
  onFound: (position: Sent | null) => void;
  /** Place to start from. Without any, nor one in the address, the map starts where the user is. */
  center?: LonLat;
  zoom?: number;
}

/** The map with its controls and gestures, and what makes it follow the user. It knows nothing of the rest of the interface. */
export function createMap({ container, tools, credits, style, layers, buttons, scale, legal, shown, onFound, center, zoom }: Settings) {
  const placed = !!center || !!location.hash;
  const map = new MapLibre({
    container, style, ...EARTH, ...(center && { center, zoom }), minZoom: WHOLE, maxZoom: FINEST, maxPitch: MAX_PITCH, hash: true, maxTileCacheZoomLevels: KEPT,
    attributionControl: false, pixelRatio: Math.min(devicePixelRatio, SHARPEST),
    // The ground gets its details all along a zoom, and not only at its end.
    cancelPendingTileRequestsWhileZooming: false,
    // Smoothing the edges takes a fifth of the time of the ground, and dense screens hardly show it.
    canvasContextAttributes: { antialias: devicePixelRatio < SHARPEST },
  });
  adapt(map);
  if (!placed) startAtUser(map);
  // The colors of what is on the map, for the style sheets.
  for (const [name, color] of [["--ink", INK], ["--paper", PAPER], ["--own", OWN_COLOR]]) document.documentElement.style.setProperty(name, color);

  const added = new Set<string>();
  /** Puts our layers in the style. */
  const arrange = () => {
    const now = layers();
    for (const id of added) {
      if (now.some(([layer]) => layer.id === id)) continue;
      if (map.getLayer(id)) map.removeLayer(id);
      added.delete(id);
    }
    // A new style drops the layers it does not know, or puts its own above them.
    for (const [layer, next] of now) {
      const order = map.getLayersOrder();
      if (!order.includes(next)) break;
      added.add(layer.id);
      if (!order.includes(layer.id)) map.addLayer(layer, next);
      else if (order[order.indexOf(next) - 1] !== layer.id) map.moveLayer(layer.id, next);
    }
    keepDetail(map);
  };
  map.on("styledata", arrange);
  const thinLines = () => map.setGlobalStateProperty("thickness", thicknessAt(map.getPitch()));
  map.once("style.load", thinLines);
  map.on("pitchend", thinLines);

  hang(map, new NavigationControl({ visualizePitch: true }), tools);
  const { buttons: group, follow } = addLocate(map, tools, onFound);
  group.prepend(buttons);
  credits.append(scale);
  map.once("remove", () => scale.remove());
  const sources = hang(map, new AttributionControl({ compact: true, customAttribution: [...CREDITS, legal] }), credits);
  // The credits are read once, then fold behind their button.
  let folding: ReturnType<typeof setTimeout>;
  shown.then(() => { folding = setTimeout(() => sources.classList.remove("maplibregl-compact-show"), CREDITS_TIME); });
  map.once("remove", () => clearTimeout(folding));
  return { map, follow, arrange };
}
