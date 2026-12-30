import type { LonLat } from "@hikairn/engine";
import { getJson, once } from "./fetch.ts";
import { PLACES } from "./sources.ts";

export interface Place {
  id: string;
  name: string;
  detail: string;
  position: LonLat;
}

interface Found {
  name: string;
  lon: string;
  lat: string;
  address: Partial<Record<"city" | "town" | "village" | "state" | "country", string>>;
}

/** Places given at most. */
const MOST = 6;
/** How far around the middle of the map a place counts as near, in degrees: a day trip, however close the map is. */
const NEAR = 1;

/** Searches OpenStreetMap names, those near the middle of the map first. Its server forbids to search at each letter, and asks to remember what it answers. */
export const findPlaces = once(async (query: string, [lon, lat]: LonLat, language: string): Promise<Place[]> => {
  const parameters = new URLSearchParams({
    q: query, format: "jsonv2", addressdetails: "1", limit: String(MOST), "accept-language": language,
    viewbox: [lon - NEAR, lat - NEAR, lon + NEAR, lat + NEAR].map((side) => side.toFixed(1)).join(),
  });
  const found = await getJson<Found[]>(`${PLACES}?${parameters}`);
  const places = found.filter(({ name }) => name).map(({ name, lon, lat, address: { city, town, village, state, country } }): Place => {
    const detail = [...new Set([city ?? town ?? village, state, country])].filter(Boolean).join(", ");
    return { id: `${name}, ${detail}`, name, detail, position: [+lon, +lat] };
  });
  // The same place can be there as a point and as an area.
  return places.filter(({ id }, i) => places.findIndex((place) => place.id === id) === i);
});
