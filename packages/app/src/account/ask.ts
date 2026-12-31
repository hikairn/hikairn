import type { useClerk } from "@clerk/react";
import type { Ask } from "../data/sync.ts";

declare global {
  interface Window {
    /** There once the user wants an account. */
    Clerk?: ReturnType<typeof useClerk>;
  }
}

/** Asks the server of the accounts, as the one who is signed in. */
export const ask = (async (method, path, body) => {
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await window.Clerk?.session?.getToken()}`,
      "Content-Type": "application/json",
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
  return response.json();
}) as Ask;
