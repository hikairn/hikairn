import type { Preferences } from "@hikairn/app/preferences";
import type { Trace } from "@hikairn/app/trace";
import {
  customType,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

/** The usual type of the library needs what only Node has. */
const bytes = customType<{ data: Trace; driverData: Trace | number[] }>({
  dataType: () => "blob",
  fromDriver: (value) => new Uint8Array(value),
});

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
    /** When the owner changed it, in milliseconds. The last change wins. */
    changed: integer().notNull(),
    /** A hike that was removed only keeps its place, for the other devices to remove it too. */
    removed: integer({ mode: "boolean" }).notNull().default(false),
    name: text().notNull().default(""),
    /** When it was walked, or saved, in milliseconds. */
    made: integer().notNull().default(0),
    /** Whether it was walked and recorded. */
    outing: integer({ mode: "boolean" }).notNull().default(false),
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

/**
 * Where the hikes go. It takes nearly all the room, so it has its own table, which could move
 * elsewhere without the rest.
 */
export const traces = sqliteTable(
  "traces",
  {
    owner: integer().notNull(),
    id: text().notNull(),
    trace: bytes().notNull(),
  },
  (table) => [primaryKey({ columns: [table.owner, table.id] })],
);
