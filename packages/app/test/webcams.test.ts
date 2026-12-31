import { describe, expect, it } from "vitest";
import { siteOf, webcamsOf } from "../src/data/webcams.ts";

const PAGE = "https://www.example.org/cam";

describe("the webcams", () => {
  it("come from their own tag, or from the page of what is only a webcam", () => {
    expect(
      webcamsOf({ tourism: "alpine_hut", website: "https://example.org/", "contact:webcam": PAGE }),
    ).toEqual([PAGE]);
    expect(webcamsOf({ man_made: "surveillance", surveillance: "webcam", website: PAGE })).toEqual([
      PAGE,
    ]);
    expect(webcamsOf({ "contact:webcam": `${PAGE}/1; ${PAGE}/2` })).toEqual([
      `${PAGE}/1`,
      `${PAGE}/2`,
    ]);
  });

  it("leave out what is not one", () => {
    expect(webcamsOf({ man_made: "surveillance", surveillance: "public", website: PAGE })).toEqual(
      [],
    );
    expect(webcamsOf({ man_made: "surveillance", surveillance: "webcam" })).toEqual([]);
    expect(
      webcamsOf({ man_made: "monitoring_station", website: PAGE, "contact:webcam": PAGE }),
    ).toEqual([]);
  });

  it("only keep addresses that anyone may open", () => {
    for (const address of [
      "javascript:alert(1)",
      "rtsp://example.org/live",
      "yes",
      "http://192.168.1.5/",
      "http://[::1]/",
    ]) {
      expect(webcamsOf({ "contact:webcam": address })).toEqual([]);
    }
  });

  it("name the site that they lead to", () => {
    expect(siteOf(PAGE)).toBe("example.org");
  });
});
