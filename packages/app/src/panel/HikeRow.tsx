import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";
import { Level } from "../Level.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { Figures, type Walk } from "./Figures.tsx";

interface Props extends ComponentProps<"button"> {
  heading: ReactNode;
  /** Its figures and its grade, once they are known. */
  walk?: Walk & { level: number | null; estimated: boolean };
  /** A button of its own, beside its name. */
  action?: ReactNode;
  /** What else can be done with it, under its figures. */
  below?: ReactNode;
}

/** A hike in a list, with what the list adds between its name and its figures. */
export function HikeRow({ heading, walk, action, below, children, ...props }: Props) {
  return (
    <div className="relative border-b">
      <button
        className="grid w-full gap-3 px-edge py-4 text-left outline-none hover:bg-muted focus-visible:bg-muted data-pointed:bg-muted"
        {...props}
      >
        <span className={cn("flex items-start justify-between gap-3", action && "pr-9")}>
          <span className="font-semibold wrap-anywhere">{heading}</span>
          {walk ? (
            <Level scale="T" level={walk.level} atLeast={walk.estimated} />
          ) : (
            <Skeleton className="h-6 w-12" />
          )}
        </span>
        {children}
        {walk ? <Figures summary={walk} /> : <Skeleton className="caption h-lh w-1/2" />}
      </button>
      {below && <div className="px-edge pb-4">{below}</div>}
      {action && <div className="absolute top-2 right-2">{action}</div>}
    </div>
  );
}
