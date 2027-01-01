import { FALLS } from "@hikairn/engine";
import { SlidersHorizontal } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { EVERYTHING, isEverything, type Range, type Scale, STEPS } from "../limits.ts";
import { useParts } from "../store.ts";
import { Button, Chip } from "../ui/button.tsx";
import { Chevron } from "../ui/chevron.tsx";
import { Field } from "../ui/field.tsx";
import { Slider } from "../ui/slider.tsx";
import { Steady } from "../ui/steady.tsx";
import { Notes } from "../ui/notes.tsx";

/** Those told by their levels, then those told by a measure. */
const levels = [
  ["grade", "T"],
  ["exposure", "E"],
] as const;
const measures = ["distance", "duration"] as const;

/**
 * Writes a range in short. The last measure of a scale also stands for all that is beyond, which a
 * plus tells.
 */
function useWritten() {
  const { format } = useI18n();
  const { size, unit } = format.measures.distance;
  return (scale: Scale, [least, most]: Range[Scale]) => {
    const write = (before: string, by: number, after: string, digits = 0) =>
      before +
      [...new Set([least, most].map((end) => format.number(end / by, digits, digits)))].join("–") +
      after;
    const beyond = most === EVERYTHING[scale][1] ? "+" : "";
    switch (scale) {
      case "grade":
        return write("T", 1, "");
      case "exposure":
        return write("E", 1, "");
      case "distance":
        return write("", size, `${beyond} ${unit}`);
      case "duration":
        return write("", 1, `${beyond} h`, 1);
    }
  };
}

/** From a value of a scale to the next. */
function useNotch() {
  const { size } = useI18n().format.measures.distance;
  return (scale: Scale) => (scale === "distance" ? size : STEPS[scale]);
}

/** Chooses a range on a scale, which `children` write. */
function ScaleRange({
  scale,
  text,
  children,
}: {
  scale: Scale;
  text?: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const step = useNotch()(scale);
  const { range, setRange } = useParts("range", "setRange");
  const [first, last] = EVERYTHING[scale];
  return (
    <Field label={t[scale]} chosen={children}>
      <Slider
        aria-label={t[scale]}
        aria-valuetext={text}
        min={first}
        max={last}
        step={step}
        value={range[scale]}
        onValueChange={([least, most]) => setRange({ [scale]: [least, most] })}
      />
    </Field>
  );
}

/** What the user wants of a hike, in short, on the button that unfolds it. */
export function LimitsButton(props: ComponentProps<typeof Button>) {
  const { t } = useI18n();
  const { range } = useParts("range");
  const written = useWritten();
  const scales = [
    ...levels.map(([scale]) => scale),
    ...measures.filter((scale) => !isEverything(scale, range)),
  ];
  return (
    <Button variant="outline" size="small" className="tabular-nums" title={t.limits} {...props}>
      <SlidersHorizontal />
      {scales.map((scale) => (
        <span key={scale}>{written(scale, range[scale])}</span>
      ))}
      <Chevron />
    </Button>
  );
}

/**
 * How hard and how exposed the user wants a hike, then how long. What the hardest levels mean is
 * folded under it. It unfolds among what it is about, and covers nothing.
 */
export function Limits() {
  const { t, format } = useI18n();
  const { range, setRange } = useParts("range", "setRange");
  const written = useWritten();
  const notchOf = useNotch();
  const everything = [...levels.map(([scale]) => scale), ...measures].every((scale) =>
    isEverything(scale, range),
  );
  const meanings = {
    grade: t.gradeMeanings,
    exposure: t.exposureMeanings(FALLS.map(format.height)),
  };
  return (
    <div className="grid gap-3">
      <Field
        label={t.limits}
        chosen={
          <Chip aria-pressed={everything} onClick={() => setRange(EVERYTHING)}>
            {t.everything}
          </Chip>
        }
      />
      {levels.map(([scale, letter]) => (
        <ScaleRange key={scale} scale={scale}>
          <Level scale={letter} level={range[scale][0]} />–
          <Level scale={letter} level={range[scale][1]} />
        </ScaleRange>
      ))}
      {measures.map((scale) => {
        const [text, last, step] = [
          written(scale, range[scale]),
          EVERYTHING[scale][1],
          notchOf(scale),
        ];
        const widest = [
          written(scale, [last - 3 * step, last - step]),
          written(scale, [last - step, last]),
        ];
        return (
          <ScaleRange key={scale} scale={scale} text={text}>
            <Steady widest={widest}>{text}</Steady>
          </ScaleRange>
        );
      })}
      <Notes>
        {[
          ...levels.map(([scale, letter]) => (
            <>
              <strong>
                {letter}
                {range[scale][1]}
              </strong>{" "}
              {meanings[scale][range[scale][1]]}
            </>
          )),
          t.ratingLimits,
        ]}
      </Notes>
    </div>
  );
}
