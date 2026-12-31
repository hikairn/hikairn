import type { Saved } from "./saved.ts";
import { Backup, read, write } from "./written.ts";

export const writeBackup = (hikes: Saved[]) =>
  JSON.stringify({ app: "hikairn", version: 2, hikes: hikes.map(write) } satisfies Backup);

/** Hikes of such a file. Anything else is an error. */
export const readBackup = (content: string): Saved[] =>
  Backup.parse(JSON.parse(content)).hikes.map(read);
