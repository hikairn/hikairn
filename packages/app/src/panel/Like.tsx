import type { Track } from "@hikairn/engine";
import { useLiveQuery } from "dexie-react-hooks";
import { saved } from "../data/database.ts";
import type { Hike } from "../data/hikes.ts";
import { describe, toggleSaved } from "../data/saved.ts";
import { HeartButton } from "./HeartButton.tsx";

/** Likes a marked hike from a list, which keeps it among those of the user. */
export function Like({ hike: { id, name }, track }: { hike: Hike; track?: Track }) {
  const liked = useLiveQuery(() => saved.get(String(id)), [id]);
  return (
    <HeartButton
      liked={!!liked}
      disabled={!track}
      onClick={() => toggleSaved(String(id), name, describe(track!))}
    />
  );
}
