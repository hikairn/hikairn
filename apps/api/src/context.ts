import { write } from "@hikairn/app/written";
import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { validator } from "hono/validator";
import { safeParse, type ZodMiniType } from "zod/mini";
import { hikes } from "./schema.ts";

export interface Env {
  DB: D1Database;
  TRACES: R2Bucket;
  ISSUER: string;
  SITES: string;
}

/** Who asks, and when they agreed to keep their heart rate here. */
interface Known {
  owner: number;
  heart: number | null;
  db: DrizzleD1Database;
}
export interface Context {
  Bindings: Env;
  Variables: Known;
}

/** Refuses with a word what the app would never send. */
export const checked = <Schema extends ZodMiniType>(schema: Schema) =>
  validator("json", (value, c) => {
    const { success, data } = safeParse(schema, value);
    return success ? data : c.json({ error: "unreadable" }, 400);
  });

/** The trace of a hike has the moment of its change in its name, so an older one never replaces it. */
export const nameOf = (owner: number, id: string, changed: number) =>
  `${owner}/${encodeURIComponent(id)}/${changed}`;

/** A hike with its trace, as text. */
export async function wholeOf({ TRACES }: Env, db: DrizzleD1Database, owner: number, id: string) {
  const hike = await db
    .select()
    .from(hikes)
    .where(and(eq(hikes.owner, owner), eq(hikes.id, id), eq(hikes.removed, false)))
    .get();
  const kept = hike && (await TRACES.get(nameOf(owner, id, hike.changed)));
  if (!kept) return null;
  const { name, made, outing, shared, stops, hours, changed } = hike;
  const { distance, ascent, descent, grade, estimated } = hike;
  return {
    changed,
    hike: write({
      id,
      name,
      made,
      trace: new Uint8Array(await kept.arrayBuffer()),
      ...(outing && { outing }),
      ...(shared && { shared }),
      stops: stops ?? [],
      summary: {
        distance,
        ascent,
        descent,
        ...(hours !== null && { hours }),
        grade,
        estimated,
      },
    }),
  };
}
