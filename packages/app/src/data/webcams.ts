/** Points of all the webcams of the world, in one file. */
export const WEBCAMS = "/webcams.json";

export interface Webcam {
  name?: string;
  url: string;
}

/** The site that an address leads to, as people know it. */
export const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** Public addresses of the webcams of a place, from its tags in OpenStreetMap. */
export function webcamsOf(tags: Record<string, string | undefined>) {
  const page = tags.url ?? tags.website ?? tags["contact:website"];
  const given = tags["contact:webcam"] ?? (tags.surveillance === "webcam" ? page : undefined);
  // Stations that only measure the wind often give their own page as a webcam.
  if (!given || (tags.man_made === "monitoring_station" && given === page)) return [];
  return given.split(/;\s*(?=https?:)/).map((address) => URL.parse(address)).filter((address) => address !== null)
    // One with a password, or without the name of a site, was probably not meant for everyone.
    .filter(({ protocol, username, hostname }) => /^https?:$/.test(protocol) && !username && !/^[\d.]+$|^\[/.test(hostname))
    .map(({ href }) => href);
}
