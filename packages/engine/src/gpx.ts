import { gpx } from "@tmcw/togeojson";
import type { LonLat, Point } from "./track.ts";

/** Reads the tracks of a GPX document, or its routes, as a single line. */
export function parseGpx(document: Document): { name?: string; line: LonLat[] } {
  const features = gpx(document).features.flatMap(({ geometry, properties }) => {
    if (geometry?.type === "LineString") return [{ properties, line: geometry.coordinates }];
    if (geometry?.type === "MultiLineString")
      return [{ properties, line: geometry.coordinates.flat() }];
    return [];
  });
  const tracks = features.filter(({ properties }) => properties?._gpxType === "trk");
  const chosen = tracks.length ? tracks : features;
  return {
    name: chosen[0]?.properties?.name,
    line: chosen.flatMap(({ line }) => line.map(([lon, lat]): LonLat => [lon, lat])),
  };
}

const escape = (text: string) =>
  text.replace(/[<>&"']/g, (character) => `&#${character.charCodeAt(0)};`);

export function toGpx(name: string, points: Point[]): string {
  const rows = points.map(
    ([lon, lat, elevation]) =>
      `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${elevation.toFixed(1)}</ele></trkpt>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="hikairn" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>${escape(name)}</name><trkseg>
${rows.join("\n")}
</trkseg></trk>
</gpx>
`;
}
