import { isAway, type Outing, progressOf } from "@hikairn/engine";
import { Pause, Play, Square, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { askPhone } from "../data/phone.ts";
import { rating } from "../data/rating.ts";
import { useI18n } from "../i18n.ts";
import { Button } from "../ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { useStore } from "../store.ts";
import { FigureGrid } from "./Figures.tsx";
import { SendPlace } from "../SendPlace.tsx";
import { useAnswer } from "../useAnswer.ts";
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

/**
 * The walk being recorded, in place of everything else at the bottom of the screen: how it goes,
 * and what one can do.
 */
export function OutingSheet({ outing }: { outing: Outing }) {
  const { t, format } = useI18n();
  const away = useStore((state) => state.away);
  const progress = useMemo(() => progressOf(outing.parts), [outing]);
  const line = useMemo(() => lineOf(outing), [outing]);
  const seconds = useClock(outing, progress.seconds);
  const ascent =
    useAnswer(
      line.length > 1 && (() => rating.climb(line)),
      [outing.id, Math.floor(line.length / OFTEN)],
      { keep: true },
    ) ?? 0;

  const recording = outing.state === "recording";
  const discard = () => askPhone({ type: "forget", id: outing.id });
  const last = outing.parts.at(-1)!.at(-1);
  const strayed = outing.line && away && last && isAway(outing.line, last, away);
  const figures = [
    [t.hours, format.clock(seconds)],
    [t.distance, format.length(progress.distance)],
    [t.climb, format.height(ascent)],
  ] as const;
  return (
    <section aria-label={outing.name} className="grid gap-4 p-edge">
      {strayed && (
        <p
          role="alert"
          className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground"
        >
          {t.strayed}
        </p>
      )}
      <FigureGrid figures={figures} large />
      <div className="grid grid-cols-2 gap-2">
        {last && (
          <SendPlace place={last} size="large" className="col-span-2">
            {t.sendPosition}
          </SendPlace>
        )}
        {/* One cannot finish by mistake, as it takes a pause first. */}
        {!recording && (
          <Button
            variant="secondary"
            size="large"
            className="col-span-2"
            onClick={() => askPhone({ type: "finish" })}
          >
            <Square />
            {t.finishOuting}
          </Button>
        )}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="secondary" size="large">
              <Trash2 />
              {t.discard}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="grid gap-4">
            <p>{t.discardOuting}</p>
            <Button size="large" onClick={discard}>
              <Trash2 />
              {t.discard}
            </Button>
          </PopoverContent>
        </Popover>
        {recording ? (
          <Button size="large" onClick={() => askPhone({ type: "pause" })}>
            <Pause />
            {t.pause}
          </Button>
        ) : (
          <Button size="large" onClick={() => askPhone({ type: "resume" })}>
            <Play />
            {t.resume}
          </Button>
        )}
      </div>
    </section>
  );
}
