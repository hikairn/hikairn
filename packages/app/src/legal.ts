import type { Locale } from "./i18n.ts";
import type { Legal } from "./languages/legal/en.ts";

export type { Legal };

/**
 * Texts of the legal page. They have their own files, as neither the map nor the phone app needs
 * them.
 */
const texts = {
  en: () => import("./languages/legal/en.ts"),
  fr: () => import("./languages/legal/fr.ts"),
  de: () => import("./languages/legal/de.ts"),
  it: () => import("./languages/legal/it.ts"),
  es: () => import("./languages/legal/es.ts"),
  nl: () => import("./languages/legal/nl.ts"),
  pt: () => import("./languages/legal/pt.ts"),
} satisfies Record<Locale, () => Promise<{ default: Legal }>>;

export const loadLegal = async (locale: Locale): Promise<Legal> => (await texts[locale]()).default;

/** Last day when what the page says changed. */
export const CHANGED = "2026-12-31";

/** Who serves the site, as French law asks to name them. */
export const HOST = {
  name: "Cloudflare, Inc.",
  address: "101 Townsend St., San Francisco, CA 94107, USA",
};

/** The authority that watches over personal data in France. */
export const AUTHORITY = "https://www.cnil.fr/fr/plaintes";

/** All who get something from the device of the user, with what they say of it. */
export const SERVICES = [
  { id: "cloudflare", name: "Cloudflare", address: "https://www.cloudflare.com/privacypolicy/" },
  { id: "openfreemap", name: "OpenFreeMap", address: "https://openfreemap.org/privacy/" },
  {
    id: "openstreetmapUs",
    name: "OpenStreetMap US",
    address: "https://tiles.openstreetmap.us/usage-policy/",
  },
  { id: "mapterhorn", name: "Mapterhorn", address: "https://mapterhorn.com/privacy-policy/" },
  {
    id: "waymarkedTrails",
    name: "Waymarked Trails",
    address: "https://hiking.waymarkedtrails.org",
  },
  { id: "photon", name: "Photon (komoot)", address: "https://www.komoot.com/privacy" },
  { id: "openMeteo", name: "Open-Meteo", address: "https://open-meteo.com/en/terms#privacy" },
] as const satisfies { id: keyof Legal["services"]; name: string; address: string }[];

const CC_BY = { name: "CC BY 4.0", address: "https://creativecommons.org/licenses/by/4.0/" };
const CC_BY_SA = {
  name: "CC BY-SA 4.0",
  address: "https://creativecommons.org/licenses/by-sa/4.0/",
};
const ODBL = { name: "ODbL", address: "https://opendatacommons.org/licenses/odbl/1-0/" };

interface Source {
  id: keyof Legal["credits"];
  name: string;
  address: string;
  license?: { name: string; address: string };
  /** What the source asks to write as it is, in English. */
  notice?: string;
}

/** All the data of the map, with what each source asks to say. */
export const SOURCES: Source[] = [
  {
    id: "openstreetmap",
    name: "© OpenStreetMap contributors",
    address: "https://www.openstreetmap.org/copyright",
    license: ODBL,
  },
  { id: "base", name: "© OpenMapTiles", address: "https://www.openmaptiles.org/", license: CC_BY },
  { id: "trails", name: "Tiles by OSM US", address: "https://tiles.openstreetmap.us" },
  {
    id: "hikes",
    name: "Waymarked Trails",
    address: "https://hiking.waymarkedtrails.org",
    license: ODBL,
  },
  { id: "search", name: "Photon", address: "https://photon.komoot.io", license: ODBL },
  {
    id: "relief",
    name: "© Mapterhorn",
    address: "https://mapterhorn.com/attribution",
    notice:
      "Contains modified Copernicus Sentinel data 2026. Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under Copernicus by the European Union and ESA, all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30. © swisstopo.",
  },
  { id: "weather", name: "Open-Meteo", address: "https://open-meteo.com", license: CC_BY },
  {
    id: "forecast",
    name: "ECMWF",
    address: "https://www.ecmwf.int/en/forecasts/datasets/open-data",
    license: CC_BY,
    notice:
      "This service is based on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF). © 2026 European Centre for Medium-Range Weather Forecasts (ECMWF). ECMWF does not accept any liability whatsoever for any error or omission in the data, their availability, or for any loss or damage arising from their use.",
  },
  { id: "antennas", name: "OpenCelliD", address: "https://opencellid.org", license: CC_BY_SA },
  {
    id: "operators",
    name: "Wikipedia",
    address: "https://en.wikipedia.org/wiki/Mobile_country_code",
    license: CC_BY_SA,
  },
];
