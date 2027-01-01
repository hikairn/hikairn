import { type Bounds, FINEST, type LonLat, TILE_SIZE } from "@hikairn/engine";
import contour from "maplibre-contour";
import {
  addProtocol,
  AttributionControl,
  type CustomLayerInterface,
  Map as MapLibre,
  NavigationControl,
  type PaddingOptions,
  setWorkerUrl,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { ROOM } from "../data/memory.ts";
import type { Sent } from "../data/link.ts";
import { RELIEF_TILES } from "../data/sources.ts";
import { INK, OWN_COLOR, PAPER } from "../colors.ts";
import { SOURCES } from "../legal.ts";
import { measuresOf, type Units } from "../units.ts";
import { givesRoom } from "../ui/room.ts";
import { CONTOUR_RELIEF, CONTOURS } from "./contours.ts";
import { addLocate } from "./locate.ts";
import { adapt, hang, keepDetail } from "./maplibre/index.ts";
import { drawPhoto } from "./photos.ts";
import { thicknessAt } from "./style/index.ts";
import { MAX_PITCH } from "./useLevel.ts";

setWorkerUrl(workerUrl);

/** Heights of a tile of relief, in bytes. */
const HEIGHTS = 4 * TILE_SIZE ** 2;
const contours = new contour.DemSource({
  url: RELIEF_TILES,
  encoding: "terrarium",
  ...CONTOUR_RELIEF,
  sparse: true,
  worker: true,
  cacheSize: ROOM / HEIGHTS,
});
contours.setupMaplibre({ addProtocol });
addProtocol("photo", drawPhoto);
/**
 * Address of the heights written on the stronger contour lines, worked out from the relief. The
 * scene draws the lines themselves.
 */
export const contourTiles = (units: Units) =>
  contours.contourProtocolUrl({
    multiplier: 1 / measuresOf(units).height.size,
    thresholds: Object.fromEntries(
      Object.entries(CONTOURS[units]).map(([zoom, [, strong]]) => [zoom, strong]),
    ),
  });

/** Least zoom, which shows the whole Earth. */
const WHOLE = 1.5;
/**
 * View until the user is found, when the address holds none: the Earth, on the side where it is the
 * time of their clock, and in the north, where most land is.
 */
const EARTH = { center: [-new Date().getTimezoneOffset() / 4, 30] as LonLat, zoom: WHOLE };

const linkTo = (name: string, address: string) => `<a href="${address}">${name}</a>`;
/** Sources to name here. The tiles of the base map name the two others by themselves. */
const CREDITS = SOURCES.filter(({ id }) => !["openstreetmap", "base"].includes(id)).map(
  ({ name, address, license }) =>
    linkTo(name, address) + (license ? ` (${linkTo(license.name, license.address)})` : ""),
);
/** Pixels drawn for each point of the screen, at most. Phones have more, but nobody sees them. */
const SHARPEST = 2;
/** How long the credits stay open, in milliseconds. */
const CREDITS_TIME = 5000;

/**
 * Tiles kept out of view, for each one that would cover the screen from above. A view up to the
 * horizon has several times as many.
 */
const KEPT = 10;

interface Settings {
  container: HTMLElement;
  /** Where the buttons go, then the scale and the credits. */
  tools: HTMLElement;
  credits: HTMLElement;
  /** Space that the rest of the screen takes on each side of a map, in pixels. */
  clearance: (map: MapLibre) => Required<PaddingOptions>;
  style: StyleSpecification;
  /** Layers of our own at this moment, each with the one it goes under. */
  layers: () => (readonly [layer: CustomLayerInterface, next: string])[];
  /** Buttons for what the map shows, which go under those that move it. */
  buttons: HTMLElement;
  scale: HTMLElement;
  /** What the buttons of MapLibre do, by the names that it gives them. */
  help: Record<string, string>;
  /** Link that goes after the credits. */
  legal: string;
  /** When the map can be seen, as something else hides it first. */
  shown: Promise<void>;
  /** Told where the user is, each time that this changes. */
  onFound: (position: Sent) => void;
  /**
   * View to start from, if someone sent one. Without any, nor one in the address, the map starts
   * where the user is.
   */
  start: { center: LonLat; zoom: number } | { bounds: Bounds } | null;
}

/**
 * The map with its controls and gestures, and what makes it follow the user. It knows nothing of
 * the rest of the interface.
 */
export function createMap({
  container,
  tools,
  credits,
  clearance,
  style,
  layers,
  buttons,
  scale,
  help,
  legal,
  shown,
  onFound,
  start,
}: Settings) {
  const placed = !!location.hash;
  const map = new MapLibre({
    container,
    style,
    ...EARTH,
    ...start,
    minZoom: WHOLE,
    maxZoom: FINEST,
    maxPitch: MAX_PITCH,
    hash: true,
    maxTileCacheZoomLevels: KEPT,
    attributionControl: false,
    locale: help,
    pixelRatio: Math.min(devicePixelRatio, SHARPEST),
    doubleClickZoom: false,
    // The ground gets its details all along a zoom.
    cancelPendingTileRequestsWhileZooming: false,
    // Smoothing the edges takes a fifth of the time of the ground, and dense screens hardly show
    // it.
    canvasContextAttributes: { antialias: devicePixelRatio < SHARPEST },
  });
  adapt(map, () => clearance(map));
  // A click acts at once, so the second one of a double click would touch what the first one has
  // just brought.
  map.getContainer().addEventListener(
    "click",
    (event) => {
      if (event.detail > 1) event.stopPropagation();
    },
    true,
  );
  // The colors of what is on the map, for the style sheets.
  for (const [name, color] of [
    ["--ink", INK],
    ["--paper", PAPER],
    ["--own", OWN_COLOR],
  ])
    document.documentElement.style.setProperty(name, color);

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

  const moving = hang(map, new NavigationControl(), tools);
  const follow = addLocate(map, moving, placed, onFound);
  tools.append(buttons);
  map.once("remove", () => buttons.remove());
  credits.append(scale);
  map.once("remove", () => scale.remove());
  const sources = hang(
    map,
    new AttributionControl({ compact: true, customAttribution: [...CREDITS, legal] }),
    credits,
  );
  const text = sources.querySelector(".maplibregl-ctrl-attrib-inner")!;
  text.classList.add("gives-room");
  map.once("remove", givesRoom(text)!);
  // The credits are read once, then fold behind their button.
  let folding: ReturnType<typeof setTimeout>;
  shown.then(() => {
    folding = setTimeout(() => sources.classList.remove("maplibregl-compact-show"), CREDITS_TIME);
  });
  map.once("remove", () => clearTimeout(folding));
  return { map, follow, arrange };
}
