import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";
import { Skeleton } from "../ui/skeleton.tsx";

/**
 * Something that is told of a point: `undefined` until it is known, `null` when nobody knows. Each
 * line is as high as a swatch, so nothing moves once it is there.
 */
export function Figure({ label, children }: { label: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <dt>{label}</dt>
      <dd className="flex min-h-6 items-center justify-end">
        {children === undefined ? <Skeleton className="h-5 w-14" /> : (children ?? t.unknown)}
      </dd>
    </>
  );
}
