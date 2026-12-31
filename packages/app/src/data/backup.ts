import {
  array,
  boolean,
  literal,
  nullable,
  number,
  object,
  optional,
  string,
  tuple,
} from "zod/mini";
import type { Saved } from "./saved.ts";
import { unpack } from "./trace.ts";

/** What a file of all the hikes holds. It changes with the way that they are kept. */
const Backup = object({
  app: literal("hikairn"),
  version: literal(2),
  hikes: array(
    object({
      id: string(),
      name: string(),
      made: number(),
      trace: string(),
      outing: optional(boolean()),
      stops: array(tuple([number(), number()])),
      summary: object({
        distance: number(),
        ascent: number(),
        descent: number(),
        hours: optional(number()),
        grade: nullable(number()),
        estimated: boolean(),
      }),
    }),
  ),
});

export const writeBackup = (hikes: Saved[]) =>
  JSON.stringify({
    app: "hikairn",
    version: 2,
    hikes: hikes.map((hike) => ({
      ...hike,
      trace: btoa(Array.from(hike.trace, (byte) => String.fromCharCode(byte)).join("")),
    })),
  });

/** Hikes of such a file. Anything else is an error, so that nothing broken is ever kept. */
export const readBackup = (content: string): Saved[] =>
  Backup.parse(JSON.parse(content)).hikes.map((hike) => {
    const trace = Uint8Array.from(atob(hike.trace), (letter) => letter.charCodeAt(0));
    unpack(trace);
    return { ...hike, trace };
  });
