import { featureFilter, validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import type { LayerSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { withOverlay } from "../src/map/overlay.ts";
import { createStyle, kindOf, type Palette, palettes } from "../src/map/style/index.ts";
import { PLACES } from "../src/map/style/places.ts";

type Options = Parameters<typeof createStyle>[0];
const styleOf = (options: Partial<Options> = {}) =>
  createStyle({
    palette: "light",
    locale: "en",
    units: "metric",
    contourTiles: "contours://{z}/{x}/{y}",
    pitch: 0,
    flat: true,
    hidden: [],
    ...options,
  });

describe("the style of the map", () => {
  it.each(Object.keys(palettes) as Palette[])(
    "is accepted by MapLibre with the %s colors, whatever the settings",
    (palette) => {
      for (const units of ["metric", "imperial"] as const)
        for (const flat of [true, false])
          for (const hidden of [[], ["webcam", "park", "line/tunnel", ...Object.keys(PLACES)]]) {
            expect(
              validateStyleMin(
                withOverlay(styleOf({ palette, units, flat, hidden, pitch: flat ? 0 : 60 })),
              ),
            ).toEqual([]);
          }
    },
  );
});

describe("the places of the map", () => {
  /** The kinds of some places that a layer shows, while the legend hides others. */
  const shown = (layer: string, places: Record<string, string | undefined>[], hidden: string[]) => {
    const { filter } = styleOf().layers.find(({ id }) => id === layer) as Extract<
      LayerSpecification,
      { type: "symbol" }
    >;
    const { filter: passes } = featureFilter(filter, `${layer}.filter`, { hidden });
    return places.filter((properties) => passes({ zoom: 14 }, { type: 1, properties })).map(kindOf);
  };

  it("show unless the legend hides them", () => {
    const summits = ["peak", "volcano", "saddle"].map((kind) => ({
      class: kind,
      name: "Tournette",
    }));
    expect(shown("peak", summits, [])).toEqual(["peak", "volcano", "saddle"]);
    expect(shown("peak", summits, ["saddle", "parking"])).toEqual(["peak", "volcano"]);
    const services = [
      { class: "lodging", subclass: "alpine_hut" },
      { class: "aerialway", subclass: "station" },
      { class: "railway", subclass: "station" },
      { class: "shop", subclass: "bakery" },
      { class: "shop" },
    ];
    expect(shown("poi", services, [])).toEqual(["alpine_hut", "lift", "station"]);
    expect(shown("poi", services, ["lift"])).toEqual(["alpine_hut", "station"]);
  });
});
