import type { Saved } from "./saved.ts";
import { boolean, type infer as Infer, maxLength, object, regex, string } from "zod/mini";

/** The name that others find someone by. */
export const Handle = string().check(regex(/^[a-z0-9_]{3,20}$/));
/** How others see someone. Their picture stays at Clerk. */
export const Profile = object({
  handle: Handle,
  picture: string().check(regex(/^(https:\/\/img\.clerk\.com\/[\w\-./?=&%]*)?$/), maxLength(1000)),
  /** Whether everyone sees the hikes that they share, and not only their friends. */
  open: boolean(),
});
export type Profile = Infer<typeof Profile>;

/** What someone is for the user: a friend, someone who was asked or who asks, or nobody yet. */
export type Bond = "me" | "friends" | "asked" | "asking" | "none";

/** Someone in a list. */
export interface Person {
  handle: string;
  picture: string;
  /** Not told by a search. */
  bond?: Bond;
}

/** A hike that someone shares, without its trace. */
export type Shared = Pick<Saved, "id" | "name" | "made" | "outing"> &
  Omit<Saved["summary"], "hours"> & { hours: number | null; likes: number; isLiked: boolean };

/** Someone, with the hikes that they share, or `null` when the user cannot see them. */
export interface Someone extends Required<Person> {
  open: boolean;
  hikes: Shared[] | null;
}
