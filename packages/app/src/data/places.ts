import type { LonLat } from "@hikairn/engine";
import { getJson } from "./fetch.ts";

export interface Place {
  id: string;
  name: string;
  detail: string;
  position: LonLat;
}

interface PhotonAnswer {
  features: {
    geometry: { coordinates: LonLat };
    properties: { osm_type: string; osm_id: number; name?: string; city?: string; state?: string; country?: string };
  }[];
}

/** Languages that the search can answer in. In any other, places keep their local name. */
const ANSWERED = ["en", "fr", "de"];
/** Places given at most. */
const MOST = 6;

/** Searches OpenStreetMap names, closest to `near` first. */
export async function findPlaces(query: string, near: LonLat, language: string): Promise<Place[]> {
  const parameters = new URLSearchParams({
    q: query, limit: String(MOST), lang: ANSWERED.includes(language) ? language : "default", lon: near[0].toFixed(2), lat: near[1].toFixed(2),
  });
  const { features } = await getJson<PhotonAnswer>(`https://photon.komoot.io/api/?${parameters}`);
  return features.filter(({ properties }) => properties.name).map(({ geometry, properties }) => ({
    id: `${properties.osm_type}${properties.osm_id}`,
    name: properties.name!,
    detail: [...new Set([properties.city, properties.state, properties.country])].filter(Boolean).join(", "),
    position: geometry.coordinates,
  }));
}
