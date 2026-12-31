import { describe, expect, it } from "vitest";
import type { LonLat } from "@hikairn/engine";
import { linkTo, linkToHike, readHikeLink, readLink } from "../src/data/link.ts";
import { linesOf, unpack } from "../src/data/trace.ts";

const hashOf = (link: string) => link.slice(link.indexOf("#"));

describe("a place that is sent", () => {
  it("comes back from its link, to about a meter and a second", () => {
    const time = 1767104400000;
    expect(readLink(hashOf(linkTo({ at: [-6.123456, 45.832704], time })))).toEqual({
      at: [-6.12346, 45.8327],
      time,
    });
    expect(readLink(hashOf(linkTo({ at: [172.5, -43.1] })))).toEqual({ at: [172.5, -43.1] });
  });

  it("is not read from anything else", () => {
    for (const hash of [
      "",
      "#12.5/45.83/6.86",
      "#at=",
      "#at=45",
      "#at=95,6",
      "#at=45,200",
      "#at=a,b",
    ])
      expect(readLink(hash)).toBeNull();
  });
});

describe("a hike that is sent", () => {
  /** A line that turns often, for as many points as wanted. */
  const lineOf = (points: number): LonLat[] =>
    Array.from({ length: points }, (_, i) => [8 + i * 1e-4, 46 + Math.sin(i / 3) * 4e-4]);

  it("comes back from its link with its name and its parts", () => {
    const link = linkToHike("Crête (été), 2 jours & retour", [lineOf(40), lineOf(9)]);
    expect(link).toMatch(/^[\w:/.#=,%\-!'()*~]+$/);
    const hike = readHikeLink(hashOf(link));
    if (!hike || hike === "damaged") throw new Error("not read");
    expect(hike.name).toBe("Crête (été), 2 jours & retour");
    const lines = linesOf(unpack(hike.trace));
    expect(lines).toHaveLength(2);
    expect(lines[0][0][0]).toBeCloseTo(8, 4);
    expect(lines[0].at(-1)![0]).toBeCloseTo(8.0039, 4);
  });

  it("keeps a link short, however long the hike is", () => {
    expect(linkToHike("Long", [lineOf(60_000)]).length).toBeLessThan(1600);
  });

  it("is told apart from a link that lost its end, and from any other one", () => {
    const hash = hashOf(linkToHike("", [lineOf(40)]));
    expect(readHikeLink(hash.slice(0, -9))).toBe("damaged");
    expect(readHikeLink("#hike=")).toBe("damaged");
    expect(readHikeLink("#hike=!!,a")).toBe("damaged");
    expect(readHikeLink("#12.5/45.83/6.86")).toBeNull();
    expect(readLink(hash)).toBeNull();
  });
});
