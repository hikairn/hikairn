/** Answer of a server, or `null` when it has nothing there. The error only names the server, as an address may hold a key. */
export async function find(url: string, options?: RequestInit) {
  const response = await fetch(url, options);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${response.status} from ${new URL(url).host}`);
  return response;
}

export async function getJson<T>(url: string): Promise<T> {
  const response = await find(url);
  if (!response) throw new Error(`Nothing at ${url}`);
  return response.json();
}

/** Remembers successful answers, or only the last ones used. A failed request can be tried again. */
export function once<Args extends unknown[], T>(load: (...args: Args) => Promise<T>, kept = Infinity) {
  const answers = new Map<string, Promise<T>>();
  return (...args: Args) => {
    const key = args.join();
    const answer = answers.get(key) ?? load(...args);
    answers.delete(key);
    answers.set(key, answer);
    if (answers.size > kept) answers.delete(answers.keys().next().value!);
    answer.catch(() => answers.delete(key));
    return answer;
  };
}

/** A picture as the browser reads it, or `null` when there is none. */
export async function findBitmap(url: string, options?: ImageBitmapOptions) {
  const response = await find(url);
  return response && createImageBitmap(await response.blob(), options);
}
