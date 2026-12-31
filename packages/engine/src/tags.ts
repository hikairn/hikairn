import type { Mapped } from "./analyze.ts";

export type Tags = Record<string, string | undefined>;

/** Grade of each value of the OpenStreetMap tag `sac_scale`. */
const SAC_SCALE: Record<string, number> = {
  strolling: 1,
  hiking: 1,
  mountain_hiking: 2,
  demanding_mountain_hiking: 3,
  alpine_hiking: 4,
  demanding_alpine_hiking: 5,
  difficult_alpine_hiking: 6,
};

const VISIBILITY: Record<string, number> = {
  excellent: 1,
  good: 1,
  intermediate: 2,
  bad: 3,
  horrible: 3,
  no: 3,
};
/**
 * Ways that are trails by nature. The others, such as pavements, only count as trails when they
 * have a grade.
 */
const TRAIL_WAYS = ["path", "track", "bridleway", "via_ferrata"];

/** Reads what the OpenStreetMap tags of a way say about walking on it. */
export function readTags(tags: Tags): Mapped {
  const { highway = "path" } = tags;
  const ferrata = highway === "via_ferrata";
  const trail = TRAIL_WAYS.includes(highway) || !!tags.sac_scale;
  return {
    kind: ferrata ? "ferrata" : highway === "track" ? "track" : trail ? "path" : "road",
    grade: ferrata ? 6 : SAC_SCALE[tags.sac_scale ?? ""],
    visibility: VISIBILITY[tags.trail_visibility ?? ""],
    equipped:
      ferrata || [tags.assisted_trail, tags.safety_rope, tags.ladder, tags.rungs].includes("yes"),
  };
}
