import { gpx } from "@tmcw/togeojson";
/** A place of a track, with what the device told there. */
export interface GpxPoint {
  lat: number;
  lon: number;
  ele?: number;
  /** In milliseconds since 1970. */
  time?: number;
}

/** Reads the tracks of a GPX document, or its routes, in parts between which they stopped. */
export function parseGpx(document: Document): { name?: string; parts: GpxPoint[][] } {
  const features = gpx(document).features.flatMap(({ geometry, properties }) => {
    if (geometry?.type !== "LineString" && geometry?.type !== "MultiLineString") return [];
    const isSingle = geometry.type === "LineString";
    const { times } = properties?.coordinateProperties ?? {};
    const [lines, moments] = isSingle
      ? [[geometry.coordinates], [times]]
      : [geometry.coordinates, times];
    const parts = (lines as number[][][]).map((line, i) =>
      line.map(([lon, lat, ele], j): GpxPoint => {
        const time = Date.parse(moments?.[i]?.[j]);
        return { lat, lon, ele, time: Number.isNaN(time) ? undefined : time };
      }),
    );
    return [{ properties, parts }];
  });
  const tracks = features.filter(({ properties }) => properties?._gpxType === "trk");
  const chosen = tracks.length ? tracks : features;
  return { name: chosen[0]?.properties?.name, parts: chosen.flatMap(({ parts }) => parts) };
}

const escape = (text: string) =>
  text.replace(/[<>&"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** Writes a track, with all that is known of its points, in parts between which it stopped. */
export function toGpx(name: string, parts: GpxPoint[][]): string {
  const write = ({ lat, lon, ele, time }: GpxPoint) =>
    [
      `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}">`,
      ele !== undefined && `<ele>${ele.toFixed(1)}</ele>`,
      time !== undefined && `<time>${new Date(time).toISOString()}</time>`,
      "</trkpt>",
    ]
      .filter(Boolean)
      .join("");
  const segments = parts.map((part) => `<trkseg>\n${part.map(write).join("\n")}\n</trkseg>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="hikairn" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>${escape(name)}</name>
${segments.join("\n")}
</trk>
</gpx>
`;
}
