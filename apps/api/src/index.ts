import { Preferences } from "@hikairn/app/preferences";
import { unpack } from "@hikairn/app/trace";
import { read, Written } from "@hikairn/app/written";
import { and, eq, gt, lt, ne, or, sql } from "drizzle-orm";
import { type DrizzleD1Database, drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import type { JWTVerifyGetKey } from "jose";
import { boolean, extend, int, minimum, object, pipe, transform } from "zod/mini";
import { clerkOf } from "./auth.ts";
import { checked, type Context, type Env, nameOf, wholeOf } from "./context.ts";
import { people, withMe } from "./people.ts";
import { friends, hikes, likes, users } from "./schema.ts";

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
  shared: false,
  distance: 0,
  ascent: 0,
  descent: 0,
  hours: null,
  grade: null,
  estimated: false,
  stops: null,
};
/** A name to start with, that tells nothing of the person. They can choose another one. */
const newHandle = () => `cairn${Math.floor(1e5 + Math.random() * 9e5)}`;
/** Most hikes for one person, removed ones included. */
const MOST = 20_000;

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
  const signedIn = createMiddleware<Context>(async (c, next) => {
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
    // Someone may have the same name already, or this may be the second request of a new device.
    while (!user) {
      await db.insert(users).values({ clerk, handle: newHandle() }).onConflictDoNothing();
      user = await find();
    }
    c.set("owner", user.id);
    c.set("heart", user.heart);
    c.set("db", db);
    await next();
  });

  return new Hono<Context>()
    .basePath("/api")
    .use(signedIn)
    .route("/", people)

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
      const hike = await wholeOf(c.env, db, owner, c.req.param("id"));
      return hike ? c.json(hike) : c.json({ error: "not found" }, 404);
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
        shared: !!hike.shared,
        ...figures,
        hours,
        stops: hike.stops.length ? hike.stops : null,
      });
      const old = isKept ? before && nameOf(owner, id, before.changed) : trace;
      if (old && (isKept ? old !== trace : before?.changed !== changed))
        await c.env.TRACES.delete(old);
      return c.json({ kept: isKept });
    })

    /** Removes a hike, for all the devices. */
    .delete("/hikes/:id", checked(Moment), async (c) => {
      const { owner, db } = c.var;
      const id = c.req.param("id");
      const { changed } = c.req.valid("json");
      const before = await db
        .select({ changed: hikes.changed })
        .from(hikes)
        .where(and(eq(hikes.owner, owner), eq(hikes.id, id)))
        .get();
      if (!before) return c.json({ kept: true });
      const isKept = await change(db, owner, id, { changed, ...NOTHING });
      if (isKept) await c.env.TRACES.delete(nameOf(owner, id, before.changed));
      return c.json({ kept: isKept });
    })

    /** What someone chose for themselves, whatever the device, and how many ask to be friends. */
    .get("/me", async (c) => {
      const { owner, db } = c.var;
      const [user, waiting] = await Promise.all([
        db.select().from(users).where(eq(users.id, owner)).get(),
        db.$count(
          friends,
          and(withMe(owner), ne(friends.asker, owner), eq(friends.accepted, false)),
        ),
      ]);
      const { heart, preferences, tuned, handle, picture, open } = user!;
      return c.json({ heart: heart !== null, preferences, tuned, handle, picture, open, waiting });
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
      await db.batch([
        db.delete(likes).where(or(eq(likes.owner, owner), eq(likes.liker, owner))),
        db.delete(friends).where(withMe(owner)),
        db.delete(hikes).where(eq(hikes.owner, owner)),
        db.delete(users).where(eq(users.id, owner)),
      ]);
      for (let more = true; more;) {
        const { objects, truncated } = await c.env.TRACES.list({ prefix: `${owner}/` });
        if (objects.length) await c.env.TRACES.delete(objects.map(({ key }) => key));
        more = truncated;
      }
      return c.json({ kept: true });
    });
};

export type { Env };
/** What the app needs to know to talk with this server. */
export type Api = ReturnType<typeof createApp>;
