import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";

/** Explanation of an answer, folded by default. */
export function Notes({ children }: { children: ReactNode[] }) {
  const { t } = useI18n();
  const notes = children.filter(Boolean);
  if (!notes.length) return null;
  return (
    <details className="group caption">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm py-1 focus-ring hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 transition-transform group-open:rotate-90" /><span className="link">{t.details}</span>
      </summary>
      <div className="grid gap-2 pt-2">{notes.map((note, i) => <p key={i}>{note}</p>)}</div>
    </details>
  );
}
