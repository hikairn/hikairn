import type { ExpressionSpecification } from "maplibre-gl";
import { INK } from "../../colors.ts";
import { GRID, signs } from "./signs.ts";

/** Start of the name of the picture of a place, before its kind. */
export const PLACE_ICON = "place-";

/**
 * What a place looks like: a sign of a color, or a white one on a plate of that color. All have the
 * same size.
 */
interface PlaceLook {
  sign: string;
  color: string;
  plate?: boolean;
  /** Whether its name is written, for those that one looks for by name. */
  named?: boolean;
}

/** One color for each family. Those of trails, of parks and of the user are left to them. */
const RELIEF = { color: INK };
const SLEEP = { color: "#8a4412" };
const WATER = { color: "#0a94c8" };
const SIGHT = { color: "#0b7a7d" };
/** Stations are black like their lines, and the rest is blue as on road signs. */
const [STATION, ROAD_SIGN] = [
  { color: INK, plate: true },
  { color: "#0a4fa8", plate: true },
];

/**
 * Places that serve hikers, in the order in which they get the room. To show another one, add it
 * here, with its name in `places` of each language.
 */
const SERVICES = {
  alpine_hut: { ...SLEEP, sign: signs.hut, named: true },
  wilderness_hut: { ...SLEEP, sign: signs.bivouac, named: true },
  camp_site: { ...SLEEP, sign: signs.tent, named: true },
  lift: { ...STATION, sign: signs.gondola, named: true },
  station: { ...STATION, sign: signs.train, named: true },
  viewpoint: { ...SIGHT, sign: signs.view, named: true },
  shelter: { ...SLEEP, sign: signs.shelter },
  drinking_water: { ...WATER, sign: signs.tap },
  bus_stop: { ...ROAD_SIGN, sign: signs.bus },
  parking: { ...ROAD_SIGN, sign: signs.parking },
} satisfies Record<string, PlaceLook>;
/** The same with those that come from elsewhere than this layer. */
export const PLACES: Record<string, PlaceLook> = {
  ...SERVICES,
  peak: { ...RELIEF, sign: signs.summit },
  volcano: { ...RELIEF, sign: signs.summit },
  saddle: { ...RELIEF, sign: signs.col },
  webcam: { ...SIGHT, sign: signs.camera },
};

/**
 * Points of the screen for the side of any sign, without its white edge, then for the edge, and for
 * the room and the corners of a plate.
 */
export const [SIZE, EDGE, ROOM, CORNER] = [16, 1.5, 2.5, 3.5];
/** Where a sign is drawn in its side: how far from it, and how many times larger than its grid. */
export const placing = ({ plate }: PlaceLook) => ({
  inset: plate ? ROOM : 0,
  scale: (SIZE - (plate ? 2 * ROOM : 0)) / GRID,
});

/** What the base map calls a place. Stations of trains and of lifts have the same name there. */
export const kindOf = ({ class: group, subclass }: Record<string, string | undefined>) =>
  group === "aerialway" && subclass === "station" ? "lift" : (subclass ?? group ?? "");
const kind: ExpressionSpecification = [
  "case",
  ["all", ["==", ["get", "class"], "aerialway"], ["==", ["get", "subclass"], "station"]],
  "lift",
  ["to-string", ["get", "subclass"]],
];

const HIDDEN: ExpressionSpecification = ["global-state", "hidden"];
/** Whether the map shows some places, by their kind. */
export const shows = (kind: ExpressionSpecification): ExpressionSpecification => [
  "!",
  ["in", kind, HIDDEN],
];
/** The same for a whole layer. */
export const shownUnless = (name: string) =>
  ["case", ["in", name, HIDDEN], "none", "visible"] as unknown as "visible";

const kinds = Object.keys(SERVICES);
/** For the layer of these places: which ones, in which order, with which icon and which name. */
export const services = {
  filter: ["all", ["in", kind, ["literal", kinds]], shows(kind)] as ExpressionSpecification,
  order: ["index-of", kind, ["literal", kinds]] as ExpressionSpecification,
  icon: ["concat", PLACE_ICON, kind] as ExpressionSpecification,
  nameOr: (name: ExpressionSpecification): ExpressionSpecification => [
    "match",
    kind,
    kinds.filter((kind) => PLACES[kind].named),
    name,
    "",
  ],
};
