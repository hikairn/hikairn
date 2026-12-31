import { distancesOf, type Track } from "@hikairn/engine";
import { Scissors } from "lucide-react";
import { useMemo, useState } from "react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Button, IconButton } from "../ui/button.tsx";
import { Slider } from "../ui/slider.tsx";
import { Card } from "./Card.tsx";
import { Profile } from "./Profile.tsx";

/** Steps of the slider from one end to the other. */
const STEPS = 500;

/** The profile of a track. The ends of a hike that the user keeps can be cut there. */
export function ProfileCard({ track }: { track: Track }) {
  const { t, format } = useI18n();
  // A route is changed by its stops, and a marked hike is not theirs.
  const isOwn = useStore(
    ({ selection }) => !!selection?.saved && !selection.id && !selection.stops && !selection.rough,
  );
  const distances = useMemo(() => distancesOf(track), [track]);
  const total = distances.at(-1)!;
  /** What will be kept, while the ends are chosen. */
  const [ends, setEnds] = useState<[from: number, to: number] | null>(null);
  const [from, to] = ends ?? [0, total];

  const choose = (next: number[]) => {
    const moved = next[0] === from ? next[1] : next[0];
    setEnds([next[0], next[1]]);
    useStore.setState({ cursor: distances.findIndex((distance) => distance >= moved) });
  };
  const shorten = async () => {
    await useStore.getState().shorten(from, to);
    setEnds(null);
  };

  return (
    <Card
      title={t.profile}
      aside={
        isOwn && (
          <IconButton
            label={t.shorten}
            aria-pressed={!!ends}
            onClick={() => setEnds(ends ? null : [0, total])}
          >
            <Scissors />
          </IconButton>
        )
      }
    >
      <Profile track={track} kept={ends && [from / total, to / total]} />
      {ends && (
        <>
          <Slider
            aria-label={t.shorten}
            max={total}
            step={total / STEPS}
            minStepsBetweenThumbs={1}
            value={[from, to]}
            onValueChange={choose}
          />
          <p className="caption">{t.shortenUse}</p>
          <Button disabled={from === 0 && to === total} onClick={shorten}>
            <Scissors />
            {t.keepOnly(format.length(to - from))}
          </Button>
        </>
      )}
    </Card>
  );
}
