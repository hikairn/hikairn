import { cn } from "cn";
import { type CSSProperties, Fragment } from "react";

interface Scale {
  /** What it tells, where there are several of them. */
  label?: string;
  look: CSSProperties;
  /** What is written under it, with places from 0 to 1. */
  marks: { at: number; label: string }[];
}

/** Colors that change little by little, one line for each scale, with what they mean. */
export const Gradients = ({ scales }: { scales: Scale[] }) => (
  <div className="grid grid-cols-[auto_1fr] items-center gap-y-1">
    {scales.map(({ label, look, marks }, i) => (
      <Fragment key={i}>
        <span className={cn("row-span-2", label && "pr-3")}>{label}</span>
        <span className="h-3 rounded-sm border bg-origin-border" style={look} />
        <span className="relative h-4 text-xs/4 text-muted-foreground tabular-nums">
          {marks.map(({ at, label }) => (
            <span
              key={at}
              className="absolute whitespace-nowrap"
              style={{ left: `${100 * at}%`, translate: `${-100 * at}%` }}
            >
              {label}
            </span>
          ))}
        </span>
      </Fragment>
    ))}
  </div>
);
