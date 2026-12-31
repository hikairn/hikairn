import { expect, test } from "vitest";
import { readBackup, writeBackup } from "../src/data/backup.ts";
import type { Saved } from "../src/data/saved.ts";

const summary = {
  distance: 12_000,
  ascent: 700,
  descent: 690,
  hours: 4.5,
  grade: 2,
  estimated: false,
};
const hikes: Saved[] = [
  {
    id: "a",
    name: "Tournette & co",
    made: 1_784_000_000_000,
    line: "abc",
    outing: true,
    stops: [],
    summary,
  },
  {
    id: "b",
    name: "Projet",
    made: 1_785_000_000_000,
    line: "def",
    stops: [
      [6.1, 45.8],
      [6.2, 45.9],
    ],
    summary,
  },
];

test("all that is kept comes back the same", () =>
  expect(readBackup(writeBackup(hikes))).toEqual(hikes));

test("another file is refused", () => {
  for (const content of [
    "",
    "<gpx/>",
    "{}",
    writeBackup([{ ...hikes[0], line: undefined as unknown as string }]),
  ])
    expect(() => readBackup(content)).toThrow();
});
