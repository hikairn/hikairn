import { cn } from "cn";

/** Holds the place of what is still loading. It moves like the bar at the top of the app. */
export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn("loading rounded-sm", className)} />
);
