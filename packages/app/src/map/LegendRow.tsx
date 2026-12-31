import { cn } from "cn";
import type { ReactNode } from "react";
import { useStore } from "../store.ts";

/** How anything that the map leaves out looks in its legend. */
export const LEFT_OUT = "opacity-35 grayscale";

/** A row of the legend. Touching it hides what it explains, or shows it again. */
export function LegendRow({ names, className, children }: { names: string[]; className?: string; children: ReactNode }) {
  const shown = useStore(({ hidden }) => !names.some((name) => hidden.includes(name)));
  return (
    <li>
      <button
        type="button" aria-pressed={shown} onClick={() => useStore.getState().toggleShown(names)}
        className={cn("-mx-1.5 flex w-[calc(100%+.75rem)] items-center gap-2 rounded-md px-1.5 text-left focus-ring hover:bg-muted", !shown && LEFT_OUT, className)}
      >
        {children}
      </button>
    </li>
  );
}
