import { NOTFOUND, Resolver } from "node:dns/promises";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Feature } from "geojson";
import PQueue from "p-queue";
import { download } from "@hikairn/engine/download";
import { DIGITS } from "../src/data/link.ts";
import { WEBCAMS } from "../src/data/sources.ts";
import { webcamsOf } from "../src/data/webcams.ts";

/** The public server of Overpass, which answers this in about 20 seconds. */
const SOURCE = "https://overpass-api.de/api/interpreter";
const QUERY =
  '[out:json][timeout:180];(nwr["contact:webcam"];nwr[surveillance=webcam];);out tags center;';
/** What is sent, along with its rules. */
const PUBLIC = fileURLToPath(new URL("public", import.meta.url));
/** Fewer webcams than this mean a broken answer, which must not empty the map. */
const FEWEST = 5000;
/** Names of sites looked up at the same time. */
const AT_ONCE = 8;

type Place = { lon: number; lat: number };
/** What Overpass knows of a place. A building or an area has a center instead of a position. */
type Element = (Place | { center: Place }) & { tags: Record<string, string> };

const source = join(tmpdir(), "webcams.json");
// The server asks to know who calls. It can be busy, and says nothing while it looks.
const request = ["--user-agent", "hikairn.com", "--data-urlencode", `data=${QUERY}`];
await download(SOURCE, source, ...request, "--speed-time", "180", "--retry-delay", "60");
const { elements } = JSON.parse(readFileSync(source, "utf8")) as { elements: Element[] };
const found = elements.flatMap((element) => {
  const { lon, lat } = "center" in element ? element.center : element;
  return webcamsOf(element.tags).map((url) => ({
    url,
    name: element.tags.name,
    at: [lon, lat].map((degrees) => +degrees.toFixed(DIGITS)),
  }));
});
if (found.length < FEWEST) throw new Error(`Only ${found.length} webcams.`);

/** Sites whose name is no longer used. Nothing is asked of the others. */
const gone = new Set<string>();
const [resolver, queue] = [new Resolver(), new PQueue({ concurrency: AT_ONCE })];
await queue.addAll(
  [...new Set(found.map(({ url }) => new URL(url).hostname))].map(
    (site) => () =>
      resolver.resolve4(site).catch(({ code }) => {
        if (code === NOTFOUND) gone.add(site);
      }),
  ),
);

const features = found
  .filter(({ url }) => !gone.has(new URL(url).hostname))
  .map(({ at, name, url }): Feature => ({
    type: "Feature",
    properties: { class: "webcam", name, url },
    geometry: { type: "Point", coordinates: at },
  }));
writeFileSync(PUBLIC + WEBCAMS, JSON.stringify({ type: "FeatureCollection", features }));
console.log(
  `${features.length} webcams, ${found.length - features.length} on ${gone.size} sites that are gone`,
);
