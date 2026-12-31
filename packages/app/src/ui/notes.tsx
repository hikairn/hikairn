import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";

/** Ends a panel: the warning that always shows, if any, then the explanation, folded by default. */
export function Notes({ warning, children }: { warning?: string; children: ReactNode[] }) {
  const { t } = useI18n();
  const notes = children.filter(Boolean);
  if (!notes.length) return null;
  return (
    <details className="group -my-1 caption">
      <summary className="w-fit cursor-pointer list-none rounded-sm py-1 focus-ring [&::-webkit-details-marker]:hidden">
        {warning}{" "}
        <span className="whitespace-nowrap hover:text-foreground">
          <span className="link">{t.details}</span>
          <ChevronRight className="inline size-4 transition-transform group-open:rotate-90" />
        </span>
      </summary>
      <div className="grid gap-1 pt-1">
        {notes.map((note, i) => (
          <p key={i}>{note}</p>
        ))}
      </div>
    </details>
  );
}
