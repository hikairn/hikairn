import type { ComponentProps } from "react";
import type { Saved } from "../data/saved.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { HikeRow } from "./HikeRow.tsx";

/** A hike kept on this device, with its day when it was walked. */
export function SavedRow({
  hike,
  ...props
}: { hike: Saved } & Omit<ComponentProps<typeof HikeRow>, "heading">) {
  const { format } = useI18n();
  return (
    <HikeRow
      heading={hike.name}
      walk={{
        ...hike.summary,
        hours: hike.outing ? hike.summary.hours : undefined,
        level: hike.summary.grade,
      }}
      onClick={() => useStore.getState().openSaved(hike)}
      {...props}
    >
      {hike.outing && <span className="caption">{format.moment(hike.made, "day")}</span>}
    </HikeRow>
  );
}
