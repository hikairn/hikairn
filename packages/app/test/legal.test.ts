import { describe, expect, it } from "vitest";
import { ASKED } from "../src/data/sources.ts";
import { locales } from "../src/i18n.ts";
import { loadLegal, SERVICES } from "../src/legal.ts";
import { noticesOf } from "../licenses.ts";

const siteOf = (address: string) => new URL(address).host.split(".").slice(-2).join(".");
/** The search has the rules of the company that runs it, and Cloudflare gives what is ours. */
const OTHERS: Record<string, string> = {
  "komoot.com": "komoot.io",
  "cloudflare.com": "hikairn.com",
};

describe("the legal page", () => {
  it("names every server that the app asks", () => {
    const named = SERVICES.map(({ address }) => siteOf(address)).map(
      (site) => OTHERS[site] ?? site,
    );
    expect(named).toEqual(expect.arrayContaining(ASKED.map(siteOf)));
  });

  it("has one link in each sentence that holds one", async () => {
    for (const locale of locales) {
      const { rights, software } = await loadLegal(locale);
      for (const text of [rights, software]) expect(text).toMatch(/^[^[\]]+\[[^[\]]+\][^[\]]+$/);
    }
  });
});

describe("the notices of software", () => {
  it("follow what a package needs, and leave out our own", () => {
    const notices = noticesOf(["@hikairn/app"]);
    expect(notices).toMatch(/^maplibre-gl \S+ \(BSD-3-Clause\)$/m);
    expect(notices).toMatch(/^@radix-ui\/react-popover /m);
    expect(notices).not.toContain("@hikairn/");
  });
});
