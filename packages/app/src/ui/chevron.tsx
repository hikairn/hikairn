import { cn } from "cn";
import { ChevronDown } from "lucide-react";

/** Side of a button where something unfolds. */
export type Side = "top" | "bottom";

/** Points to where something unfolds from the button it is in, then to where it folds again. */
export const Chevron = ({ side = "bottom" }: { side?: Side }) => (
  <ChevronDown
    aria-hidden
    className={cn(
      "inline size-4! shrink-0 text-muted-foreground opacity-60 transition-transform",
      side === "top"
        ? "rotate-180 in-aria-expanded:rotate-0"
        : "in-open:rotate-180 in-aria-expanded:rotate-180",
    )}
  />
);
