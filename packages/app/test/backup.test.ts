import { expect, test } from "vitest";
import { readBackup, writeBackup } from "../src/data/backup.ts";
import type { Saved } from "../src/data/saved.ts";
import { linesOf, pack, type Trace, unpack } from "../src/data/trace.ts";

const summary = {
  distance: 12_000,
  ascent: 700,
  descent: 690,
  hours: 4.5,
  grade: 2,
  estimated: false,
};
const trace = pack([[{ lat: 45.8, lon: 6.2, time: 1_784_000_000_000 }]]);
const damaged = trace.with(3, trace[3] ^ 1);
const hikes: Saved[] = [
  {
    id: "a",
    name: "Tournette & co",
    made: 1_784_000_000_000,
    trace,
    outing: true,
    stops: [],
    summary,
  },
  {
    id: "b",
    name: "Projet",
    made: 1_785_000_000_000,
    trace,
    stops: [
      [6.1, 45.8],
      [6.2, 45.9],
    ],
    summary,
  },
];

test("all that is kept comes back the same", () =>
  expect(readBackup(writeBackup(hikes))).toEqual(hikes));

test("a name of any length does not spoil the file", () => {
  const [{ name }] = readBackup(writeBackup([{ ...hikes[0], name: "a".repeat(300) }]));
  expect(name).toBe("a".repeat(200));
});

test("the files of the first versions, which held lines, still open", () => {
  const { trace: _, ...hike } = hikes[0];
  const old = { app: "hikairn", version: 1, hikes: [{ ...hike, line: "_p~iF~ps|U_ulLnnqC" }] };
  const [{ trace, ...about }] = readBackup(JSON.stringify(old));
  expect(about).toEqual(hike);
  expect(linesOf(unpack(trace))[0][0]).toEqual([
    expect.closeTo(-120.2, 5),
    expect.closeTo(38.5, 5),
  ]);
});

test("another file is refused", () => {
  for (const content of [
    "",
    "<gpx/>",
    "{}",
    writeBackup([{ ...hikes[0], trace: new Uint8Array() }]),
    writeBackup([{ ...hikes[0], trace: damaged as Trace }]),
  ])
    expect(() => readBackup(content)).toThrow();
});
