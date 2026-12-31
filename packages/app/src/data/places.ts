import type { LonLat } from "@hikairn/engine";
import { getJson } from "./fetch.ts";
import { once } from "./memory.ts";
import { PLACES } from "./sources.ts";

export interface Town {
  id: string;
  name: string;
  detail: string;
  position: LonLat;
}

interface Found {
  geometry: { coordinates: LonLat };
  properties: { name?: string; city?: string; state?: string; country?: string };
}

/** Places given at most. */
const MOST = 6;
/** Languages that the server answers in. In any other, places keep their local name. */
const ANSWERED = ["en", "fr", "de"];

/**
 * Searches OpenStreetMap names, those near the middle of the map first. Its server blocks for a
 * while those who ask too much, so answers are remembered.
 */
const search = once(
  async (query: string, lon: string, lat: string, lang: string): Promise<Town[]> => {
    const { features } = await getJson<{ features: Found[] }>(
      `${PLACES}?${new URLSearchParams({ q: query, limit: String(MOST), lang, lon, lat })}`,
    );
    const places = features.flatMap(
      ({ geometry, properties: { name, city, state, country } }): Town[] => {
        const detail = [...new Set([city, state, country])].filter(Boolean).join(", ");
        return name
          ? [{ id: `${name}, ${detail}`, name, detail, position: geometry.coordinates }]
          : [];
      },
    );
    // The same place can be there as a point and as an area.
    return places.filter(({ id }, i) => places.findIndex((place) => place.id === id) === i);
  },
);

/** The map only tells about where it is, so that it can move a little and find the same answers. */
export const findPlaces = (query: string, [lon, lat]: LonLat, language: string) =>
  search(query, lon.toFixed(1), lat.toFixed(1), ANSWERED.includes(language) ? language : "default");
