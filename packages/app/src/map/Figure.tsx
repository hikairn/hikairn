import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";
import { Skeleton } from "../ui/skeleton.tsx";

/** Something that is told of a point: `undefined` until it is known, `null` when nobody knows. */
export function Figure({ label, children }: { label: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <dt>{label}</dt>
      <dd>{children === undefined ? <Skeleton className="ml-auto h-5 w-14" /> : children ?? t.unknown}</dd>
    </>
  );
}
