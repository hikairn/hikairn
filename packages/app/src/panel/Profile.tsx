import { clamp, distancesOf, exposureAt, segmentAt, type Track, UNKNOWN } from "@hikairn/engine";
import { type KeyboardEvent, type PointerEvent, useMemo } from "react";
import { Elevation } from "../Elevation.tsx";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";

/** Touches of an arrow key from one end to the other. */
const STEPS = 100;

/** Elevation profile that moves a point along the route on the map. */
export function Profile({ track }: { track: Track }) {
  const { t, format } = useI18n();
  const { colour, cursor } = useParts("colour", "cursor");
  const distances = useMemo(() => distancesOf(track), [track]);
  const last = track.points.length - 1;

  const move = (event: PointerEvent) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const target = ((event.clientX - left) / width) * distances[last];
    const next = distances.findIndex((distance) => distance >= target);
    useStore.setState({ cursor: next < 0 ? last : next });
  };
  const step = (event: KeyboardEvent) => {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    const jump = Math.max(1, Math.round(last / STEPS));
    useStore.setState({ cursor: clamp((cursor ?? 0) + direction * jump, 0, last) });
  };

  const segment = segmentAt(track, cursor ?? 0);
  const reading = cursor === null ? t.profileHint : [
    format.mark(distances[cursor]),
    format.height(track.points[cursor][2]),
    `T${track.grade[segment]}`,
    `E${exposureAt(track, segment) ?? UNKNOWN}`,
  ].join(", ");

  return (
    <section className="grid gap-2">
      <div
        className="h-24 cursor-crosshair touch-pan-y"
        role="slider" tabIndex={0} aria-label={t.profile}
        aria-valuemin={0} aria-valuemax={last} aria-valuenow={cursor ?? 0} aria-valuetext={reading}
        onPointerDown={move} onPointerMove={move} onKeyDown={step}
      >
        <Elevation track={track} colour={colour} cursor={cursor} />
      </div>
      <p className="caption tabular-nums">{reading}</p>
    </section>
  );
}
