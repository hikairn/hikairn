import { clamp } from "@hikairn/engine";
import { cn } from "cn";
import {
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useI18n } from "../i18n.ts";
import { BESIDE_MAP, type Cells } from "../map/cells.ts";
import { useStore } from "../store.ts";

/** Shares that it settles at: its head alone, whatever that takes, along with the map, or all. */
const STOPS = [0, BESIDE_MAP, 1];
const [HEAD, USUAL] = [0, 1];
/** Pixels under which a finger only touched the handle. */
const STILL = 5;

const closestTo = (share: number) =>
  STOPS.reduce(
    (best, stop, i) => (Math.abs(stop - share) < Math.abs(STOPS[best] - share) ? i : best),
    0,
  );

/**
 * What is open over the map: a column on wide screens, and at the bottom of phones a sheet that a
 * handle makes higher or lower. It opens `low` when the map matters more.
 */
export function Sheet({
  panel: sheet,
  name,
  low,
  children,
}: {
  panel: Cells["panel"];
  name: string;
  low: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const content = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState(low ? HEAD : USUAL);
  const [pulled, setPulled] = useState<number | null>(null);
  const [head, setHead] = useState(0);
  const pull = useRef({ from: 0, share: 0, moved: false });

  // As the map does, it tells where it is once it has moved, not on the way.
  const isHeld = pulled !== null;
  useEffect(() => {
    if (isHeld) return;
    const panel = sheet.current!;
    const settle = () => {
      const isMoving = panel
        .getAnimations()
        .some((one) => one instanceof CSSTransition && one.transitionProperty === "max-height");
      if (!isMoving) useStore.setState({ panelHeight: panel.offsetHeight });
    };
    const watch = new ResizeObserver(settle);
    watch.observe(panel);
    panel.addEventListener("transitionend", settle);
    return () => {
      watch.disconnect();
      panel.removeEventListener("transitionend", settle);
    };
  }, [isHeld]);
  useEffect(() => () => void useStore.setState({ panelHeight: 0 }), []);

  // The head changes with what is open, which can come later, and with what it tells.
  useLayoutEffect(() => {
    const watch = new ResizeObserver(() => {
      const title = sheet.current!.querySelector("[data-head]");
      if (title)
        setHead(title.getBoundingClientRect().bottom - sheet.current!.getBoundingClientRect().top);
    });
    watch.observe(content.current!);
    return () => watch.disconnect();
  }, []);

  const start = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    // What is shorter than its stop starts from where it is.
    pull.current = {
      from: event.clientY,
      share: sheet.current!.offsetHeight / sheet.current!.parentElement!.clientHeight,
      moved: false,
    };
  };
  const move = (event: PointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { from, share } = pull.current;
    if (Math.abs(event.clientY - from) > STILL) pull.current.moved = true;
    if (pull.current.moved)
      setPulled(clamp(share + (from - event.clientY) / sheet.current!.parentElement!.clientHeight));
  };
  const end = () => {
    if (pulled !== null) setStop(closestTo(pulled));
    setPulled(null);
  };
  // A pull ends with a click too.
  const next = () => {
    if (!pull.current.moved) setStop((stop + 1) % STOPS.length);
    pull.current.moved = false;
  };
  return (
    <aside
      ref={sheet}
      style={{ "--height": `max(${head}px, ${(pulled ?? STOPS[stop]) * 100}%)` } as CSSProperties}
      className={cn(
        "z-panel floating flex max-h-full animate-in flex-col fade-in overflow-hidden max-md:max-h-(--height) max-md:rounded-b-none md:[grid-area:panel] md:self-start md:phone:row-end-[-1]",
        !isHeld && "transition-[max-height]!",
      )}
    >
      {/* The head goes up under it: its buttons are taller than what shows of them. */}
      <button
        type="button"
        aria-label={t.panelHeight}
        className="relative z-1 -mb-2 grid h-6 w-full shrink-0 touch-none place-items-center focus-ring md:hidden"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onClick={next}
      >
        <span className="h-1 w-10 rounded-full bg-muted-foreground/50" />
      </button>
      <div
        key={name}
        className={cn(
          "overscroll-contain",
          STOPS[stop] || isHeld
            ? "overflow-y-auto"
            : "overflow-hidden max-md:touch-none md:overflow-y-auto",
        )}
      >
        <div ref={content} className="gives-way">
          {children}
        </div>
      </div>
    </aside>
  );
}
