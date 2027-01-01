import type { GeoJSONSourceSpecification, LayerSpecification } from "maplibre-gl";
import type { Theme } from "../../theme.ts";
import { rivers } from "./lines.ts";
import { type Palette, palettes } from "./palettes.ts";

/** Where buildings stand, on the drawn map as on the photos. */
const buildings = (color: string): LayerSpecification => ({
  id: "building",
  type: "fill",
  source: "map",
  "source-layer": "building",
  paint: { "fill-color": color },
});

/**
 * All that lies south of 60 degrees. OpenStreetMap only tells what is no ice there, and the map
 * only knows the ice from far away.
 */
export const ANTARCTICA: GeoJSONSourceSpecification = {
  type: "geojson",
  data: {
    type: "Polygon",
    coordinates: [
      [
        [-180, -90],
        [180, -90],
        [180, -60],
        [-180, -60],
        [-180, -90],
      ],
    ],
  },
};

/** All that the drawn map paints on the ground. */
function drawnGround(colors: (typeof palettes)[Theme]): LayerSpecification[] {
  const base = { source: "map" } as const;
  const landcover = { ...base, type: "fill", "source-layer": "landcover" } as const;
  const ice = { "fill-color": colors.ice, "fill-antialias": false };
  return [
    { id: "antarctica", type: "fill", source: "antarctica", paint: ice },
    {
      ...landcover,
      id: "land",
      filter: ["!=", ["get", "class"], "ice"],
      // One layer for all, as each one takes time in every picture.
      paint: {
        "fill-color": [
          "match",
          ["get", "class"],
          "wood",
          colors.wood,
          "rock",
          colors.rock,
          "sand",
          colors.sand,
          colors.grass,
        ],
        "fill-antialias": false,
      },
    },
    {
      ...base,
      id: "town",
      type: "fill",
      "source-layer": "landuse",
      filter: ["==", ["get", "class"], "residential"],
      paint: { "fill-color": colors.town },
    },
    {
      ...base,
      id: "water",
      type: "fill",
      "source-layer": "water",
      paint: { "fill-color": colors.water },
    },
    // Shelves of ice float on the sea.
    {
      ...landcover,
      id: "ice",
      filter: ["==", ["get", "class"], "ice"],
      paint: ice,
    },
    ...rivers(colors.water),
    buildings(colors.building),
  ];
}

/** What lies on the ground, drawn or as photos show it. */
export const groundOf = (palette: Palette): LayerSpecification[] =>
  palette === "satellite"
    ? [
        { id: "photos", type: "raster", source: "photos", paint: { "raster-fade-duration": 0 } },
        buildings(palettes.satellite.building),
      ]
    : drawnGround(palettes[palette]);
