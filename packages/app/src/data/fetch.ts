export async function getJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response.json();
}

/** Remembers successful answers. A failed request can be tried again. */
export function once<Args extends unknown[], T>(load: (...args: Args) => Promise<T>) {
  const answers = new Map<string, Promise<T>>();
  return (...args: Args) => {
    const key = args.join();
    const answer = answers.get(key) ?? load(...args);
    answers.set(key, answer);
    answer.catch(() => answers.delete(key));
    return answer;
  };
}

/** Waiting time before a failed tile is asked again, in milliseconds. */
export const RETRY = 5000;
