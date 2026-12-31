import type { ExpressionSpecification, FilterSpecification, LayerSpecification } from "maplibre-gl";
import { INK, PAPER } from "../../colors.ts";
import type { palettes } from "./palettes.ts";

/** Degrees from which lines get thinner, then those of each step, as all is painted again then, and what each one takes away. */
const [THINNER_FROM, THINNER_STEP, THINNER_BY] = [40, 10, 1 / 8];
/** Lines are painted on the ground, so a slope seen from the side widens them. They get thinner as the map tilts, down to half. */
export const thicknessAt = (pitch: number) => 1 - Math.max(0, Math.round((pitch - THINNER_FROM) / THINNER_STEP)) * THINNER_BY;
const thin = (width: number | ExpressionSpecification): ExpressionSpecification => ["*", width, ["global-state", "thickness"]];

/** Line width that grows with the zoom, given as pairs of zoom and width. */
export const byZoom = (...stops: number[]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.4], ["zoom"], ...stops.map((stop, i) => (i % 2 ? thin(stop) : stop))] as unknown as ExpressionSpecification;

/** Roads, from the smallest, with the pairs of zoom and width of each kind. */
const ROADS = { minor: { classes: ["minor", "service"], width: [11, 0.5, 16, 6] }, major: { classes: ["motorway", "trunk", "primary", "secondary", "tertiary"], width: [7, 0.6, 16, 11] } };
/** Width of the edge on each side of a road, in pixels. */
const ROAD_EDGE = 0.8;
const [RAILWAYS, LIFTS] = [["rail"], ["aerialway"]];

/**
 * Lines that must be told apart at once, on any ground: a color between two edges, then marks along it, as dashes in their own widths, which are so
 * many times that of the line. As on most maps for hikers, a railway is a black and white band. A band in red goes under what is seen.
 */
export const BANDS = {
  tunnel: { base: PAPER, edge: INK, mark: "#e3221c", cap: "butt", dashes: [2.5, 2.5], wide: 1 },
  railway: { base: PAPER, edge: INK, mark: INK, cap: "butt", dashes: [2.5, 2.5], wide: 1 },
  lift: { base: INK, edge: PAPER, mark: INK, cap: "round", dashes: [0, 3], wide: 3 },
} as const;
/** Width of these lines, as pairs of zoom and width, then that of each of their edges. */
const [BAND, BAND_EDGE] = [[10, 1.2, 13, 2.5, 16, 4.5], 1.2];

/** Whether a line runs through a mountain, or not. */
const tunnel = (is: boolean): ExpressionSpecification => [is ? "==" : "!=", ["get", "brunnel"], "tunnel"];
/** Roads, railways and lifts of some classes, in the open or in tunnels. */
const linesOf = (classes: string[], under = false) => ({
  type: "line", source: "map", "source-layer": "transportation", filter: ["all", tunnel(under), ["in", ["get", "class"], ["literal", classes]]] satisfies FilterSpecification,
}) as const;

/** Lines of a color between two edges of another one. */
const edged = (id: string, lines: ReturnType<typeof linesOf>, color: string, edge: string, width: number[], edgeWidth: number): LayerSpecification[] => {
  const layout = { "line-cap": "round", "line-join": "round" } as const;
  return [
    { ...lines, id: `${id}-edge`, layout, paint: { "line-color": edge, "line-gap-width": byZoom(...width), "line-width": edgeWidth } },
    { ...lines, id, layout, paint: { "line-color": color, "line-width": byZoom(...width) } },
  ];
};

const band = (kind: keyof typeof BANDS, lines: ReturnType<typeof linesOf>): LayerSpecification[] => {
  const { base, edge, mark, cap, dashes, wide } = BANDS[kind];
  const width = BAND.map((stop, i) => (i % 2 ? stop * wide : stop));
  return [
    ...edged(kind, lines, base, edge, BAND, BAND_EDGE),
    { ...lines, id: `${kind}-marks`, layout: { "line-cap": cap }, paint: { "line-color": mark, "line-width": byZoom(...width), "line-dasharray": [...dashes] } },
  ];
};

/** Rivers, which go on in the pipes that lead them through mountains. */
export const rivers = (color: string): LayerSpecification[] => [false, true].map((under) => ({
  id: under ? "waterway-tunnel" : "waterway", type: "line", source: "map", "source-layer": "waterway", filter: tunnel(under),
  paint: { "line-color": color, "line-width": byZoom(9, 0.5, 15, 3), ...(under && { "line-dasharray": [2, 1.5] }) },
}));

/** All that one travels on. The photos already show the roads. */
export const waysOver = (colors: (typeof palettes)["light"] | null): LayerSpecification[] => [
  ...band("tunnel", linesOf([...RAILWAYS, ...LIFTS, ...(colors ? Object.values(ROADS).flatMap(({ classes }) => classes) : [])], true)),
  // Layers that came in at some zoom would have all the ground painted again there. These come with their tiles.
  ...(colors ? Object.entries(ROADS).flatMap(([id, { classes, width }]) => edged(id, linesOf(classes), colors.road, colors.roadEdge, width, ROAD_EDGE)) : []),
  ...band("railway", linesOf(RAILWAYS)),
  ...band("lift", linesOf(LIFTS)),
];
