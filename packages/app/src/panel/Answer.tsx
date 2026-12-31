import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** One line of an answer, told apart from the others by its icon. */
export function Answer({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p>{children}</p>
    </li>
  );
}
