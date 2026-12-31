import type { Preferences } from "@hikairn/app/preferences";
import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  /** Short, as every hike holds it. The one of someone who left is never given again. */
  id: integer().primaryKey({ autoIncrement: true }),
  /** The same person for Clerk. */
  clerk: text().notNull().unique(),
  /** When they agreed to keep their heart rate here, in milliseconds. It tells about health. */
  heart: integer(),
  /** Their language, units, weight and so on, as JSON. */
  preferences: text({ mode: "json" }).$type<Preferences>(),
  /** When they last changed them, in milliseconds, or 0 for never. */
  tuned: integer().notNull().default(0),
  /** The name that others find them by, once they chose one. */
  handle: text().unique(),
  /** Address of their picture at Clerk. */
  picture: text().notNull().default(""),
  /** Whether everyone sees the hikes that they share, and not only their friends. */
  open: integer({ mode: "boolean" }).notNull().default(false),
  /** Grows with each change of their hikes, for a device to only ask for those that it lacks. */
  version: integer().notNull().default(0),
});

/** What is known of a hike without its trace. */
export const hikes = sqliteTable(
  "hikes",
  {
    owner: integer()
      .notNull()
      .references(() => users.id),
    /** The one that the device gave it. */
    id: text().notNull(),
    /** Version of the owner when it was written here. */
    version: integer().notNull(),
    /** When the owner changed it, in milliseconds. The last change wins. It also names the trace. */
    changed: integer().notNull(),
    /** A hike that was removed only keeps its place, for the other devices to remove it too. */
    removed: integer({ mode: "boolean" }).notNull().default(false),
    name: text().notNull().default(""),
    /** When it was walked, or saved, in milliseconds. */
    made: integer().notNull().default(0),
    /** Whether it was walked and recorded. */
    outing: integer({ mode: "boolean" }).notNull().default(false),
    /** Whether others see it: the friends of the owner, or everyone when their profile is open. */
    shared: integer({ mode: "boolean" }).notNull().default(false),
    /** In meters. */
    distance: real().notNull().default(0),
    ascent: real().notNull().default(0),
    descent: real().notNull().default(0),
    hours: real(),
    grade: integer(),
    estimated: integer({ mode: "boolean" }).notNull().default(false),
    /** The stops of a route, as JSON. */
    stops: text({ mode: "json" }).$type<[number, number][]>(),
  },
  (table) => [
    primaryKey({ columns: [table.owner, table.id] }),
    index("news").on(table.owner, table.version),
  ],
);

/** Two people who are friends, or one who asked the other. Each pair is there once. */
export const friends = sqliteTable(
  "friends",
  {
    /** The one with the lower number, then the other. */
    low: integer()
      .notNull()
      .references(() => users.id),
    high: integer()
      .notNull()
      .references(() => users.id),
    asker: integer().notNull(),
    accepted: integer({ mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.low, table.high] }),
    index("other_friend").on(table.high),
  ],
);

export const likes = sqliteTable(
  "likes",
  {
    owner: integer().notNull(),
    hike: text().notNull(),
    liker: integer()
      .notNull()
      .references(() => users.id),
  },
  (table) => [
    primaryKey({ columns: [table.owner, table.hike, table.liker] }),
    index("likes_of").on(table.liker),
  ],
);
