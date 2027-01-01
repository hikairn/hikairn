import { SCALE } from "@hikairn/coverage";
import { Signal } from "lucide-react";
import { RECEPTION } from "../colors.ts";
import { useI18n } from "../i18n.ts";
import { Notes } from "../ui/notes.tsx";
import { useParts, useStore } from "../store.ts";
import { Chip } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { Gradients } from "../ui/gradient.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { useAnswer } from "../useAnswer.ts";
import { PaintPopover } from "./PaintPopover.tsx";
import { listOperators } from "./reception.ts";
import { useRow } from "./useRow.ts";

/** Generations from which antennas can count. */
const GENERATIONS = ["2", "3", "4"] as const;
/** Operators to choose from, at most: those with the most antennas around. */
const MOST = 8;

/** Chooses the antennas that count, by their technology and by their operator. */
function NetworkChoice() {
  const { t } = useI18n();
  const { networks, center } = useParts("networks", "center");
  const { least, operators } = networks;
  const change = (part: Partial<typeof networks>) =>
    useStore.setState({ networks: { ...networks, ...part } });
  const around = useAnswer(
    center !== null && (() => listOperators(center, least)),
    [center, least],
    { keep: true },
  );
  // Those chosen elsewhere come last, so that none moves when it is chosen.
  const names = [...new Set([...(around ?? []).slice(0, MOST), ...operators])];
  const toggle = (name: string) =>
    change({
      operators: operators.includes(name)
        ? operators.filter((other) => other !== name)
        : [...operators, name],
    });
  return (
    <>
      <Choice
        small
        label={t.technology}
        value={`${least}`}
        onChange={(value) => change({ least: +value })}
        options={GENERATIONS.map((generation) => [generation, `${generation}G +`])}
      />
      {around === undefined ? (
        <Skeleton className="h-(--small)" />
      ) : (
        <div role="group" aria-label={t.operators} className="flex flex-wrap gap-1">
          <Chip aria-pressed={!operators.length} onClick={() => change({ operators: [] })}>
            {t.everything}
          </Chip>
          {names.map((name) => (
            <Chip key={name} aria-pressed={operators.includes(name)} onClick={() => toggle(name)}>
              {name}
            </Chip>
          ))}
        </div>
      )}
    </>
  );
}

/** The color that hides so much of the ground. */
const inkOf = (hides: number) =>
  `color-mix(in srgb, ${RECEPTION.color} ${100 * hides}%, transparent)`;

/** Shows where a phone should find a network, and what that is worth. */
export function ReceptionControl() {
  const { t, format } = useI18n();
  const rowOf = useRow();
  return (
    <PaintPopover icon={Signal} label={t.reception} paint="reception">
      <NetworkChoice />
      <Gradients
        scales={[
          {
            look: rowOf([0, RECEPTION.most].map(inkOf)),
            marks: SCALE.map(({ chance, at }) => ({ at, label: format.percent(chance) })),
          },
        ]}
      />
      <Notes warning={t.receptionSafety}>{[t.receptionLimits]}</Notes>
    </PaintPopover>
  );
}
