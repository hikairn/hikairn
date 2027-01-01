import { clamp, distancesOf, exposureAt, segmentAt, type Track, UNKNOWN } from "@hikairn/engine";
import { type KeyboardEvent, type PointerEvent, useMemo } from "react";
import { Elevation } from "./Elevation.tsx";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Steady } from "../ui/steady.tsx";

/** Touches of an arrow key from one end to the other. */
const STEPS = 100;

/** Lets the card show through what is being cut, as much as on the map. */
const CUT = "absolute inset-y-0 bg-muted/60";

/** Elevation profile that moves a point along the route on the map. */
export function Profile({ track }: { track: Track }) {
  const { t, format } = useI18n();
  const { color, cursor, kept } = useParts("color", "cursor", "kept");
  const distances = useMemo(() => distancesOf(track), [track]);
  const highest = useMemo(
    () => track.points.reduce((most, [, , altitude]) => Math.max(most, altitude), 0),
    [track],
  );
  const last = track.points.length - 1;
  const share = (distance: number) => `${(distance / distances[last]) * 100}%`;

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
  const readings =
    cursor === null
      ? []
      : [
          format.mark(distances[cursor]),
          format.height(track.points[cursor][2]),
          `T${track.grade[segment]}`,
          `E${exposureAt(track, segment) ?? UNKNOWN}`,
        ];
  /** The longest that the first ones can be. */
  const longest = [format.mark(distances[last]), format.height(highest)];

  return (
    <section className="grid gap-2">
      <div
        className="relative h-24 cursor-crosshair touch-pan-y"
        role="slider"
        tabIndex={0}
        aria-label={t.profile}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={cursor ?? 0}
        aria-valuetext={readings.join(", ") || t.profileHint}
        onPointerDown={move}
        onPointerMove={move}
        onKeyDown={step}
      >
        <Elevation track={track} color={color} cursor={cursor} />
        {kept && (
          <>
            <div className={CUT} style={{ left: 0, width: share(kept[0]) }} />
            <div className={CUT} style={{ left: share(kept[1]), right: 0 }} />
          </>
        )}
      </div>
      <p className="flex gap-4 caption">
        {readings.length
          ? readings.map((text, i) => (
              <Steady key={i} widest={longest.slice(i, i + 1)}>
                {text}
              </Steady>
            ))
          : t.profileHint}
      </p>
    </section>
  );
}
