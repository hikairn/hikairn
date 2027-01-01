import { Preferences } from "@hikairn/app/preferences";
import type { Trace } from "@hikairn/app/trace";
import { Written, write } from "@hikairn/app/written";
import { and, count, eq, gt, lt, ne, sql } from "drizzle-orm";
import { type DrizzleD1Database, drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { validator } from "hono/validator";
import type { JWTVerifyGetKey } from "jose";
import {
  extend,
  int,
  minimum,
  object,
  pipe,
  safeParse,
  transform,
  type ZodMiniType,
} from "zod/mini";
import { clerkOf } from "./auth.ts";
import { hikes, traces, users } from "./schema.ts";

export interface Env {
  DB: D1Database;
  ISSUER: string;
  SITES: string;
}

/** When something was changed, in milliseconds. A clock that is ahead must not win for ever. */
const Moment = object({
  changed: pipe(
    int().check(minimum(0)),
    transform((changed) => Math.min(changed, Date.now())),
  ),
});
/** What is left of a hike that was removed. */
const NOTHING = {
  name: "",
  made: 0,
  outing: false,
  distance: 0,
  ascent: 0,
  descent: 0,
  hours: null,
  grade: null,
  estimated: false,
  stops: null,
};
/**
 * Most that one person keeps, as all share one database: bytes of traces and stops, which are about
 * 600 walks, then hikes with those that were removed.
 */
const [ROOM, MOST] = [1e6, 2000];

/**
 * Writes a change of a hike, unless a later one is already there. Tells whether it was written. One
 * without a trace is removed, which leaves nothing of a hike that never came here.
 */
async function change(
  db: DrizzleD1Database,
  owner: number,
  id: string,
  about: Omit<typeof hikes.$inferInsert, "owner" | "id" | "version" | "removed">,
  trace?: Trace,
) {
  const removed = !trace;
  const version = sql<number>`(select ${users.version} from ${users} where ${users.id} = ${owner})`;
  /** Whether this change is the one that is there now. */
  const isKept = sql`exists (select 1 from ${hikes} where ${hikes.owner} = ${owner}
    and ${hikes.id} = ${id} and ${hikes.changed} = ${about.changed} and ${hikes.removed} = ${removed})`;
  // All at once, so that no device can see the version without the hike, nor it without its trace.
  const [, written] = await db.batch([
    db
      .update(users)
      .set({ version: sql`${users.version} + 1` })
      .where(eq(users.id, owner)),
    removed
      ? db
          .update(hikes)
          .set({ version, removed, ...about })
          .where(and(eq(hikes.owner, owner), eq(hikes.id, id), lt(hikes.changed, about.changed)))
          .returning({ id: hikes.id })
      : db
          .insert(hikes)
          .values({ owner, id, version, removed, ...about })
          .onConflictDoUpdate({
            target: [hikes.owner, hikes.id],
            set: { version, removed, ...about },
            setWhere: gt(sql`excluded.changed`, hikes.changed),
          })
          .returning({ id: hikes.id }),
    trace
      ? db
          .insert(traces)
          .select(sql`select ${owner}, ${id}, ${trace} where ${isKept}`)
          .onConflictDoUpdate({
            target: [traces.owner, traces.id],
            set: { trace: sql`excluded.trace` },
          })
      : db.delete(traces).where(and(eq(traces.owner, owner), eq(traces.id, id), isKept)),
  ]);
  return written.length > 0;
}

/** The server of the accounts. Everyone only reaches what is theirs. */
export const createApp = (keysOf: (issuer: string) => JWTVerifyGetKey) => {
  /** Lets in those who are signed in, and gives a number to those who come for the first time. */
  const signedIn = createMiddleware<{
    Bindings: Env;
    Variables: { owner: number; db: DrizzleD1Database };
  }>(async (c, next) => {
    const { ISSUER, SITES, DB } = c.env;
    const token = c.req.header("Authorization")?.replace(/^Bearer /, "") ?? "";
    const clerk = await clerkOf(token, keysOf(ISSUER), ISSUER, SITES);
    if (!clerk) return c.json({ error: "signed out" }, 401);
    const db = drizzle(DB);
    const find = () => db.select({ id: users.id }).from(users).where(eq(users.clerk, clerk)).get();
    let user = await find();
    if (!user) {
      await db.insert(users).values({ clerk }).onConflictDoNothing();
      user = (await find())!;
    }
    c.set("owner", user.id);
    c.set("db", db);
    await next();
  });

  /** Refuses with a word what the app would never send. */
  const checked = <Schema extends ZodMiniType>(schema: Schema) =>
    validator("json", (value, c) => {
      const { success, data } = safeParse(schema, value);
      return success ? data : c.json({ error: "unreadable" }, 400);
    });

  return new Hono<{ Bindings: Env }>()
    .basePath("/api")
    .use(signedIn)

    /** What changed since a version, in order, without the traces. */
    .get("/hikes", async (c) => {
      const since = Number(c.req.query("since")) || 0;
      const found = await c.var.db
        .select()
        .from(hikes)
        .where(and(eq(hikes.owner, c.var.owner), gt(hikes.version, since)))
        .orderBy(hikes.version);
      return c.json(found.map((hike) => ({ ...hike, owner: undefined })));
    })

    /** A whole hike. */
    .get("/hikes/:id", async (c) => {
      const { owner, db } = c.var;
      const id = c.req.param("id");
      const found = await db
        .select()
        .from(hikes)
        .innerJoin(traces, and(eq(traces.owner, hikes.owner), eq(traces.id, hikes.id)))
        .where(and(eq(hikes.owner, owner), eq(hikes.id, id)))
        .get();
      if (!found) return c.json({ error: "not found" }, 404);
      const {
        hikes: hike,
        traces: { trace },
      } = found;
      const { name, made, outing, stops, hours } = hike;
      const { distance, ascent, descent, grade, estimated } = hike;
      return c.json({
        changed: hike.changed,
        hike: write({
          id,
          name,
          made,
          trace,
          ...(outing && { outing }),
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
      });
    })

    /** Keeps a hike, as it is new or was changed. */
    .put("/hikes/:id", checked(extend(Moment, { hike: Written })), async (c) => {
      const { owner, db } = c.var;
      const { changed, hike } = c.req.valid("json");
      const id = c.req.param("id");
      if (id !== hike.id) return c.json({ error: "unreadable" }, 400);
      // Only the devices read what is in it, which takes longer than this server is given.
      const trace = Uint8Array.fromBase64(hike.trace);
      const stops = hike.stops.length ? hike.stops : null;
      const others = await db
        .select({
          count: count(),
          bytes: sql<number>`coalesce(sum(coalesce(length(${traces.trace}), 0)
            + coalesce(length(${hikes.stops}), 0)), 0)`,
        })
        .from(hikes)
        .leftJoin(traces, and(eq(traces.owner, hikes.owner), eq(traces.id, hikes.id)))
        .where(and(eq(hikes.owner, owner), ne(hikes.id, id)))
        .get();
      const bytes = others!.bytes + trace.length + JSON.stringify(stops ?? "").length;
      if (bytes > ROOM || others!.count >= MOST) return c.json({ error: "no room" }, 403);

      const { hours = null, ...figures } = hike.summary;
      const isKept = await change(
        db,
        owner,
        id,
        {
          changed,
          name: hike.name,
          made: Math.round(hike.made),
          outing: !!hike.outing,
          ...figures,
          hours,
          stops,
        },
        trace,
      );
      return c.json({ kept: isKept });
    })

    /** Removes a hike, for all the devices. */
    .delete("/hikes/:id", checked(Moment), async (c) => {
      const { owner, db } = c.var;
      const id = c.req.param("id");
      const { changed } = c.req.valid("json");
      const isKept = await change(db, owner, id, { changed, ...NOTHING });
      return c.json({ kept: isKept });
    })

    /** What someone chose for themselves, whatever the device. */
    .get("/me", async (c) => {
      const { preferences, tuned } = (await c.var.db
        .select()
        .from(users)
        .where(eq(users.id, c.var.owner))
        .get())!;
      return c.json({ preferences, tuned });
    })

    /** Keeps the preferences of someone. */
    .put("/me/preferences", checked(extend(Moment, { preferences: Preferences })), async (c) => {
      const { changed: tuned, preferences } = c.req.valid("json");
      await c.var.db
        .update(users)
        .set({ preferences, tuned })
        .where(and(eq(users.id, c.var.owner), lt(users.tuned, tuned)));
      return c.json({ kept: true });
    })

    /** Forgets someone and all that is theirs. */
    .delete("/me", async (c) => {
      const { owner, db } = c.var;
      await db.batch([
        db.delete(traces).where(eq(traces.owner, owner)),
        db.delete(hikes).where(eq(hikes.owner, owner)),
        db.delete(users).where(eq(users.id, owner)),
      ]);
      return c.json({ kept: true });
    });
};
