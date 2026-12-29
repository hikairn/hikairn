import { countFar, type Outing, progressOf } from "@hikairn/engine";
import { Pause, Play, Square } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { askPhone } from "../data/phone.ts";
import { rating } from "../data/rating.ts";
import { useI18n } from "../i18n.ts";
import { Button } from "../ui/button.tsx";
import { lineOf } from "../useOuting.ts";

/** Points added between two readings of the climb. */
const OFTEN = 10;

/** Seconds walked so far, which go on between two positions. */
function useClock({ state, parts }: Outing, walked: number) {
  const [now, setNow] = useState(Date.now);
  const running = state === "recording";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const last = parts.at(-1)!.at(-1);
  return running && last ? walked + Math.max(0, now - last.time) / 1000 : walked;
}

/** The walk being recorded, in place of everything else at the bottom of the screen: how it goes, and what one can do. */
export function OutingSheet({ outing }: { outing: Outing }) {
  const { t, format } = useI18n();
  const [{ ascent }, setClimb] = useState({ ascent: 0, descent: 0 });
  const progress = useMemo(() => progressOf(outing.parts), [outing]);
  const line = useMemo(() => lineOf(outing), [outing]);
  const seconds = useClock(outing, progress.seconds);
  const turn = Math.floor(line.length / OFTEN);
  useEffect(() => {
    if (line.length > 1) rating.climb(line).then(setClimb, () => {});
  }, [outing.id, turn]);

  const last = outing.parts.at(-1)!.at(-1);
  const strayed = outing.line && last && countFar(outing.line, last, 0) > 0;
  const figures = [[t.hours, format.clock(seconds)], [t.distance, format.length(progress.distance)], [t.climb, format.metres(ascent)]];
  return (
    <section aria-label={outing.name} className="grid gap-3 p-4">
      {strayed && <p role="alert" className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground">{t.strayed}</p>}
      <dl className="grid grid-cols-3 text-center">
        {figures.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>
        ))}
      </dl>
      {/* One cannot finish by mistake, as it takes a pause first. */}
      {outing.state === "recording"
        ? <Button className="h-12" onClick={() => askPhone({ type: "pause" })}><Pause />{t.pause}</Button>
        : (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" className="h-12" onClick={() => askPhone({ type: "finish" })}><Square />{t.finishOuting}</Button>
            <Button className="h-12" onClick={() => askPhone({ type: "resume" })}><Play />{t.resume}</Button>
          </div>
        )}
    </section>
  );
}
