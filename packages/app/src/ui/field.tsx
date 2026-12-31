import { cn } from "cn";
import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";
import { Button } from "./button.tsx";

interface Props {
  label: string;
  note?: string;
  /** What is chosen, as it is written. */
  chosen?: ReactNode;
  /** For what can leave nothing out: whether it does, then what a button does to ask for it. */
  all?: [on: boolean, onAll: () => void];
  className?: string;
  children?: ReactNode;
}

/** Something to choose in a panel, under its name. */
export function Field({ label, note, chosen, all, className, children }: Props) {
  const { t } = useI18n();
  return (
    <div className={cn("grid gap-1.5", className)}>
      <div className="flex items-center gap-2">
        <div className="mr-auto"><span className="font-semibold">{label}</span>{note && <p className="caption">{note}</p>}</div>
        {chosen && <span className="flex items-center gap-1 whitespace-nowrap text-muted-foreground tabular-nums">{chosen}</span>}
        {all && <Button variant="ghost" size="small" className="aria-pressed:bg-selected" aria-label={`${label}: ${t.everything}`} aria-pressed={all[0]} onClick={all[1]}>{t.everything}</Button>}
      </div>
      {children}
    </div>
  );
}
