import {
  array,
  base64,
  boolean,
  type infer as Infer,
  literal,
  maxLength,
  minLength,
  nullable,
  number,
  object,
  optional,
  string,
  tuple,
} from "zod/mini";
import type { Saved } from "./saved.ts";
import { traceIn } from "./trace.ts";

/** Letters of a name, and of a trace: more than a walk of a week takes. */
const [NAME, TRACE] = [200, 2 ** 20];

/** A hike as text, in a file as on its way to the server. */
export const Written = object({
  id: string().check(maxLength(64)),
  name: string().check(maxLength(NAME)),
  made: number(),
  trace: base64().check(minLength(1), maxLength(TRACE)),
  outing: optional(boolean()),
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

/** It changes with the way that hikes are kept. */
export const VERSION = 2;
/** What a file of all the hikes holds. */
export const Backup = object({
  app: literal("hikairn"),
  version: literal(VERSION),
  hikes: array(Written),
});
export type Backup = Infer<typeof Backup>;

export const write = (hike: Saved): Written => ({
  ...hike,
  // A file can give a name of any length.
  name: hike.name.slice(0, NAME),
  trace: hike.trace.toBase64(),
});
export const read = (written: Written): Saved => ({ ...written, trace: traceIn(written.trace) });
