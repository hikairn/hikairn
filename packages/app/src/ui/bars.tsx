import { cn } from "cn";
import { useState } from "react";
import { useI18n } from "../i18n.ts";

interface Bar {
  value: number;
  /** What is under it, where there is room. */
  mark: string;
  /** What it stands for. */
  name: string;
}

/** Letters that fit under the bars on the smallest phones. */
const ROOM = 34;
/** Lines across the bars, at most. */
const LINES = 3;

/** Round numbers under the highest one: 1, 2 or 5 and their tenfolds. */
function roundsUnder(most: number) {
  const least = most / (LINES + 1);
  const ten = 10 ** Math.floor(Math.log10(least));
  const step = [1, 2, 5, 10].map((times) => times * ten).find((step) => step > least)!;
  return Array.from({ length: Math.floor(most / step) }, (_, i) => (i + 1) * step);
}

/**
 * Bars side by side, from zero, over a few lines that give the scale in some unit. The one that is
 * pointed at or touched tells its value beside it. Without `onOpen`, they lead nowhere.
 */
export function Bars({
  bars,
  unit: { unit, size },
  write,
  onOpen,
}: {
  bars: Bar[];
  /** Its name, and how much of the values it holds. */
  unit: { unit: string; size: number };
  write: (value: number) => string;
  onOpen?: (index: number) => void;
}) {
  const { format } = useI18n();
  const [pointed, setPointed] = useState<number | null>(null);
  const most = Math.max(...bars.map(({ value }) => value)) || size;
  const shareOf = (value: number) => `${(value / most) * 100}%`;
  const rounds = roundsUnder(most / size);
  const longest = Math.max(...bars.map(({ mark }) => mark.length)) + 1;
  const step = Math.ceil((bars.length * longest) / ROOM);
  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 caption tabular-nums"
      onPointerLeave={() => setPointed(null)}
    >
      <div className="relative flex h-32 justify-between gap-0.5">
        {rounds.map((round) => (
          <span
            key={round}
            className="absolute inset-x-0 border-t"
            style={{ bottom: shareOf(round * size) }}
          />
        ))}
        {bars.map(({ value, name }, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${name}: ${write(value)}`}
            className="relative flex min-w-0 flex-1 items-end justify-center rounded-sm focus-ring"
            onPointerEnter={() => setPointed(i)}
            onFocus={() => setPointed(i)}
            onBlur={() => setPointed(null)}
            onClick={() => onOpen?.(i)}
          >
            <span
              className={cn(
                "w-full max-w-6 rounded-t-sm bg-primary transition-opacity",
                pointed !== null && pointed !== i && "opacity-30",
              )}
              style={{ height: shareOf(value), minHeight: value ? 2 : 0 }}
            />
            {pointed === i && (
              // Its top is at that of the bar, or as low as it goes.
              <span
                className={cn(
                  "pointer-events-none absolute z-1 mx-1 floating border px-2 py-1 text-left whitespace-nowrap",
                  i < bars.length / 2 ? "left-full" : "right-full",
                )}
                style={{ bottom: `max(0px, ${shareOf(value)} - 3.25rem)` }}
              >
                {name}
                <span className="block text-sm font-semibold text-foreground">{write(value)}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="relative" aria-hidden>
        {rounds.map((round) => (
          <span key={round}>
            {/* One holds the width of the column, and the other one is at its height. */}
            <span className="block h-0 overflow-hidden">{`${format.number(round, 1)} ${unit}`}</span>
            <span
              className="absolute left-0 translate-y-1/2 leading-none whitespace-nowrap"
              style={{ bottom: shareOf(round * size) }}
            >
              {`${format.number(round, 1)} ${unit}`}
            </span>
          </span>
        ))}
      </div>
      <div className="flex gap-0.5 border-t pt-1" aria-hidden>
        {bars.map(({ mark }, i) => (
          <span key={i} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
            {i % step === 0 && mark}
          </span>
        ))}
      </div>
    </div>
  );
}
