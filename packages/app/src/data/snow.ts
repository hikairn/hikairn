import { dayNumber, isFresh, open, SNOW, snowOn } from "@hikairn/snow";
import { find, once } from "./fetch.ts";
import { tileUrl } from "./sources.ts";

/** Today, by the clock of the device, as a date such as 2026-12-30. */
export function dateToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

const loadFile = once(async (today: number, z: number, x: number, y: number) => {
  const response = await find(location.origin + tileUrl(SNOW, z, x, y));
  const file = response && await open(response.body!);
  // One that was kept too long counts as a failure, so that it is asked for again.
  if (file && !isFresh(file, today)) throw new Error("This snow is too old.");
  return file;
});

/** The snow of a tile on a day, or `null` where nobody knows. */
export async function loadSnow(day: number, z: number, x: number, y: number) {
  const file = await loadFile(dayNumber(dateToday()), z, x, y);
  return file && snowOn(file, day);
}
