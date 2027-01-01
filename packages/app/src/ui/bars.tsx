import { useState } from "react";

interface Bar {
  value: number;
  /** What is under it, where there is room. */
  mark: string;
  /** What it stands for, with its value. */
  label: string;
}

/** Letters that fit under the bars on the smallest phones. */
const ROOM = 40;

/**
 * Bars side by side, from zero. The one that is pointed at or touched says what it is. Without
 * `onOpen`, they lead nowhere.
 */
export function Bars({
  bars,
  highest,
  onOpen,
}: {
  bars: Bar[];
  highest: string;
  onOpen?: (index: number) => void;
}) {
  const [pointed, setPointed] = useState<number | null>(null);
  const most = Math.max(...bars.map(({ value }) => value));
  const longest = Math.max(...bars.map(({ mark }) => mark.length)) + 1;
  const step = Math.ceil((bars.length * longest) / ROOM);
  return (
    <div className="grid gap-1 caption tabular-nums" onPointerLeave={() => setPointed(null)}>
      <p className="border-b pb-1">{bars[pointed ?? -1]?.label ?? highest}</p>
      <div className="flex h-28 justify-between gap-0.5">
        {bars.map(({ value, label }, i) => (
          <button
            key={i}
            type="button"
            aria-label={label}
            className="group flex min-w-0 flex-1 items-end justify-center rounded-sm focus-ring"
            onPointerEnter={() => setPointed(i)}
            onFocus={() => setPointed(i)}
            onBlur={() => setPointed(null)}
            onClick={() => onOpen?.(i)}
          >
            <span
              className="w-full max-w-6 rounded-t-sm bg-primary group-hover:opacity-70"
              style={{ height: `${most && (value / most) * 100}%`, minHeight: value ? 2 : 0 }}
            />
          </button>
        ))}
      </div>
      {/* What is written here must not make a narrow column wider. */}
      <div className="flex w-0 min-w-full gap-0.5 border-t pt-1" aria-hidden="true">
        {bars.map(({ mark }, i) => (
          <span key={i} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
            {i % step === 0 && mark}
          </span>
        ))}
      </div>
    </div>
  );
}
