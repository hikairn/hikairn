import { type Track, UNKNOWN } from "@hikairn/engine";
import { expect, test } from "vitest";
import { readBackup, writeBackup } from "../src/data/backup.ts";
import { describe as summaryOf, type Saved } from "../src/data/saved.ts";

const COUNT = 20;
/** A straight way whose segments all have the same grade. */
function wayOf(grade: string): Track {
  const same = (value: string) => value.repeat(COUNT);
  return {
    points: Array.from({ length: COUNT + 1 }, (_, i) => [6.2 + i * 1e-4, 45.8, 1000 + i]),
    grade: same(grade),
    left: same("0"),
    right: same("0"),
    mapped: same("0"),
    coarse: same("0"),
    visibility: same("1"),
    equipped: same("0"),
  };
}

test("a hike comes back from a file, whether someone graded it or not", () => {
  const hikes = ["2", UNKNOWN].map((grade): Saved => ({
    id: grade,
    name: "Tournette",
    made: 1_784_000_000_000,
    ...summaryOf(wayOf(grade), []),
  }));
  expect(hikes.map(({ summary }) => summary.grade)).toEqual([2, null]);
  expect(readBackup(writeBackup(hikes))).toEqual(hikes);
});
