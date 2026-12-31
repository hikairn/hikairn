import { classifyRings } from "@mapbox/vector-tile";
import {
  BUILDINGS_GRID,
  type BuildingShapes,
  CORNER_SIZE,
  HEIGHT_UNIT,
  SIDE_UNIT,
} from "@hikairn/engine/scene/source";
import earcut, { flatten } from "earcut";
import { AREA, featuresOf, mapTiles, readLayers } from "./vectorTiles.ts";
import { MAP_TILES_ZOOM } from "../zooms.ts";

/** Height in meters of the buildings that nobody measured. */
const USUAL = 5;

type Point = [x: number, y: number];

/** Builds the shapes of a tile, one building after the other. */
class Shapes {
  readonly corners: number[] = [];
  readonly triangles: number[] = [];

  /**
   * Raises a polygon, whose first ring is its outline and the others its courtyards, between two
   * heights in meters.
   */
  add(rings: Point[][], bottom: number, top: number) {
    const [outline] = rings;
    const middle = [0, 1].map(
      (axis) => outline.reduce((sum, point) => sum + point[axis], 0) / outline.length,
    );
    /** Adds a corner, with the side that it faces unless it belongs to a roof, and gives its number. */
    const corner = (x: number, y: number, height: number, east = 0, south = 0) =>
      this.corners.push(
        x,
        y,
        middle[0],
        middle[1],
        height * HEIGHT_UNIT,
        east * SIDE_UNIT,
        south * SIDE_UNIT,
        0,
      ) /
        CORNER_SIZE -
      1;

    const { vertices, holes } = flatten(rings);
    const roof = this.corners.length / CORNER_SIZE;
    for (const [x, y] of rings.flat()) corner(x, y, top);
    for (const at of earcut(vertices, holes)) this.triangles.push(roof + at);

    for (const ring of rings)
      ring.forEach(([x, y], i) => {
        const [nextX, nextY] = ring[(i + 1) % ring.length];
        const length = Math.hypot(nextX - x, nextY - y);
        if (!length || isCut(x, nextX) || isCut(y, nextY)) return;
        const [east, south] = [(nextY - y) / length, (x - nextX) / length];
        const [a, b] = [
          corner(x, y, bottom, east, south),
          corner(nextX, nextY, bottom, east, south),
        ];
        const [c, d] = [corner(x, y, top, east, south), corner(nextX, nextY, top, east, south)];
        this.triangles.push(a, b, c, c, b, d);
      });
  }
}

/** Tiles cut buildings a little beyond their sides, which makes no wall. */
const isCut = (from: number, to: number) => from === to && (from < 0 || from > BUILDINGS_GRID);

/** Walls and roofs of the buildings of a tile, or `null` where there are none. */
export async function loadBuildings(x: number, y: number): Promise<BuildingShapes | null> {
  const { building: layer } = await readLayers(await mapTiles(), MAP_TILES_ZOOM, x, y);
  if (!layer) return null;
  const shapes = new Shapes();
  const scale = BUILDINGS_GRID / layer.extent;
  for (const feature of featuresOf(layer, AREA)) {
    const {
      render_height: top = USUAL,
      render_min_height: bottom = 0,
      hide_3d: hidden,
    } = feature.properties;
    if (hidden) continue;
    for (const polygon of classifyRings(feature.loadGeometry())) {
      // The last point of a ring repeats the first.
      shapes.add(
        polygon.map((ring) => ring.slice(0, -1).map(({ x, y }): Point => [x * scale, y * scale])),
        Number(bottom),
        Number(top),
      );
    }
  }
  const { corners, triangles } = shapes;
  return triangles.length
    ? { corners: Int16Array.from(corners), triangles: Uint32Array.from(triangles) }
    : null;
}
