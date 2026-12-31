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

/** What a file of all the hikes holds. It changes with the way that they are kept. */
const Backup = object({
  app: literal("hikairn"),
  version: literal(1),
  hikes: array(
    object({
      id: string(),
      name: string(),
      made: number(),
      line: string(),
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
  JSON.stringify({ app: "hikairn", version: 1, hikes });
/** Hikes of such a file. Anything else is an error, so that nothing broken is ever kept. */
export const readBackup = (content: string): Saved[] => Backup.parse(JSON.parse(content)).hikes;
