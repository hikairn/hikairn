import { type Ask, Full, Refusal } from "../data/sync.ts";

/** Asks the server of the accounts, as the one that a session is for. */
export async function askWith<Answer>(
  session: string | null | undefined,
  ...[method, path, body]: Parameters<Ask>
): Promise<Answer> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${session}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (response.ok) return response.json();
  const { status } = response;
  if (status === 403) throw new Full();
  // Without a good session, or after too many requests, all is refused, and it can work later.
  const isRefused = status >= 400 && status < 500 && ![401, 429].includes(status);
  throw new (isRefused ? Refusal : Error)(`${method} ${path}: ${status}`);
}

/** Asks the server of the accounts, as the one who is signed in. */
export const ask: Ask = async (...what) =>
  askWith(await window.Clerk?.session?.getToken(), ...what);
