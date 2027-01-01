import { cn } from "cn";
import { type ComponentProps, type ReactNode, useRef } from "react";

/** What a message looks like, for a text as for a button. */
export const MESSAGE =
  "floating flex min-h-(--small) w-fit items-center gap-2 px-4 py-2 text-center text-sm leading-snug";

/**
 * Where a message shows, over the map and in the middle of its bottom, whatever it tells. It fades
 * as the rest does, and what it told stays meanwhile.
 */
export function MessagePlace({ children, className }: ComponentProps<"div">) {
  const last = useRef<ReactNode>(null);
  if (children) last.current = children;
  return (
    // It is always there, for screen readers to hear what comes in it.
    <div role="status" className={cn("z-panel flex justify-center", className)}>
      <div
        className={cn(
          "transition-[opacity,display] transition-discrete starting:opacity-0",
          !children && "hidden opacity-0",
        )}
      >
        {typeof last.current === "string" ? (
          <p className={MESSAGE}>{last.current}</p>
        ) : (
          last.current
        )}
      </div>
    </div>
  );
}
