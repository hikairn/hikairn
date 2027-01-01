import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * Buttons that follow each other. They share a row, and go under each other where it is narrow,
 * unless they are laid out in another way.
 */
export const Buttons = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cn("flex flex-wrap gap-2 *:min-w-fit *:flex-1", className)}>{children}</div>
);
