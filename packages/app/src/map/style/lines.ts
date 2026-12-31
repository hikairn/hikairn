import type { ExpressionSpecification, FilterSpecification, LayerSpecification } from "maplibre-gl";
import { INK, PAPER } from "../../colors.ts";
import type { palettes } from "./palettes.ts";
import { shownUnless } from "./places.ts";

/**
 * Degrees from which lines get thinner, then those of each step, as all is painted again then, and
 * what each one takes away.
 */
const [THINNER_FROM, THINNER_STEP, THINNER_BY] = [40, 10, 1 / 8];
/**
 * Lines are painted on the ground, so a slope seen from the side widens them. They get thinner as
 * the map tilts, down to half.
 */
export const thicknessAt = (pitch: number) =>
  1 - Math.max(0, Math.round((pitch - THINNER_FROM) / THINNER_STEP)) * THINNER_BY;
const thin = (width: number | ExpressionSpecification): ExpressionSpecification => [
  "*",
  width,
  ["global-state", "thickness"],
];

/** Line width that grows with the zoom, given as pairs of zoom and width. */
export const byZoom = (...stops: number[]): ExpressionSpecification =>
  [
    "interpolate",
    ["exponential", 1.4],
    ["zoom"],
    ...stops.map((stop, i) => (i % 2 ? thin(stop) : stop)),
  ] as unknown as ExpressionSpecification;

/** Roads, from the smallest, with the pairs of zoom and width of each kind. */
const ROADS = {
  minor: { classes: ["minor", "service"], width: [11, 0.5, 16, 6] },
  major: {
    classes: ["motorway", "trunk", "primary", "secondary", "tertiary"],
    width: [7, 0.6, 16, 11],
  },
};
/** Width of the edge on each side of a road, in pixels. */
const ROAD_EDGE = 0.8;
const [RAILWAYS, LIFTS] = [["rail"], ["aerialway"]];

/**
 * Lines that must be told apart at once, on any ground: a color between two edges, then marks along
 * it. `line` and `marks` are their widths, compared to that of a band, and `dashes` are in widths
 * of the marks. As on most maps, a railway is black and white. What runs under the ground is red
 * and white, and the cable of a lift is thin, with a bar across it from time to time.
 */
export const BANDS = {
  tunnel: { base: PAPER, edge: INK, mark: "#e3221c", dashes: [2.5, 2.5], line: 1, marks: 1 },
  railway: { base: PAPER, edge: INK, mark: INK, dashes: [2.5, 2.5], line: 1, marks: 1 },
  lift: { base: INK, edge: PAPER, mark: INK, dashes: [0.18, 2.2], line: 0.4, marks: 2 },
} as const;
/** Name of these lines among what the map leaves out, as a lift is also a place. */
export const nameOfLine = (kind: keyof typeof BANDS) => `line/${kind}`;
/**
 * Zooms over which trails and these lines get wider, then their widths at both ends, in points,
 * with their edges and without them.
 */
export const GROWING = [10, 15] as const;
export const WAY_WIDTHS = { edge: [1.4, 4.7], line: [0.7, 2.6] } as const;
const growing = (width: (end: 0 | 1) => number): ExpressionSpecification => [
  "interpolate",
  ["linear"],
  ["zoom"],
  GROWING[0],
  thin(width(0)),
  GROWING[1],
  thin(width(1)),
];

/** Whether a line runs through a mountain, or not. */
const tunnel = (is: boolean): ExpressionSpecification => [
  is ? "==" : "!=",
  ["get", "brunnel"],
  "tunnel",
];
/** Roads, railways and lifts of some classes, in the open or in tunnels. */
const linesOf = (classes: string[], under = false) =>
  ({
    type: "line",
    source: "map",
    "source-layer": "transportation",
    filter: [
      "all",
      tunnel(under),
      ["in", ["get", "class"], ["literal", classes]],
    ] satisfies FilterSpecification,
  }) as const;

/** Lines of a color between two edges of another one. */
const edged = (
  id: string,
  lines: ReturnType<typeof linesOf>,
  color: string,
  edge: string,
  width: ExpressionSpecification,
  edgeWidth: number | ExpressionSpecification,
): LayerSpecification[] => {
  const layout = { "line-cap": "round", "line-join": "round" } as const;
  return [
    {
      ...lines,
      id: `${id}-edge`,
      layout,
      paint: { "line-color": edge, "line-gap-width": width, "line-width": edgeWidth },
    },
    { ...lines, id, layout, paint: { "line-color": color, "line-width": width } },
  ];
};

const band = (
  kind: keyof typeof BANDS,
  lines: ReturnType<typeof linesOf>,
): LayerSpecification[] => {
  const { base, edge, mark, dashes, line, marks } = BANDS[kind];
  const times = (by: number) => growing((end) => WAY_WIDTHS.line[end] * by);
  const layers: LayerSpecification[] = [
    ...edged(
      kind,
      lines,
      base,
      edge,
      times(line),
      growing((end) => (WAY_WIDTHS.edge[end] - WAY_WIDTHS.line[end]) / 2),
    ),
    {
      ...lines,
      id: `${kind}-marks`,
      paint: { "line-color": mark, "line-width": times(marks), "line-dasharray": [...dashes] },
    },
  ];
  return layers.map(
    (layer) =>
      ({
        ...layer,
        layout: { ...layer.layout, visibility: shownUnless(nameOfLine(kind)) },
      }) as LayerSpecification,
  );
};

/** Rivers, which go on in the pipes that lead them through mountains. */
export const rivers = (color: string): LayerSpecification[] =>
  [false, true].map((under) => ({
    id: under ? "waterway-tunnel" : "waterway",
    type: "line",
    source: "map",
    "source-layer": "waterway",
    filter: tunnel(under),
    paint: {
      "line-color": color,
      "line-width": byZoom(9, 0.5, 15, 3),
      ...(under && { "line-dasharray": [2, 1.5] }),
    },
  }));

/** All that one travels on. The photos already show the roads. */
export const waysOver = (colors: (typeof palettes)["light"] | null): LayerSpecification[] => [
  ...band(
    "tunnel",
    linesOf(
      [
        ...RAILWAYS,
        ...LIFTS,
        ...(colors ? Object.values(ROADS).flatMap(({ classes }) => classes) : []),
      ],
      true,
    ),
  ),
  // Layers that came in at some zoom would have all the ground painted again there. These come with
  // their tiles.
  ...(colors
    ? Object.entries(ROADS).flatMap(([id, { classes, width }]) =>
        edged(id, linesOf(classes), colors.road, colors.roadEdge, byZoom(...width), ROAD_EDGE),
      )
    : []),
  ...band("railway", linesOf(RAILWAYS)),
  ...band("lift", linesOf(LIFTS)),
];
