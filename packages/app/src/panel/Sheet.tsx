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
import { type Cells, OPENS, opensAt } from "../map/cells.ts";
import { useStore } from "../store.ts";

/** Where it settles: its head alone, whatever that takes, along with the map, or all. */
const STOPS = ["0px", OPENS, "100%"];
const [HEAD, USUAL] = [0, 1];
/** Pixels under which a finger only touched the handle. */
const STILL = 5;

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
  const pull = useRef({ from: 0, height: 0, moved: false });
  /** What it takes at each of its stops, in pixels. */
  const heights = () => [head, opensAt(), sheet.current!.parentElement!.clientHeight];

  // It tells where it goes once a finger leaves it, not on the way.
  const isHeld = pulled !== null;
  useEffect(() => {
    if (!isHeld) useStore.setState({ panelHeight: heights()[stop] });
  }, [isHeld, stop, head]);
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
    pull.current = { from: event.clientY, height: sheet.current!.offsetHeight, moved: false };
  };
  const move = (event: PointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { from, height } = pull.current;
    if (Math.abs(event.clientY - from) > STILL) pull.current.moved = true;
    if (pull.current.moved) setPulled(clamp(height + from - event.clientY, head, heights().at(-1)));
  };
  const end = () => {
    if (pulled !== null) {
      const away = heights().map((height) => Math.abs(height - pulled));
      setStop(away.indexOf(Math.min(...away)));
    }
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
      style={
        { "--height": `max(${head}px, ${isHeld ? `${pulled}px` : STOPS[stop]})` } as CSSProperties
      }
      className={cn(
        "z-panel floating flex max-h-full animate-in flex-col fade-in overflow-hidden max-md:max-h-(--height) max-md:rounded-b-none md:[grid-area:panel] md:self-start",
        !isHeld && "transition-[max-height]",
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
          stop !== HEAD || isHeld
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
