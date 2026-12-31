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
  return given
    .split(/;\s*(?=https?:)/)
    .map((address) => URL.parse(address))
    .filter((address) => address !== null)
    // A bare number is often that of a private network, where nobody else can go.
    .filter(
      ({ protocol, hostname }) => /^https?:$/.test(protocol) && !/^[\d.]+$|^\[/.test(hostname),
    )
    .map(({ href }) => href);
}
