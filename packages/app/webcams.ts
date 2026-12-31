import { NOTFOUND, Resolver } from "node:dns/promises";
import { writeFileSync } from "node:fs";
import { json } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import type { Feature } from "geojson";
import PQueue from "p-queue";
import { DIGITS } from "./src/data/link.ts";
import { WEBCAMS } from "./src/data/sources.ts";
import { webcamsOf } from "./src/data/webcams.ts";

/** Where the site finds them. */
const PUBLIC = fileURLToPath(new URL("../../apps/web/public", import.meta.url));
/** Fewer webcams than this mean a broken answer, which must not empty the map. */
const FEWEST = 5000;
/** Names of sites looked up at the same time. */
const AT_ONCE = 8;

type Place = { lon: number; lat: number };
/** What Overpass knows of a place. A building or an area has a center instead of a position. */
type Element = (Place | { center: Place }) & { tags: Record<string, string> };

const { elements } = (await json(process.stdin)) as { elements: Element[] };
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
