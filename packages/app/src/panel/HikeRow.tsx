import type { ComponentProps, ReactNode } from "react";
import { Level } from "../Level.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { Figures, type Walk } from "./Figures.tsx";

interface Props extends ComponentProps<"button"> {
  heading: ReactNode;
  /** Its figures and its grade, once they are known. */
  walk?: Walk & { level: number; estimated: boolean };
}

/** A hike in a list, with what the list adds between its name and its figures. */
export function HikeRow({ heading, walk, children, ...props }: Props) {
  return (
    <button className="grid w-full gap-3 border-b px-edge py-4 text-left outline-none hover:bg-accent focus-visible:bg-accent data-pointed:bg-accent" {...props}>
      <span className="flex items-start justify-between gap-3">
        <span className="font-semibold wrap-anywhere">{heading}</span>
        {walk ? <Level scale="T" level={walk.level} atLeast={walk.estimated} /> : <Skeleton className="h-6 w-8" />}
      </span>
      {children}
      {walk ? <Figures summary={walk} /> : <Skeleton className="h-4 w-1/2" />}
    </button>
  );
}
