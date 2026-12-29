import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";

/** Title of a list, which stays in view with what changes the list and what closes it. */
export function ListHead({ title, children }: { title: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="sticky top-0 z-1 flex min-h-14 items-center gap-2 border-b bg-background py-2 pr-3 pl-edge">
      <h2 className="mr-auto font-semibold">{title}</h2>
      {children}
      <Button variant="ghost" size="icon" aria-label={t.close} title={t.close} onClick={() => useStore.setState({ list: null, preview: null })}><X /></Button>
    </div>
  );
}
