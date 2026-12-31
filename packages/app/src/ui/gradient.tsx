import type { CSSProperties } from "react";

interface Props {
  /** What it tells, when nothing beside it does. */
  label?: string;
  look: CSSProperties;
  /** What is written under it, with places from 0 to 1. */
  marks: { at: number; label: string }[];
}

/** Colors that change little by little, with what they mean. */
export function Gradient({ label, look, marks }: Props) {
  return (
    <div className="grid gap-1">
      {label && <p className="text-sm">{label}</p>}
      <span className="h-5 rounded-sm border" style={look} />
      <span className="relative h-4 text-xs text-muted-foreground tabular-nums">
        {marks.map(({ at, label }) => <span key={at} className="absolute whitespace-nowrap" style={{ left: `${100 * at}%`, translate: `${-100 * at}%` }}>{label}</span>)}
      </span>
    </div>
  );
}
