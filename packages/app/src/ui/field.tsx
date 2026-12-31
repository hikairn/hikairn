import type { ReactNode } from "react";

interface Props {
  label: string;
  note?: string;
  /** What is chosen, as it is written, or what chooses it when that is small. */
  chosen?: ReactNode;
  children?: ReactNode;
}

/** Something to choose in a panel, beside its name or under it. */
export const Field = ({ label, note, chosen, children }: Props) => (
  <div className="grid gap-1">
    <div className="flex items-center gap-2">
      <div className="mr-auto">
        <span className="font-semibold">{label}</span>
        {note && <p className="caption">{note}</p>}
      </div>
      {chosen && (
        <span className="flex items-center gap-1 whitespace-nowrap text-muted-foreground tabular-nums">
          {chosen}
        </span>
      )}
    </div>
    {children}
  </div>
);
