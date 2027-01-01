import { distancesOf, type Track } from "@hikairn/engine";
import { Scissors } from "lucide-react";
import { useMemo } from "react";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Button, Chip } from "../ui/button.tsx";
import { Slider } from "../ui/slider.tsx";
import { Card } from "./Card.tsx";
import { Profile } from "./Profile.tsx";

/** Steps of the slider from one end to the other. */
const STEPS = 500;

/** The profile of a track. The ends of a walk or of a hike from a file can be cut there. */
export function ProfileCard({ track }: { track: Track }) {
  const { t, format } = useI18n();
  // A route is changed by its stops, and a marked hike is not theirs.
  const isOwn = useStore(
    ({ selection }) => !!selection?.trace && !selection.id && !selection.stops && !selection.rough,
  );
  const distances = useMemo(() => distancesOf(track), [track]);
  const total = distances.at(-1)!;
  const { kept, shorten } = useParts("kept", "shorten");
  const [from, to] = kept ?? [0, total];

  const choose = (next: number[]) => {
    const moved = next[0] === from ? next[1] : next[0];
    useStore.setState({
      kept: [next[0], next[1]],
      cursor: distances.findIndex((distance) => distance >= moved),
    });
  };

  return (
    <Card
      title={t.profile}
      aside={
        isOwn && (
          <Chip
            aria-pressed={!!kept}
            onClick={() => useStore.setState({ kept: kept ? null : [0, total] })}
          >
            <Scissors />
            {t.shorten}
          </Chip>
        )
      }
    >
      <Profile track={track} />
      {kept && (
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
          <Button lively disabled={from === 0 && to === total} onClick={shorten}>
            <Scissors />
            {t.keepOnly(format.length(to - from))}
          </Button>
        </>
      )}
    </Card>
  );
}
