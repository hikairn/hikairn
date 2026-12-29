import { distancesOf, type LonLat, toTile, type Track, WORLD_ZOOM } from "@rando/engine";
import { fromGeojsonVt } from "@maplibre/vt-pbf";
import { levelAt, runs } from "../colours.ts";
import { mappedTrails, rateTile, readLinks } from "./trails.ts";

const EXTENT = 4096;

/** A stretch of trail that has the same colours from end to end. */
export interface Stretch {
  line: LonLat[];
  tags: {
    /** Steps in the ramp, or -1 when unknown. */
    grade: number;
    exposure: number;
    slope: number;
    /** Whether the grade comes from the relief and not from the map. */
    estimated: boolean;
    /** Whether the exposure could be higher. */
    coarse: boolean;
    /** Whether it is a road between trails. */
    road: boolean;
  };
}

const UNRATED: Stretch["tags"] = { grade: -1, exposure: -1, slope: -1, estimated: false, coarse: false, road: false };

/** Cuts a rated line wherever one of its colours changes. */
export function stretchesOf(track: Track): Stretch[] {
  const distances = distancesOf(track);
  const tagsAt = (i: number): Stretch["tags"] => {
    const [grade, exposure, slope] = (["grade", "exposure", "slope"] as const).map((mode) => levelAt(track, i, mode, distances));
    return { grade, exposure, slope, estimated: track.source[i] === "e", coarse: exposure >= 0 && track.coarse[i] === "1", road: false };
  };
  return runs(track.points.length - 1, (i) => Object.values(tagsAt(i)).join())
    .map(({ from, to }) => ({ line: track.points.slice(from, to + 1).map(([lon, lat]) => [lon, lat]), tags: tagsAt(from) }));
}

/** Trails are rated from the first zoom that has all the relief. Further away, they have the grade of the map. */
async function stretchesIn(zoom: number, x: number, y: number): Promise<Stretch[]> {
  if (zoom < WORLD_ZOOM) {
    return (await mappedTrails(zoom, x, y)).map(({ line, kind, grade = kind === "track" ? 1 : 0 }) => ({ line, tags: { ...UNRATED, grade: grade - 1 } }));
  }
  const [trails, links] = await Promise.all([rateTile(zoom, x, y), readLinks(zoom, x, y)]);
  return [...links.map((line) => ({ line, tags: { ...UNRATED, road: true } })), ...trails.filter(({ kind }) => kind !== "road").flatMap(stretchesOf)];
}

/** The trails of a tile with their levels, as a vector tile that the map draws by itself. */
export async function trailTile(zoom: number, x: number, y: number) {
  const features = (await stretchesIn(zoom, x, y)).map(({ line, tags }) => ({
    type: 2 as const, tags,
    geometry: [line.map((point) => {
      const [px, py] = toTile(point, zoom);
      return [Math.round((px - x) * EXTENT), Math.round((py - y) * EXTENT)] as [number, number];
    })],
  }));
  return fromGeojsonVt({ trails: { features } }, { version: 2, extent: EXTENT });
}
