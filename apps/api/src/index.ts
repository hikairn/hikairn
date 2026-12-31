import { Preferences } from "@hikairn/app/preferences";
import { unpack } from "@hikairn/app/trace";
import { read, Written, write } from "@hikairn/app/written";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { type DrizzleD1Database, drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { validator } from "hono/validator";
import type { JWTVerifyGetKey } from "jose";
import {
  boolean,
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
import { hikes, users } from "./schema.ts";

export interface Env {
  DB: D1Database;
  TRACES: R2Bucket;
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
  removed: true,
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
/** Most hikes for one person, removed ones included. */
const MOST = 20_000;

/** The trace of a hike has the moment of its change in its name, so an older one never replaces it. */
const nameOf = (owner: number, id: string, changed: number) => folderOf(owner, id) + changed;
/** Where all the traces of a hike are, an older one being there for a moment after a change. */
const folderOf = (owner: number, id: string) => `${owner}/${encodeURIComponent(id)}/`;

/** Erases all the traces whose name starts in some way. */
async function erase(traces: R2Bucket, prefix: string) {
  for (let more = true; more;) {
    const { objects, truncated } = await traces.list({ prefix });
    if (objects.length) await traces.delete(objects.map(({ key }) => key));
    more = truncated;
  }
}

/** Writes a change of a hike, unless a later one is already there. Tells whether it was written. */
async function change(
  db: DrizzleD1Database,
  owner: number,
  id: string,
  about: Omit<typeof hikes.$inferInsert, "owner" | "id" | "version">,
) {
  const version = sql<number>`(select ${users.version} from ${users} where ${users.id} = ${owner})`;
  // Both at once, so that no device can see the version without the hike.
  const [, written] = await db.batch([
    db
      .update(users)
      .set({ version: sql`${users.version} + 1` })
      .where(eq(users.id, owner)),
    db
      .insert(hikes)
      .values({ owner, id, version, ...about })
      .onConflictDoUpdate({
        target: [hikes.owner, hikes.id],
        set: { version, ...about },
        setWhere: gt(sql`excluded.changed`, hikes.changed),
      })
      .returning({ id: hikes.id }),
  ]);
  return written.length > 0;
}

/** The server of the accounts. Everyone only reaches what is theirs. */
export const createApp = (keysOf: (issuer: string) => JWTVerifyGetKey) => {
  /** Lets in those who are signed in, and gives a number to those who come for the first time. */
  const signedIn = createMiddleware<{
    Bindings: Env;
    Variables: { owner: number; heart: number | null; db: DrizzleD1Database };
  }>(async (c, next) => {
    const { ISSUER, SITES, DB } = c.env;
    const token = c.req.header("Authorization")?.replace(/^Bearer /, "") ?? "";
    const clerk = await clerkOf(token, keysOf(ISSUER), ISSUER, SITES);
    if (!clerk) return c.json({ error: "signed out" }, 401);
    const db = drizzle(DB);
    const find = () =>
      db
        .select({ id: users.id, heart: users.heart })
        .from(users)
        .where(eq(users.clerk, clerk))
        .get();
    let user = await find();
    if (!user) {
      await db.insert(users).values({ clerk }).onConflictDoNothing();
      user = (await find())!;
    }
    c.set("owner", user.id);
    c.set("heart", user.heart);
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
      const hike = await db
        .select()
        .from(hikes)
        .where(and(eq(hikes.owner, owner), eq(hikes.id, id), eq(hikes.removed, false)))
        .get();
      const kept = hike && (await c.env.TRACES.get(nameOf(owner, id, hike.changed)));
      if (!kept) return c.json({ error: "not found" }, 404);
      const { name, made, outing, stops, distance, ascent, descent, hours, grade, estimated } =
        hike;
      return c.json({
        changed: hike.changed,
        hike: write({
          id,
          name,
          made,
          trace: new Uint8Array(await kept.arrayBuffer()),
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
      const { owner, heart: agreed, db } = c.var;
      const { changed, hike: written } = c.req.valid("json");
      const id = c.req.param("id");
      let hike: ReturnType<typeof read>;
      try {
        hike = read(written);
        if (id !== hike.id) throw new RangeError();
      } catch {
        return c.json({ error: "unreadable" }, 400);
      }
      const beats = unpack(hike.trace)
        .flat()
        .some(({ heart }) => heart !== undefined);
      if (beats && !agreed) return c.json({ error: "heart rate without consent" }, 403);
      const [before, count] = await Promise.all([
        db
          .select({ changed: hikes.changed })
          .from(hikes)
          .where(and(eq(hikes.owner, owner), eq(hikes.id, id)))
          .get(),
        db.$count(hikes, eq(hikes.owner, owner)),
      ]);
      if (!before && count >= MOST) return c.json({ error: "too many hikes" }, 403);

      // The trace goes first, for a hike never to be without its own.
      const trace = nameOf(owner, id, changed);
      await c.env.TRACES.put(trace, hike.trace);
      const { hours = null, ...figures } = hike.summary;
      const isKept = await change(db, owner, id, {
        changed,
        removed: false,
        name: hike.name,
        made: Math.round(hike.made),
        outing: !!hike.outing,
        ...figures,
        hours,
        stops: hike.stops.length ? hike.stops : null,
      });
      // Only the trace that the hike has now stays. The same change may come twice at once.
      const now = await db
        .select({ changed: hikes.changed })
        .from(hikes)
        .where(and(eq(hikes.owner, owner), eq(hikes.id, id)))
        .get();
      const useless = [before?.changed, changed].filter((moment) => moment !== now?.changed);
      for (const moment of useless)
        if (moment !== undefined) await c.env.TRACES.delete(nameOf(owner, id, moment));
      return c.json({ kept: isKept });
    })

    /** Removes a hike, for all the devices. */
    .delete("/hikes/:id", checked(Moment), async (c) => {
      const { owner, db } = c.var;
      const id = c.req.param("id");
      const { changed } = c.req.valid("json");
      const before = await db
        .select({ removed: hikes.removed })
        .from(hikes)
        .where(and(eq(hikes.owner, owner), eq(hikes.id, id)))
        .get();
      if (!before) return c.json({ kept: true });
      const isKept = await change(db, owner, id, { changed, ...NOTHING });
      // It may be asked again, when the trace could not be erased the first time.
      if (isKept || before.removed) await erase(c.env.TRACES, folderOf(owner, id));
      return c.json({ kept: isKept });
    })

    /** What someone chose for themselves, whatever the device. */
    .get("/me", async (c) => {
      const { heart, preferences, tuned } = (await c.var.db
        .select()
        .from(users)
        .where(eq(users.id, c.var.owner))
        .get())!;
      return c.json({ heart: heart !== null, preferences, tuned });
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

    /** Whether someone agrees to keep their heart rate here. */
    .put("/me", checked(object({ heart: boolean() })), async (c) => {
      const { heart } = c.req.valid("json");
      await c.var.db
        .update(users)
        .set({ heart: heart ? Date.now() : null })
        .where(eq(users.id, c.var.owner));
      return c.json({ kept: true });
    })

    /** Forgets someone and all that is theirs. */
    .delete("/me", async (c) => {
      const { owner, db } = c.var;
      // The traces go first: when that fails, asking again still knows whose they are.
      await erase(c.env.TRACES, `${owner}/`);
      await db.batch([
        db.delete(hikes).where(eq(hikes.owner, owner)),
        db.delete(users).where(eq(users.id, owner)),
      ]);
      return c.json({ kept: true });
    });
};
