/**
 * Longest that a request can take, in milliseconds. A slow network in the mountains needs some time
 * for a heavy tile.
 */
const LONGEST = 60_000;

/** Answer of a server, or `null` when it has nothing there. */
export async function find(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(LONGEST) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${response.status} from ${new URL(url).host}`);
  return response;
}

export async function getJson<T>(url: string): Promise<T> {
  const response = await find(url);
  if (!response) throw new Error(`Nothing at ${url}`);
  return response.json();
}

/** A picture as the browser reads it, or `null` when there is none. */
export async function findBitmap(url: string, options?: ImageBitmapOptions) {
  const response = await find(url);
  return response && createImageBitmap(await response.blob(), options);
}
