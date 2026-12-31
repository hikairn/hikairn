import {
  array,
  boolean,
  type infer as Infer,
  literal,
  maxLength,
  nullable,
  number,
  object,
  optional,
  string,
  tuple,
} from "zod/mini";
import type { Saved } from "./saved.ts";
import { unpack } from "./trace.ts";

/** Letters of a name, and of a trace: more than a walk of a week takes. */
const [NAME, TRACE] = [200, 2 ** 20];

/** A hike as text, in a file as on its way to the server. */
export const Written = object({
  id: string().check(maxLength(64)),
  name: string().check(maxLength(NAME)),
  made: number(),
  trace: string().check(maxLength(TRACE)),
  outing: optional(boolean()),
  shared: optional(boolean()),
  stops: array(tuple([number(), number()])).check(maxLength(1000)),
  summary: object({
    distance: number(),
    ascent: number(),
    descent: number(),
    hours: optional(number()),
    grade: nullable(number()),
    estimated: boolean(),
  }),
});
export type Written = Infer<typeof Written>;

/** What a file of all the hikes holds. It changes with the way that they are kept. */
export const Backup = object({
  app: literal("hikairn"),
  version: literal(2),
  hikes: array(Written),
});
export type Backup = Infer<typeof Backup>;

export const write = (hike: Saved): Written => ({
  ...hike,
  trace: btoa(Array.from(hike.trace, (byte) => String.fromCharCode(byte)).join("")),
});

/** Fails when the trace is damaged, so that nothing broken is ever kept. */
export function read(written: Written): Saved {
  const trace = Uint8Array.from(atob(written.trace), (letter) => letter.charCodeAt(0));
  unpack(trace);
  return { ...written, trace };
}
