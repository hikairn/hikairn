import { ChevronDown } from "lucide-react";

/** Tells that what it is in unfolds something, then folds it again: it turns over once it is open. */
export const Chevron = () => (
  <ChevronDown
    aria-hidden
    className="inline size-4! shrink-0 text-muted-foreground opacity-60 transition-transform in-open:rotate-180 in-aria-expanded:rotate-180"
  />
);
