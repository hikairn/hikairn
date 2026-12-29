import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";

/** What explains an answer, folded so that the answer stands alone. */
export function Notes({ children }: { children: ReactNode[] }) {
  const { t } = useI18n();
  const notes = children.filter(Boolean);
  if (!notes.length) return null;
  return (
    <details className="group text-xs text-muted-foreground">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm py-1 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 transition-transform group-open:rotate-90" />{t.details}
      </summary>
      <div className="grid gap-2 pt-2">{notes.map((note, i) => <p key={i}>{note}</p>)}</div>
    </details>
  );
}
