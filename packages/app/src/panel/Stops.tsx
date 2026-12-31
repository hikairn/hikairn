import { clamp, isSame, lengthOf } from "@hikairn/engine";
import { cn } from "cn";
import { GripVertical, X } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useState } from "react";
import { useI18n } from "../i18n.ts";
import { placesOf } from "../planning.ts";
import { type Route, useStore } from "../store.ts";
import { IconButton } from "../ui/button.tsx";

/** Height of a stop in the list, in pixels, which is that of `h-10`. */
const ROW = 40;

/**
 * The stops of a route in their order, which a finger, a mouse or the arrows of a keyboard can
 * change.
 */
export function Stops({ stops, legs }: Route) {
  const { t, format } = useI18n();
  const { setStops } = useStore.getState();
  /** The one that is held, and how far it was pulled in pixels. */
  const [held, setHeld] = useState<{ from: number; start: number; by: number } | null>(null);
  const to = held && clamp(held.from + Math.round(held.by / ROW), 0, stops.length - 1);
  const move = (from: number, to: number) => {
    if (from !== to) setStops(stops.toSpliced(from, 1).toSpliced(to, 0, stops[from]));
  };

  const pull = (event: PointerEvent) => {
    if (held) setHeld({ ...held, by: event.clientY - held.start });
  };
  const drop = () => {
    if (held) move(held.from, to!);
    setHeld(null);
  };
  const press = (event: KeyboardEvent, i: number) => {
    const next = i + (event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0);
    if (next === i || next < 0 || next >= stops.length) return;
    event.preventDefault();
    move(i, next);
    // The keyboard follows the stop to its new place.
    event.currentTarget.closest("ol")!.children[next].querySelector("button")!.focus();
  };
  /** Pixels by which a stop makes room for the one that is held. */
  const shiftOf = (i: number) => {
    if (!held) return 0;
    if (i === held.from) return held.by;
    return i > held.from && i <= to! ? -ROW : i < held.from && i >= to! ? ROW : 0;
  };
  const places = placesOf(stops);
  const linked = legs.every((leg) => leg);
  /** How far each stop is from the start, as far as the legs are known. */
  const marks = legs.reduce(
    (marks, leg) => [...marks, marks.at(-1)! + (leg ? lengthOf(leg.points) : 0)],
    [0],
  );
  return (
    <ol className="-mx-2">
      {stops.map((stop, i) => {
        const number = places.findIndex((place) => isSame(place, stop)) + 1;
        const leg = i ? legs[i - 1] : undefined;
        const altitude = (i ? leg?.points.at(-1) : legs[0]?.points[0])?.[2];
        return (
          <li
            key={i}
            style={{ transform: `translateY(${shiftOf(i)}px)` }}
            className={cn(
              "relative flex h-10 items-center rounded-md bg-background",
              held?.from === i ? "floating z-1" : held && "transition-transform",
            )}
          >
            <button
              type="button"
              aria-label={`${t.stop(number)}, ${t.reorderStop}`}
              title={t.reorderStop}
              className="grid h-full w-8 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground focus-ring active:cursor-grabbing"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                setHeld({ from: i, start: event.clientY, by: 0 });
              }}
              onPointerMove={pull}
              onPointerUp={drop}
              onPointerCancel={() => setHeld(null)}
              onKeyDown={(event) => press(event, i)}
            >
              <GripVertical className="size-4" />
            </button>
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
              {number}
            </span>
            <span className="mx-2 min-w-0 flex-1 truncate">{i ? t.stop(number) : t.start}</span>
            <span className="flex gap-3 caption whitespace-nowrap tabular-nums">
              {leg === null ? (
                <strong className="font-semibold text-foreground">{t.notLinked}</strong>
              ) : (
                linked && leg && <span>{format.mark(marks[i])}</span>
              )}
              {altitude !== undefined && <span>{format.height(altitude)}</span>}
            </span>
            <IconButton label={t.removeStop} onClick={() => setStops(stops.toSpliced(i, 1))}>
              <X />
            </IconButton>
          </li>
        );
      })}
    </ol>
  );
}
