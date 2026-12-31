import { LRUCache } from "lru-cache";

/** Answer of a server, or `null` when it has nothing there. */
export async function find(url: string) {
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${response.status} from ${new URL(url).host}`);
  return response;
}

export async function getJson<T>(url: string): Promise<T> {
  const response = await find(url);
  if (!response) throw new Error(`Nothing at ${url}`);
  return response.json();
}

/** Most that the page, or a worker, remembers of what it read and worked out, in bytes. */
export const ROOM = 64 * 2 ** 20;
/** What an object takes besides what it holds, in bytes, about. */
const OBJECT = 48;

/** Weight of an answer in bytes, about, with all that it holds. */
function weigh(answer: unknown) {
  const [seen, left] = [new Set<unknown>(), [answer]];
  let bytes = 1;
  while (left.length) {
    const value = left.pop();
    if (typeof value === "string") bytes += value.length;
    else if (typeof value !== "object" || value === null) bytes += 8;
    else if (!seen.has(value)) {
      seen.add(value);
      bytes += OBJECT;
      if (ArrayBuffer.isView(value)) bytes += value.byteLength;
      else if (typeof ImageBitmap !== "undefined" && value instanceof ImageBitmap) bytes += 4 * value.width * value.height;
      else for (const held of value instanceof Map ? value.values() : Object.values(value)) left.push(held);
    }
  }
  return bytes;
}

/** All that is remembered, whatever it is, the last used being kept. A single limit in bytes suits a few heavy answers as well as many light ones. */
const memory = new LRUCache<string, Promise<unknown>>({ maxSize: ROOM });
let kinds = 0;

/** Remembers successful answers as long as there is room. A failed request can be tried again. What holds thousands of points tells its own weight, as going through them takes long. */
export function once<Args extends unknown[], T>(load: (...args: Args) => Promise<T>, weightOf: (answer: T) => number = weigh) {
  const kind = kinds++;
  return (...args: Args) => {
    const key = `${kind}:${args.join()}`;
    const known = memory.get(key) as Promise<T> | undefined;
    if (known) return known;
    const answer = load(...args);
    const isLast = () => memory.peek(key) === answer;
    // Its weight is only known once it is there.
    memory.set(key, answer, { size: 1 });
    answer.then((value) => { if (isLast()) memory.set(key, answer, { size: weightOf(value) }); }, () => { if (isLast()) memory.delete(key); });
    return answer;
  };
}

/** A picture as the browser reads it, or `null` when there is none. */
export async function findBitmap(url: string, options?: ImageBitmapOptions) {
  const response = await find(url);
  return response && createImageBitmap(await response.blob(), options);
}
