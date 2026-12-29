import { COLOUR, SCALE } from "@hikairn/coverage";
import { centreOf } from "@hikairn/engine";
import { Signal } from "lucide-react";
import { useRef } from "react";
import { useI18n } from "../i18n.ts";
import { Notes } from "../panel/Notes.tsx";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { Field } from "../ui/field.tsx";
import { MapPopover } from "../ui/map-popover.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { Switch } from "../ui/switch.tsx";
import { useAnswer } from "../useAnswer.ts";
import { listOperators } from "./reception.ts";

/** Generations from which antennas can count. */
const GENERATIONS = ["2", "3", "4"] as const;
/** Operators to choose from, at most: those with the most antennas around. */
const MOST = 8;

/** Chooses the antennas that count, by their technology and by their operator. */
function NetworkChoice() {
  const { t } = useI18n();
  const { networks, bounds } = useParts("networks", "bounds");
  const { least, operators } = networks;
  const change = (part: Partial<typeof networks>) => useStore.setState({ networks: { ...networks, ...part } });
  const answer = useAnswer(bounds !== null && (() => listOperators(centreOf(bounds), least)), [bounds, least]);
  // The last list stays until the next one is known.
  const last = useRef<string[]>(undefined);
  if (answer) last.current = answer;
  const around = answer ?? last.current;
  // Those chosen elsewhere come last, so that none moves when it is chosen.
  const names = [...new Set([...(around ?? []).slice(0, MOST), ...operators])];
  const toggle = (name: string) => change({ operators: operators.includes(name) ? operators.filter((other) => other !== name) : [...operators, name] });
  return (
    <>
      <Field label={t.technology}>
        <Choice small label={t.technology} value={`${least}`} onChange={(value) => change({ least: +value })} options={GENERATIONS.map((generation) => [generation, `${generation}G +`])} />
      </Field>
      <Field label={t.operators} all={[!operators.length, () => change({ operators: [] })]}>
        {!around && answer === undefined ? <Skeleton className="h-8" /> : (
          <div className="flex flex-wrap gap-1">
            {names.map((name) => (
              <Button key={name} variant="outline" className="h-8 px-2.5 aria-pressed:bg-selected" aria-pressed={operators.includes(name)} onClick={() => toggle(name)}>{name}</Button>
            ))}
          </div>
        )}
      </Field>
    </>
  );
}

/** Shows where a phone should find a network, and what that is worth. */
export function ReceptionControl() {
  const { t, format } = useI18n();
  const reception = useStore((state) => state.reception);
  return (
    <MapPopover icon={Signal} label={t.reception} on={reception}>
        <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
          {t.reception}
          <Switch checked={reception} onCheckedChange={(value) => useStore.setState({ reception: value })} />
        </label>
        {reception && <NetworkChoice />}
        <div className="grid gap-1 caption tabular-nums">
          <p className="text-sm text-foreground">{t.receptionChance}</p>
          <div className="h-3 rounded-sm border" style={{ background: `linear-gradient(to right, transparent, rgb(${COLOUR.join(" ")}))` }} />
          <div className="relative h-4">
            {SCALE.map(({ chance, at }) => (
              <span key={chance} className="absolute" style={{ left: `${at * 100}%`, transform: `translateX(-${at * 100}%)` }}>{format.percent(chance)}</span>
            ))}
          </div>
        </div>
        <p className="caption">{t.receptionSafety}</p>
        <Notes>{[t.receptionLimits]}</Notes>
    </MapPopover>
  );
}
