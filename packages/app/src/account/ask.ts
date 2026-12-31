import type { useClerk } from "@clerk/react";
import type { Ask } from "../data/sync.ts";

declare global {
  interface Window {
    /** There once the user wants an account. */
    Clerk?: ReturnType<typeof useClerk>;
  }
}

/** What the server refuses, and why, as the number of the answer. */
export class Refusal extends Error {
  status: number;
  constructor(status: number) {
    super(`The server of the accounts answered ${status}.`);
    this.status = status;
  }
}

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
  if (!response.ok) throw new Refusal(response.status);
  return response.json();
}

/** Asks the server of the accounts, as the one who is signed in. */
export const ask: Ask = async (...what) =>
  askWith(await window.Clerk?.session?.getToken(), ...what);
