import { describe, expect, it } from "vitest";
import { linkTo, readLink } from "../src/data/link.ts";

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
