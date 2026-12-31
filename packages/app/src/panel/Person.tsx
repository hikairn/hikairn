import { ArrowLeft, Heart } from "lucide-react";
import { useReducer, useState } from "react";
import { ask, Refusal } from "../account/ask.ts";
import type { Bond, Shared, Someone } from "../data/people.ts";
import { read, type Written } from "../data/written.ts";
import { useI18n } from "../i18n.ts";
import { during } from "../loading.ts";
import { useStore } from "../store.ts";
import { Button, IconButton } from "../ui/button.tsx";
import { Face } from "../ui/face.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { useAnswer } from "../useAnswer.ts";
import { HikeRow } from "./HikeRow.tsx";
import { PanelHead } from "./PanelHead.tsx";

const back = () => useStore.setState({ person: null });

/** The profile of someone, with the hikes that they share. */
export function Person({ handle }: { handle: string }) {
  const { t } = useI18n();
  /** Grows each time that something changed, for the profile to be read again. */
  const [changes, again] = useReducer((count: number) => count + 1, 0);
  const [failed, setFailed] = useState(false);
  const path = `/people/${handle}`;
  const someone = useAnswer(
    () =>
      ask<Someone>("GET", path).catch((error) => {
        // They left, or took another name.
        if (error instanceof Refusal && error.status === 404) return "gone" as const;
        throw error;
      }),
    [handle, changes],
    { keep: true },
  );
  /** Does something that needs the server, or tells that it did not work. */
  const tryTo = async (work: () => Promise<unknown>) => {
    setFailed(false);
    await during(work()).catch(() => setFailed(true));
  };
  const change = (method: string, path: string) =>
    tryTo(async () => {
      await ask(method, path);
      again();
    });
  const open = (hike: Shared) =>
    tryTo(async () => {
      const { name, trace } = read(
        await ask<Written>("GET", `${path}/hikes/${encodeURIComponent(hike.id)}`),
      );
      useStore.getState().openTrace(name, trace);
    });

  const known = someone === "gone" ? null : someone;
  const isLost = someone === "gone" || someone === null || failed;
  return (
    <>
      <PanelHead title={handle}>
        <IconButton label={t.friends} onClick={back}>
          <ArrowLeft />
        </IconButton>
      </PanelHead>
      <div className="grid gap-4 p-edge">
        {isLost && (
          <p className="text-muted-foreground">{someone === "gone" ? t.nobody : t.accountFailed}</p>
        )}
        {known && (
          <div className="flex items-center gap-3">
            <Face picture={known.picture} className="size-14" />
            <BondButtons
              bond={known.bond}
              ask={() => change("PUT", `/friends/${handle}`)}
              end={() => change("DELETE", `/friends/${handle}`)}
            />
          </div>
        )}
        {someone === undefined && <Skeleton className="h-14" />}
        {known && !known.hikes?.length && (
          <p className="text-muted-foreground">{known.hikes ? t.noneShared : t.closedProfile}</p>
        )}
      </div>
      <ul className="border-t empty:hidden">
        {known?.hikes?.map((hike) => (
          <li key={hike.id}>
            <SharedRow
              hike={hike}
              onOpen={() => open(hike)}
              onLike={() =>
                change(
                  hike.isLiked ? "DELETE" : "PUT",
                  `${path}/hikes/${encodeURIComponent(hike.id)}/like`,
                )
              }
            />
          </li>
        ))}
      </ul>
    </>
  );
}

/** What the user can do about someone. */
function BondButtons({ bond, ask, end }: { bond: Bond; ask: () => void; end: () => void }) {
  const { t } = useI18n();
  if (bond === "me") return <p className="text-muted-foreground">{t.seenAs}</p>;
  if (bond === "none")
    return (
      <Button size="small" onClick={ask}>
        {t.askFriend}
      </Button>
    );
  return (
    <div className="flex flex-wrap gap-2">
      {bond === "asking" && (
        <Button size="small" onClick={ask}>
          {t.accept}
        </Button>
      )}
      <Button variant="outline" size="small" onClick={end}>
        {{ asking: t.refuse, asked: t.takeBack, friends: t.unfriend }[bond]}
      </Button>
    </div>
  );
}

/** A hike that someone shares, that the user can like. */
function SharedRow({
  hike,
  onOpen,
  onLike,
}: {
  hike: Shared;
  onOpen: () => void;
  onLike: () => void;
}) {
  const { t, format } = useI18n();
  return (
    <HikeRow
      heading={hike.name}
      walk={{
        ...hike,
        hours: hike.outing ? (hike.hours ?? undefined) : undefined,
        level: hike.grade,
      }}
      onClick={onOpen}
      below={
        <Button
          variant="outline"
          size="small"
          aria-label={`${t.like}, ${hike.likes}`}
          aria-pressed={hike.isLiked}
          onClick={onLike}
        >
          <Heart className={hike.isLiked ? "fill-current" : undefined} />
          {format.number(hike.likes)}
        </Button>
      }
    >
      {hike.outing && <span className="caption">{format.moment(hike.made, "day")}</span>}
    </HikeRow>
  );
}
