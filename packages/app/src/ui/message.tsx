import { cn } from "cn";
import { type ComponentProps, type ReactNode, useRef } from "react";
import { covers } from "./room.ts";

/** What a message looks like, for a text as for a button. */
export const MESSAGE =
  "floating flex min-h-(--small) w-fit items-center gap-2 px-4 py-2 text-center text-sm leading-snug";

/**
 * Where a message shows, over the map and in the middle of its bottom, whatever it tells. It fades
 * as the rest does, and what it told stays meanwhile.
 */
export function MessagePlace({ children, className, ...props }: ComponentProps<"div">) {
  const last = useRef<ReactNode>(null);
  if (children) last.current = children;
  return (
    <div
      role="status"
      className={cn(
        "flex justify-center transition-[opacity,visibility]",
        !children && "invisible opacity-0",
        className,
      )}
      {...props}
    >
      <div ref={covers}>
        {typeof last.current === "string" ? (
          <p className={MESSAGE}>{last.current}</p>
        ) : (
          last.current
        )}
      </div>
    </div>
  );
}
