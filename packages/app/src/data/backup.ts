import type { Saved } from "./saved.ts";
import { traceOfLine } from "./line.ts";
import { textOf } from "./trace.ts";
import { Backup, read, VERSION, write } from "./written.ts";

export const writeBackup = (hikes: Saved[]) =>
  JSON.stringify({ app: "hikairn", version: VERSION, hikes: hikes.map(write) } satisfies Backup);

/** The first files held lines instead of traces. */
const renew = (file: any) =>
  file?.version === 1
    ? {
        ...file,
        version: VERSION,
        hikes: file.hikes.map(({ line, ...hike }: { line: string }) => ({
          ...hike,
          trace: textOf(traceOfLine(line)),
        })),
      }
    : file;

/** Hikes of such a file. Anything else is an error. */
export const readBackup = (content: string): Saved[] =>
  Backup.parse(renew(JSON.parse(content))).hikes.map(read);
