import type { Fix, Outing } from "@hikairn/engine";
import { openDatabaseSync } from "expo-sqlite";

/** Every position is written at once, so that nothing is lost when the phone goes off. */
const database = openDatabaseSync("outing.db");
database.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS outing (id TEXT PRIMARY KEY, about TEXT NOT NULL, state TEXT NOT NULL, part INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS fix (part INTEGER NOT NULL, lon REAL NOT NULL, lat REAL NOT NULL, accuracy REAL NOT NULL, time INTEGER NOT NULL);
`);

interface Row {
  id: string;
  about: string;
  state: Outing["state"];
  part: number;
}

/** The only outing on the phone. It leaves once the site has kept it. */
export function read(): Outing | null {
  const row = database.getFirstSync<Row>("SELECT * FROM outing");
  if (!row) return null;
  const parts: Fix[][] = Array.from({ length: row.part + 1 }, () => []);
  for (const { part, lon, lat, accuracy, time } of database.getAllSync<{
    part: number;
    lon: number;
    lat: number;
    accuracy: number;
    time: number;
  }>("SELECT * FROM fix ORDER BY rowid")) {
    parts[part].push({ at: [lon, lat], accuracy, time });
  }
  return { id: row.id, state: row.state, parts, ...JSON.parse(row.about) };
}

const aboutOf = ({ name, line, away, texts }: Outing) =>
  JSON.stringify({ name, line, away, texts });

export const create = (outing: Outing) =>
  database.runSync(
    "INSERT INTO outing VALUES (?, ?, ?, 0)",
    outing.id,
    aboutOf(outing),
    outing.state,
  );

export const setAbout = (outing: Outing) =>
  database.runSync("UPDATE outing SET about = ?", aboutOf(outing));

/** Each time that the recording goes on, a new part starts. */
export const setState = ({ state, parts }: Outing) =>
  database.runSync("UPDATE outing SET state = ?, part = ?", state, parts.length - 1);

export const add = (part: number, { at: [lon, lat], accuracy, time }: Fix) =>
  database.runSync(
    "INSERT INTO fix VALUES (?, ?, ?, ?, ?)",
    part,
    lon,
    lat,
    accuracy,
    Math.round(time),
  );

export const clear = () => database.execSync("DELETE FROM outing; DELETE FROM fix;");
