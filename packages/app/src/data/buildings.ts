import { classifyRings } from "@mapbox/vector-tile";
import { BUILDINGS_GRID, type BuildingShapes, CORNER_SIZE, HEIGHT_UNIT, SIDE_UNIT } from "@hikairn/engine/scene/source";
import earcut from "earcut";
import { MAP_TILES_ZOOM } from "./sources.ts";
import { AREA, featuresOf, mapTiles, readLayers } from "./vectorTiles.ts";

/** Height in metres of the buildings that nobody measured. */
const USUAL = 5;

/** Walls and roofs of the buildings of a tile, or `null` where there are none. */
export async function loadBuildings(x: number, y: number): Promise<BuildingShapes | null> {
  const { building: layer } = await readLayers(await mapTiles(), MAP_TILES_ZOOM, x, y);
  if (!layer) return null;
  const corners: number[] = [];
  const triangles: number[] = [];
  const scale = BUILDINGS_GRID / layer.extent;
  for (const feature of featuresOf(layer, AREA)) {
    const { render_height: top = USUAL, render_min_height: bottom = 0, hide_3d: hidden } = feature.properties;
    if (hidden) continue;
    for (const polygon of classifyRings(feature.loadGeometry())) {
      // The last point of a ring repeats the first.
      const rings = polygon.map((ring) => ring.slice(0, -1).map((point) => [point.x * scale, point.y * scale]));
      const middle = [0, 1].map((axis) => rings[0].reduce((sum, point) => sum + point[axis], 0) / rings[0].length);
      const add = (point: number[], height: number, side = [0, 0]) =>
        corners.push(...point, ...middle, Number(height) * HEIGHT_UNIT, ...side.map((value) => value * SIDE_UNIT), 0) / CORNER_SIZE - 1;

      const holes = rings.slice(1).map((_, hole) => rings.slice(0, hole + 1).reduce((sum, ring) => sum + ring.length, 0));
      const roof = rings.flat().map((point) => add(point, Number(top)));
      triangles.push(...earcut(rings.flat(2), holes).map((corner) => roof[corner]));
      for (const ring of rings) {
        ring.forEach((from, j) => {
          const to = ring[(j + 1) % ring.length];
          // Tiles cut buildings a little beyond their sides, which makes no wall.
          if ([0, 1].some((axis) => from[axis] === to[axis] && (from[axis] < 0 || from[axis] > BUILDINGS_GRID))) return;
          const [east, south] = [to[0] - from[0], to[1] - from[1]];
          const length = Math.hypot(east, south);
          if (!length) return;
          const side = [south / length, -east / length];
          const [a, b, c, d] = [add(from, Number(bottom), side), add(to, Number(bottom), side), add(from, Number(top), side), add(to, Number(top), side)];
          triangles.push(a, b, c, c, b, d);
        });
      }
    }
  }
  return triangles.length ? { corners: Int16Array.from(corners), triangles: Uint32Array.from(triangles) } : null;
}
