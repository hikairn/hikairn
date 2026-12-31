import { decode } from "@googlemaps/polyline-codec";
import { pack } from "./trace.ts";

/** The trace of a hike as the first versions kept it, a line of text without times. */
export const traceOfLine = (line: string) =>
  pack([decode(line).map(([lat, lon]) => ({ lat, lon }))]);
