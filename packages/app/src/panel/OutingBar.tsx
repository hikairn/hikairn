import { countFar, progressOf } from "@rando/engine";
import { Pause, Play, Square } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { askPhone } from "../data/phone.ts";
import { rating } from "../data/rating.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { lineOf } from "../useOuting.ts";
import { Figures } from "./Figures.tsx";

/** Points added between two readings of the climb. */
const OFTEN = 10;

/** The walk being recorded: how it goes, and what one can do. */
export function OutingBar() {
  const { t } = useI18n();
  const outing = useStore((state) => state.outing);
  const [climb, setClimb] = useState({ ascent: 0, descent: 0 });
  const progress = useMemo(() => progressOf(outing?.parts ?? []), [outing]);
  const line = useMemo(() => (outing ? lineOf(outing) : []), [outing]);
  const turn = Math.floor(line.length / OFTEN);
  useEffect(() => {
    if (line.length > 1) rating.climb(line).then(setClimb, () => {});
  }, [outing?.id, turn]);

  if (!outing || outing.state === "finished") return null;
  const last = outing.parts.at(-1)!.at(-1);
  const strayed = outing.line && last && countFar(outing.line, last, 0) > 0;
  const paused = outing.state === "paused";
  const change = paused ? t.resume : t.pause;
  return (
    <div className="floating grid w-fit gap-1 p-1.5 pl-4">
      <div className="flex items-center gap-3 font-semibold tabular-nums">
        <Figures summary={{ ...climb, distance: progress.distance, hours: progress.seconds / 3600 }} />
        <div className="flex">
          <Button variant="ghost" size="icon" aria-label={change} title={change} onClick={() => askPhone({ type: paused ? "resume" : "pause" })}>{paused ? <Play /> : <Pause />}</Button>
          <Popover>
            <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label={t.finishOuting} title={t.finishOuting}><Square /></Button></PopoverTrigger>
            <PopoverContent align="end" className="w-auto p-1" aria-label={t.finishOuting}><Button variant="ghost" onClick={() => askPhone({ type: "finish" })}><Square />{t.finishOuting}</Button></PopoverContent>
          </Popover>
        </div>
      </div>
      {strayed && <p role="alert" className="pb-1.5">{t.strayed}</p>}
    </div>
  );
}
