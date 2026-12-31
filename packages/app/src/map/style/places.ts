import type { ExpressionSpecification } from "maplibre-gl";
import * as binoculars from "lucide-react/icons/binoculars";
import * as bus from "lucide-react/icons/bus-front";
import * as cableCar from "lucide-react/icons/cable-car";
import * as droplet from "lucide-react/icons/droplet";
import * as house from "lucide-react/icons/house";
import * as mountain from "lucide-react/icons/mountain";
import * as tent from "lucide-react/icons/tent";
import * as train from "lucide-react/icons/train-front";
import * as video from "lucide-react/icons/video";
import * as warehouse from "lucide-react/icons/warehouse";
import { INK } from "../../colors.ts";

/** Start of the name of the picture of a place, before its kind. */
export const PLACE_ICON = "place-";
/** The shapes of an SVG, in a square of 24. */
export type Drawing = readonly (readonly [shape: string, about: Record<string, string>])[];
/** Drawing of an icon of the app, whose library gives it without telling its type. */
const drawingOf = (icon: object) => (icon as { __iconData: { node: Drawing } }).__iconData.node;
/** What a place looks like: a drawing on a disc. Its name is only written for those that one looks for by name. */
interface PlaceLook {
  drawing: Drawing;
  color: string;
  named?: boolean;
}

/** One color for each family, none of them being that of a trail, of a park or of the user. */
const [SLEEP, WATER, TRAVEL, SIGHT, ROCK] = ["#8a4b16", "#1769c2", INK, "#0b7a7d", "#56616d"];
const PARKING: Drawing = [["path", { d: "M8 19V5h5a4.5 4.5 0 0 1 0 9H8" }]];
/** The way over a ridge, between its two sides. */
const COL: Drawing = [["path", { d: "M2 6C7 6 7 17 12 17S17 6 22 6" }]];

/** Places that serve hikers, in the order in which they get the room. To show another one, add it here, with its name in `places` of each language. */
const SERVICES = {
  alpine_hut: { drawing: drawingOf(house), color: SLEEP, named: true },
  wilderness_hut: { drawing: drawingOf(house), color: SLEEP, named: true },
  camp_site: { drawing: drawingOf(tent), color: SLEEP, named: true },
  lift: { drawing: drawingOf(cableCar), color: TRAVEL, named: true },
  station: { drawing: drawingOf(train), color: TRAVEL, named: true },
  viewpoint: { drawing: drawingOf(binoculars), color: SIGHT, named: true },
  shelter: { drawing: drawingOf(warehouse), color: SLEEP },
  drinking_water: { drawing: drawingOf(droplet), color: WATER },
  bus_stop: { drawing: drawingOf(bus), color: TRAVEL },
  parking: { drawing: PARKING, color: TRAVEL },
} satisfies Record<string, PlaceLook>;
/** The same with those that come from elsewhere than the base map. */
export const PLACES: Record<string, PlaceLook> = {
  ...SERVICES,
  peak: { drawing: drawingOf(mountain), color: ROCK }, volcano: { drawing: drawingOf(mountain), color: ROCK }, saddle: { drawing: COL, color: ROCK },
  webcam: { drawing: drawingOf(video), color: SIGHT },
};

/** What the base map calls a place. Stations of trains and of lifts have the same name there. */
export const kindOf = ({ class: group, subclass }: Record<string, string | undefined>) => (group === "aerialway" && subclass === "station" ? "lift" : subclass ?? group ?? "");
const kind: ExpressionSpecification = ["case", ["all", ["==", ["get", "class"], "aerialway"], ["==", ["get", "subclass"], "station"]], "lift", ["to-string", ["get", "subclass"]]];

const kinds = Object.keys(SERVICES);
/** For the layer of these places: which ones, in which order, with which icon and which name. */
export const services = {
  filter: ["in", kind, ["literal", kinds]] as ExpressionSpecification,
  order: ["index-of", kind, ["literal", kinds]] as ExpressionSpecification,
  icon: ["concat", PLACE_ICON, kind] as ExpressionSpecification,
  nameOr: (name: ExpressionSpecification): ExpressionSpecification => ["match", kind, kinds.filter((kind) => PLACES[kind].named), name, ""],
};
