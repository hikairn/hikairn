import type { ReactNode } from "react";

/** A block of its own in a panel, for one kind of information. All of them look the same. */
export function Card({
  title,
  aside,
  children,
}: {
  title?: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="grid gap-3 rounded-md bg-muted p-4">
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h3 className="text-base font-semibold">{title}</h3>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}
