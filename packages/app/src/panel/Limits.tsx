import { SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { EVERYTHING, isEverything, type Range, type Scale, STEPS } from "../limits.ts";
import { useParts } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";
import { Flyout } from "../ui/flyout.tsx";
import { Slider } from "../ui/slider.tsx";
import { Notes } from "./Notes.tsx";

/** Those told by their levels, then those told by a measure. */
const levels = [["grade", "T"], ["exposure", "E"]] as const;
const measures = ["distance", "duration"] as const;

/** Writes both ends of a range. The last one of its scale also stands for all that is beyond, which a plus tells. */
function useEnds() {
  const { format } = useI18n();
  return (scale: (typeof measures)[number], range: Range) => {
    const write = (value: number) => (scale === "distance" ? format.measure("distance", value) : format.hours(value));
    const [least, most] = range[scale];
    return [write(least), write(most) + (most === EVERYTHING[scale][1] ? " +" : "")];
  };
}

/** Chooses a range on a scale, which `children` write, or everything. */
function ScaleRange({ scale, text, children }: { scale: Scale; text?: string; children: ReactNode }) {
  const { t, format } = useI18n();
  const { range, setRange } = useParts("range", "setRange");
  const [first, last] = EVERYTHING[scale];
  return (
    <Field className="gap-0" label={t[scale]} chosen={children} all={[isEverything(scale, range), () => setRange({ [scale]: EVERYTHING[scale] })]}>
      <Slider
        aria-label={t[scale]} aria-valuetext={text} min={first} max={last} step={scale === "distance" ? format.measures.distance.size : STEPS[scale]} value={range[scale]}
        onValueChange={([least, most]) => setRange({ [scale]: [least, most] })}
      />
    </Field>
  );
}

/** What the user wants of a hike: how hard and how exposed, then how long. What the hardest levels mean is folded under it. */
export function Limits() {
  const { t, format } = useI18n();
  const { range } = useParts("range");
  const ends = useEnds();
  const meanings = { grade: t.gradeMeanings, exposure: t.exposureMeanings(format.height) };
  return (
    <Flyout
      label={t.limits} className="grid gap-3"
      button={(
        <Button variant="floating" className="h-auto min-h-10 max-w-full shrink flex-wrap tabular-nums max-md:px-2!">
          <SlidersHorizontal className="max-md:hidden" />
          {levels.map(([scale, letter]) => (
            <span key={scale} className="flex items-center gap-0.5"><Level scale={letter} level={range[scale][0]} /><span className="max-md:hidden">–</span><Level scale={letter} level={range[scale][1]} /></span>
          ))}
          {measures.filter((scale) => !isEverything(scale, range)).map((scale) => <span key={scale} className="text-xs">{ends(scale, range).join(" – ")}</span>)}
        </Button>
      )}
    >
      {levels.map(([scale, letter]) => (
        <ScaleRange key={scale} scale={scale}><Level scale={letter} level={range[scale][0]} />–<Level scale={letter} level={range[scale][1]} /></ScaleRange>
      ))}
      {measures.map((scale) => {
        const text = ends(scale, range).join(" – ");
        return <ScaleRange key={scale} scale={scale} text={text}>{text}</ScaleRange>;
      })}
      <Notes>{[...levels.map(([scale, letter]) => <><strong>{letter}{range[scale][1]}</strong> {meanings[scale][range[scale][1]]}</>), t.ratingLimits]}</Notes>
    </Flyout>
  );
}
