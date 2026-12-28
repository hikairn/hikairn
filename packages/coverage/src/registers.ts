import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createGunzip } from "node:zlib";
import type { LonLat } from "@rando/engine";
import { parse } from "csv-parse";
import proj4 from "proj4";

/** Files that were downloaded, kept for a week as registers change that often. */
export const CACHE = new URL("../../../node_modules/.cache/coverage/", import.meta.url);
const KEPT = 7 * 24 * 3600 * 1000;

async function download(name: string, url: string) {
  const file = new URL(name, CACHE);
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < KEPT) return file;
  mkdirSync(CACHE, { recursive: true });
  const answer = await fetch(url);
  // A wrong key, or one used too often, may be answered by a page.
  if (!answer.ok || (name.endsWith(".gz") && answer.headers.get("content-type") !== "application/gzip")) throw new Error(`${name}: ${answer.status}`);
  await writeFile(file, await answer.bytes());
  return file;
}

/** Antennas outdoors that carry far, from the register of a country. */
interface Register {
  /** Codes of the country in mobile networks. Its register replaces what OpenCelliD knows of them. */
  codes: string[];
  read: () => Promise<LonLat[]>;
}

const swissGrid = proj4("+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346 +units=m");

/** Federal Office of Communications: https://opendata.swiss/en/dataset/mobilfunkanlagen, free to use with the source named. */
const switzerland: Register = {
  codes: ["228"],
  async read() {
    const file = await download("switzerland.json", "https://data.geo.admin.ch/ch.bakom.standorte-mobilfunkanlagen/standorte-mobilfunkanlagen/standorte-mobilfunkanlagen_2056.json");
    const { features } = JSON.parse(await readFile(file, "utf8")) as { features: { geometry: { coordinates: [number, number] }; properties: { typ_en: string } }[] };
    return features.filter(({ properties }) => properties.typ_en === "Outdoor > 6 Werp").map(({ geometry }) => swissGrid.inverse(geometry.coordinates));
  },
};

/** National Frequency Agency, under the Licence Ouverte 2.0. The address of the file changes each week, so its catalogue is asked first. */
const france: Register = {
  codes: ["208", "340", "546", "547", "647"],
  async read() {
    const catalogue = await fetch("https://data-backoffice.anfr.fr/api/3/action/resource_show?id=88ef0887-6b0f-4d3f-8545-6d64c8f597da");
    const file = await download("france.csv", ((await catalogue.json()) as { result: { url: string } }).result.url);
    const places = new Map<string, LonLat>();
    for await (const row of createReadStream(file).pipe(parse({ columns: true, bom: true })) as AsyncIterable<Record<string, string>>) {
      if (!/ [789]00$/.test(row.emr_lb_systeme) || row.statut.startsWith("Projet")) continue;
      const [lat, lon] = row.coordonnees.split(",").map(Number);
      places.set(row.coordonnees, [lon, lat]);
    }
    return [...places.values()];
  },
};

const REGISTERS = [switzerland, france];

/** Cells that phones have heard anywhere else: https://opencellid.org, under CC BY-SA 4.0. It needs the key of an account. */
async function heardElsewhere(key: string): Promise<LonLat[]> {
  const file = await download("world.csv.gz", `https://opencellid.org/ocid/downloads?token=${key}&type=full&file=cell_towers.csv.gz`);
  const covered = new Set(REGISTERS.flatMap(({ codes }) => codes));
  const places: LonLat[] = [];
  for await (const row of createReadStream(file).pipe(createGunzip()).pipe(parse({ columns: true })) as AsyncIterable<Record<string, string>>) {
    if (!covered.has(row.mcc)) places.push([Number(row.lon), Number(row.lat)]);
  }
  return places;
}

/** Places of every antenna that is known. */
export async function loadAntennas(): Promise<LonLat[]> {
  const key = process.env.OPENCELLID_KEY;
  if (!key) console.warn("No OPENCELLID_KEY: only the countries that have a register are drawn.");
  const lists = await Promise.all([...REGISTERS.map(({ read }) => read()), ...(key ? [heardElsewhere(key)] : [])]);
  // A register that changed its form must stop everything, rather than empty the map.
  lists.forEach((list, i) => {
    if (list.length < 1000) throw new Error(`List ${i} only holds ${list.length} antennas.`);
  });
  return lists.flat();
}
