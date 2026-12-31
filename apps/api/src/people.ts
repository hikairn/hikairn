import { pack, unpack } from "@hikairn/app/trace";
import { Profile } from "@hikairn/app/people";
import { read, write } from "@hikairn/app/written";
import { and, desc, eq, gte, lt, ne, or, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { checked, type Context, wholeOf } from "./context.ts";
import { friends, hikes, likes, users } from "./schema.ts";

/** Most people that a search finds, that someone can ask, and hikes that a profile shows. */
const [FOUND, ASKED, SHOWN] = [10, 1000, 200];

/** The friends of someone, and those that asked or were asked. */
export const withMe = (me: number) => or(eq(friends.low, me), eq(friends.high, me));
const pairOf = (a: number, b: number) => ({ low: Math.min(a, b), high: Math.max(a, b) });
const isPair = (a: number, b: number) => {
  const { low, high } = pairOf(a, b);
  return and(eq(friends.low, low), eq(friends.high, high));
};

/** What two people are for each other, as the first one sees it. */
const bondOf = (me: number, friend?: { asker: number; accepted: boolean }) =>
  !friend ? "none" : friend.accepted ? "friends" : friend.asker === me ? "asked" : "asking";

const shown = { handle: users.handle, picture: users.picture };

/** Someone that others can find, and what they are for the one who asks. */
async function find(db: DrizzleD1Database, me: number, handle: string) {
  const person = await db.select().from(users).where(eq(users.handle, handle)).get();
  if (!person) return null;
  const friend = await db.select().from(friends).where(isPair(me, person.id)).get();
  const bond = person.id === me ? ("me" as const) : bondOf(me, friend);
  // The only place that decides who sees the hikes that someone shares.
  return { person, bond, isSeen: person.open || bond === "me" || bond === "friends" };
}

type Found = NonNullable<Awaited<ReturnType<typeof find>>>;
type About = Context & { Variables: Found };

/** Looks for the one that an address names. */
const named = createMiddleware<About, "/:handle">(async (c, next) => {
  const found = await find(c.var.db, c.var.owner, c.req.param("handle"));
  if (!found) return c.json({ error: "not found" }, 404);
  c.set("person", found.person);
  c.set("bond", found.bond);
  c.set("isSeen", found.isSeen);
  await next();
});

/** Lets in those who can see a hike. The others cannot tell that it is there. */
const seen = createMiddleware<About, "/:handle/:id">(async (c, next) => {
  const { db, person, isSeen } = c.var;
  const isShared = and(
    eq(hikes.owner, person.id),
    eq(hikes.id, c.req.param("id")),
    eq(hikes.shared, true),
  );
  if (!isSeen || !(await db.$count(hikes, isShared))) return c.json({ error: "not found" }, 404);
  await next();
});

/** Profiles, friends and likes. */
export const people = new Hono<About>()
  /** Keeps how others see someone. */
  .put("/me/profile", checked(Profile), async (c) => {
    const { owner, db } = c.var;
    const profile = c.req.valid("json");
    const isTaken = and(eq(users.handle, profile.handle), ne(users.id, owner));
    if (await db.$count(users, isTaken)) return c.json({ error: "taken" }, 409);
    await db.update(users).set(profile).where(eq(users.id, owner));
    return c.json({ kept: true });
  })

  /** Open profiles whose name starts with some letters. One that is not needs its whole name. */
  .get("/people", async (c) => {
    const { owner, db } = c.var;
    const start = (c.req.query("start") ?? "").toLowerCase();
    if (!start) return c.json([]);
    const starts = and(gte(users.handle, start), lt(users.handle, `${start}~`));
    const found = await db
      .select(shown)
      .from(users)
      .where(
        and(or(eq(users.handle, start), and(starts, eq(users.open, true))), ne(users.id, owner)),
      )
      .orderBy(users.handle)
      .limit(FOUND);
    return c.json(found);
  })

  /** Someone, with the hikes that they share when the one who asks can see them. */
  .get("/people/:handle", named, async (c) => {
    const { owner, db, person, bond, isSeen } = c.var;
    const { handle, picture, open, id } = person;
    const ofHike = and(eq(likes.owner, hikes.owner), eq(likes.hike, hikes.id));
    const walked =
      isSeen &&
      (await db
        .select({
          id: hikes.id,
          name: hikes.name,
          made: hikes.made,
          outing: hikes.outing,
          distance: hikes.distance,
          ascent: hikes.ascent,
          descent: hikes.descent,
          hours: hikes.hours,
          grade: hikes.grade,
          estimated: hikes.estimated,
          likes: db.$count(likes, ofHike),
          isLiked: sql<number>`${db.$count(likes, and(ofHike, eq(likes.liker, owner)))}`,
        })
        .from(hikes)
        .where(and(eq(hikes.owner, id), eq(hikes.shared, true)))
        .orderBy(desc(hikes.made))
        .limit(SHOWN));
    return c.json({
      handle,
      picture,
      open,
      bond,
      hikes: walked ? walked.map((hike) => ({ ...hike, isLiked: !!hike.isLiked })) : null,
    });
  })

  /** A whole hike that someone shares. Their heart rate never leaves, nor how good their GPS was. */
  .get("/people/:handle/hikes/:id", named, seen, async (c) => {
    const whole = await wholeOf(c.env, c.var.db, c.var.person.id, c.req.param("id"));
    if (!whole) return c.json({ error: "not found" }, 404);
    const hike = read(whole.hike);
    const parts = unpack(hike.trace).map((part) =>
      part.map(({ lat, lon, ele, time }) => ({ lat, lon, ele, time })),
    );
    return c.json(write({ ...hike, trace: pack(parts) }));
  })

  .put("/people/:handle/hikes/:id/like", named, seen, async (c) => {
    const { owner, db, person } = c.var;
    const like = { owner: person.id, hike: c.req.param("id"), liker: owner };
    await db.insert(likes).values(like).onConflictDoNothing();
    return c.json({ kept: true });
  })
  .delete("/people/:handle/hikes/:id/like", named, async (c) => {
    const { owner, db, person } = c.var;
    const mine = and(
      eq(likes.owner, person.id),
      eq(likes.hike, c.req.param("id")),
      eq(likes.liker, owner),
    );
    await db.delete(likes).where(mine);
    return c.json({ kept: true });
  })

  /** Friends, and those who asked or were asked. */
  .get("/friends", async (c) => {
    const { owner, db } = c.var;
    const other = sql`case when ${friends.low} = ${owner} then ${friends.high} else ${friends.low} end`;
    const found = await db
      .select({ ...shown, asker: friends.asker, accepted: friends.accepted })
      .from(friends)
      .innerJoin(users, eq(users.id, other))
      .where(withMe(owner))
      .orderBy(users.handle);
    return c.json(
      found.map(({ handle, picture, ...friend }) => ({
        handle,
        picture,
        bond: bondOf(owner, friend),
      })),
    );
  })

  /** Asks someone to be friends, or accepts when they asked. */
  .put("/friends/:handle", named, async (c) => {
    const { owner, db, person, bond } = c.var;
    if (bond === "me") return c.json({ error: "oneself" }, 400);
    const me = await db.select().from(users).where(eq(users.id, owner)).get();
    // The other one has to know who asks.
    if (!me?.handle) return c.json({ error: "no name" }, 403);
    if (bond === "none" && (await db.$count(friends, eq(friends.asker, owner))) >= ASKED)
      return c.json({ error: "too many" }, 403);
    await db
      .insert(friends)
      .values({ ...pairOf(owner, person.id), asker: owner })
      .onConflictDoUpdate({
        target: [friends.low, friends.high],
        set: { accepted: true },
        setWhere: ne(friends.asker, owner),
      });
    return c.json({ kept: true });
  })

  /** Refuses, takes back what was asked, or stops being friends. */
  .delete("/friends/:handle", named, async (c) => {
    await c.var.db.delete(friends).where(isPair(c.var.owner, c.var.person.id));
    return c.json({ kept: true });
  });
