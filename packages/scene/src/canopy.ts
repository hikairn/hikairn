import { TILE_SIZE } from "@rando/engine";
import { COVER_FINEST } from "./source.ts";

/** Woods too far for each tree to be drawn: a rough surface, as high as their trees were measured. */
export const canopyShader = `
struct Canopy {
  /** Share of the pixel that it takes. */
  float share;
  vec3 normal;
  /** Share of the sun and of the sky that gets between the trees. */
  vec2 light;
};

/** Finest level that knows the trees. */
float coverLevel() { return max(log2(u_pixels / ${(TILE_SIZE * 2 ** COVER_FINEST).toFixed(1)}), 0.0); }

/** Share of a wood that trees do not already hide, with what it shows. */
Canopy canopyAt(vec2 place, Ground ground, float level, float shown) {
  Canopy canopy = Canopy((1.0 - shown) * woodOf(ground.cover.g), ground.normal, vec2(1.0));
  if (canopy.share == 0.0) return canopy;
  level = clamp(max(level, coverLevel()), 0.0, float(LEVELS - 1));
  float metres = pixelMetres(place, 0) * exp2(level);
  vec2 aside = vec2(metres / metresAt(place), 0.0);
  float west = coverAt(place - aside.xy, level).g, east = coverAt(place + aside.xy, level).g;
  float north = coverAt(place - aside.yx, level).g, south = coverAt(place + aside.yx, level).g;
  canopy.normal = normalize(ground.normal - vec3(east - west, south - north, 0.0) / (2.0 * metres));
  // What stands lower than its surroundings gets less light, as far as trees are tall for the distance to them.
  float over = ground.cover.g - 0.25 * (west + east + north + south);
  canopy.light = mix(vec2(0.45, 0.5), vec2(1.0), smoothstep(-0.35, 0.25, over / max(ground.cover.g, metres)));
  return canopy;
}`;
