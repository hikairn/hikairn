import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { expect, test } from "vitest";
import { createStyle, type Palette, palettes } from "../src/map/style/index.ts";
import { withOverlay } from "../src/map/overlay.ts";

test.each(Object.keys(palettes) as Palette[])("MapLibre accepts the %s style", (palette) => {
  const style = createStyle({ palette, locale: "en", units: "metric", contourTiles: "contours://{z}/{x}/{y}", pitch: 0, flat: false, hidden: ["webcam", "line/tunnel"] });
  expect(validateStyleMin(withOverlay(style))).toEqual([]);
});
