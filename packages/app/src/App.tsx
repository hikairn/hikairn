import { cn } from "cn";
import { Disc, Footprints, List, type LucideIcon, Waypoints } from "lucide-react";
import {
  type ComponentType,
  lazy,
  Suspense,
  use,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { ErrorBoundary } from "react-error-boundary";
import { useShallow } from "zustand/react/shallow";
import { useBack } from "./back.ts";
import { Broken } from "./Broken.tsx";
import { onPhone } from "./data/phone.ts";
import { formatter, I18n, type Locale, loadStrings, type Strings, useI18n } from "./i18n.ts";
import { Busy, later, useLoading } from "./loading.ts";
import { BLOCK, type Cells } from "./map/cells.ts";
import { HikeMap } from "./map/HikeMap.tsx";
import { MapOptions } from "./map/MapOptions.tsx";
import { TiltControl } from "./map/TiltControl.tsx";
import { useZoomHint } from "./map/useZoomHint.tsx";
import { Account } from "./panel/Account.tsx";
import { AccountFailed, AccountPage } from "./panel/AccountPage.tsx";
import { useAppOffer } from "./panel/GetApp.tsx";
import { openOf, type PanelName } from "./open.ts";
import { Hikes } from "./panel/Hikes.tsx";
import { OutingSheet } from "./panel/OutingSheet.tsx";
import { ReadyPanel } from "./panel/ReadyPanel.tsx";
import { Result } from "./panel/Result.tsx";
import { RoutePanel } from "./panel/RoutePanel.tsx";
import { Search } from "./panel/Search.tsx";
import { Settings } from "./panel/Settings.tsx";
import { Sheet } from "./panel/Sheet.tsx";
import { type State, useStore } from "./store.ts";
import { Button } from "./ui/button.tsx";
import { Dot } from "./ui/dot.tsx";
import { STAGE, TOOLS, VIEW } from "./ui/popover.tsx";
import { MessagePlace } from "./ui/message.tsx";
import { useOuting, useWalk } from "./useOuting.ts";

const Saved = later(async () => (await import("./panel/Saved.tsx")).Saved);
/** Not loaded with the rest, as it asks something to the service of the accounts. */
const Session = lazy(async () => ({ default: (await import("./account/Session.tsx")).Session }));

/** What the panel can show, with the button that opens it, in the order of these buttons. */
const PANELS: Record<
  PanelName,
  {
    Shown: ComponentType;
    /** Whether it opens low, for what the map matters more. */
    low?: true;
    button?: {
      icon: LucideIcon;
      label: (t: Strings) => string;
      /** Whether a dot tells that there is something in it. */
      holds?: (state: State) => boolean;
      /** Whether only the app of the phone can do it. */
      onPhone?: true;
    };
  }
> = {
  nearby: { Shown: Hikes, button: { icon: List, label: (t) => t.hikes } },
  route: {
    Shown: RoutePanel,
    low: true,
    button: { icon: Waypoints, label: (t) => t.itinerary, holds: ({ route }) => !!route },
  },
  ready: { Shown: ReadyPanel, button: { icon: Disc, label: (t) => t.record, onPhone: true } },
  saved: { Shown: Saved, button: { icon: Footprints, label: (t) => t.saved } },
  account: { Shown: AccountPage },
  result: { Shown: Result },
};

/**
 * The buttons of the panels: over the map on wide screens, and in a bar under it on narrow ones,
 * where thumbs are.
 */
function Places({ bar }: { bar?: boolean }) {
  const { t } = useI18n();
  const shown = useStore(openOf);
  const held = useStore(
    useShallow((state) => Object.values(PANELS).map(({ button }) => button?.holds?.(state))),
  );
  const look = bar
    ? ({
        variant: "ghost",
        className:
          "min-h-14 min-w-0 flex-1 flex-col gap-1 rounded-none px-1! text-xs leading-tight aria-expanded:bg-selected [&_svg]:size-5!",
      } as const)
    : ({ variant: "floating", className: "" } as const);
  return (Object.keys(PANELS) as Exclude<PanelName, "result">[]).map((name, i) => {
    const { button } = PANELS[name];
    if (!button || (button.onPhone && !onPhone)) return null;
    const { open, close } = useStore.getState();
    return (
      <Button
        key={name}
        {...look}
        className={cn("relative", look.className)}
        aria-expanded={shown === name}
        onClick={() => (shown === name ? close() : open(name))}
      >
        <button.icon />
        {held[i] && <Dot />}
        {button.label(t)}
      </Button>
    );
  });
}

/** Tells that something is loading, whatever it is. What is quick never shows it. */
function Loading() {
  const { t } = useI18n();
  const loading = useLoading((count) => count > 0);
  if (!loading) return null;
  return (
    <div
      role="progressbar"
      aria-label={t.loading}
      className="pointer-events-none absolute inset-x-0 top-0 z-menu animate-in fade-in delay-200 fill-mode-backwards"
    >
      <div className="loading h-1 [--moving:var(--foreground)] [--still:transparent]" />
    </div>
  );
}

/** Time that a message stays, in milliseconds, then those that stay until something else is done. */
const READ = 8000;
const LASTING: State["notice"][] = ["outingWaiting", "eraseFailed"];

/** What an action of the user gave. */
function useNotice() {
  const { t } = useI18n();
  const notice = useStore((state) => state.notice);
  useEffect(() => {
    if (!notice || LASTING.includes(notice)) return;
    const timer = setTimeout(() => useStore.setState({ notice: null }), READ);
    return () => clearTimeout(timer);
  }, [notice]);
  return typeof notice === "function" ? notice(t) : notice && t[notice];
}

/** A service that does not answer. */
function useLate() {
  const { t } = useI18n();
  return useStore((state) => state.late.some((useful) => useful())) && t.failing;
}

/** All that the app has to tell, one thing at a time. */
function Status({ className }: { className?: string }) {
  // The first one that has something to tell, from what matters most.
  const message = [useNotice(), useLate(), useZoomHint(), useAppOffer()].find(Boolean);
  return <MessagePlace className={className}>{message}</MessagePlace>;
}

/** What is open beside the map. It only opens on demand. */
function Panel({ panel }: { panel: Cells["panel"] }) {
  const open = useStore(openOf);
  useBack(!!open, useStore.getState().close);
  if (!open) return null;
  const { Shown, low = false } = PANELS[open];
  return (
    <Sheet key={String(low)} panel={panel} name={open} low={low}>
      <Suspense>
        <Shown />
      </Suspense>
    </Sheet>
  );
}

/**
 * A map with everything else floating over it, in a single grid. On narrow screens, the main
 * buttons are under it. While a walk is recorded, the panels are hidden.
 */
function Everything({ locale, strings }: { locale: Locale; strings: Promise<Strings> }) {
  const t = use(strings);
  useOuting();
  const walk = useWalk();
  const units = useStore((state) => state.units);
  const hasAccount = useStore((state) => !!state.account);
  const isOpen = useStore((state) => !!openOf(state));
  /** How many maps were made. */
  const [maps, anotherMap] = useReducer((made: number) => made + 1, 0);
  const cells: Cells = {
    tools: useRef(null),
    credits: useRef(null),
    view: useRef(null),
    panel: useRef(null),
  };
  const i18n = useMemo(() => ({ locale, t, format: formatter(locale, units) }), [locale, t, units]);
  return (
    <I18n value={i18n}>
      {hasAccount && (
        // Without it, the map still works.
        <ErrorBoundary fallback={<AccountFailed />}>
          <Suspense fallback={<Busy />}>
            <Session />
          </Suspense>
        </ErrorBoundary>
      )}
      <div className="flex h-dvh flex-col overflow-hidden">
        <div className="relative isolate min-h-0 flex-1">
          <HikeMap key={maps} cells={cells} onRestored={anotherMap} />
          <div className="group pointer-events-none absolute inset-0 grid gap-apart p-side [&_.floating]:pointer-events-auto max-md:grid-cols-[minmax(0,1fr)_auto] max-md:grid-rows-[auto_auto_minmax(0,1fr)_auto] max-md:[grid-template-areas:'search_tools'_'bar_tools'_'view_tools'_'foot_foot'] md:grid-cols-[var(--panel)_minmax(0,1fr)_auto] md:grid-rows-[auto_minmax(0,1fr)_auto] md:[grid-template-areas:'search_middle_tools'_'panel_middle_tools'_'foot_foot_foot']">
            <div id={STAGE} className="col-[1/-1] row-[2/-2]" />
            {!walk && <Search />}
            {/* A walk leaves the room of the search and of the panel. */}
            <div
              className={cn(
                "max-md:contents md:flex md:min-h-0 md:flex-col md:gap-apart",
                walk ? "md:col-[1/3] md:row-[1/3]" : "md:[grid-area:middle]",
              )}
            >
              <div
                className={cn(
                  "flex flex-wrap content-start gap-apart",
                  walk ? "max-md:[grid-area:search]" : "max-md:[grid-area:bar]",
                )}
              >
                {!walk && (
                  <div className="contents max-md:hidden">
                    <Places />
                  </div>
                )}
              </div>
              {/* It takes the room of the panel while there is none. */}
              <div
                ref={cells.view}
                id={VIEW}
                className={cn(
                  "max-md:[grid-area:view] md:flex-1",
                  !walk && !isOpen && "md:-ml-[calc(var(--panel)+var(--spacing-apart))]",
                )}
              />
            </div>
            <div
              ref={cells.tools}
              id={TOOLS}
              className="flex min-h-0 flex-col gap-apart [grid-area:tools]"
            >
              <div className={BLOCK}>
                <Account />
              </div>
              <div className={BLOCK}>
                <Settings />
                <TiltControl />
              </div>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-apart [grid-area:foot]">
              {/* On phones, the options take the whole width, under the scale and the credits.
               */}
              <div className="flex gap-apart max-md:flex-col-reverse md:items-end md:justify-between">
                {!walk && (
                  <div className="min-w-0">
                    <MapOptions />
                  </div>
                )}
                <div ref={cells.credits} className="ml-auto flex shrink-0 items-center gap-apart" />
              </div>
            </div>
            {/* A message shows in the middle of the map, over the panel on narrow screens. */}
            <div
              className={cn(
                "flex min-h-0 flex-col justify-end max-md:-mx-side max-md:col-span-full md:contents",
                isOpen ? "max-md:row-[3/-1] max-md:-mb-side" : "max-md:row-3",
              )}
            >
              <Status
                className={cn(
                  "px-side before:flex-1 after:flex-1 md:col-[1/-1] md:row-2 md:self-end",
                  // In the middle of the map, unless the panel reaches there.
                  isOpen && "max-md:*:mb-2 md:before:min-w-(--panel)",
                )}
              />
              {!walk && <Panel panel={cells.panel} />}
            </div>
          </div>
          <Loading />
        </div>
        {walk ? (
          <OutingSheet outing={walk} />
        ) : (
          <nav className="flex border-t md:hidden">
            <Places bar />
          </nav>
        )}
      </div>
    </I18n>
  );
}

/** The whole app, in one language. The page around it sets the theme before it shows. */
export default function App({ locale }: { locale: Locale }) {
  const [{ strings, texts }] = useState(() => {
    const strings = loadStrings(locale);
    return { strings, texts: strings.catch(() => null) };
  });
  return (
    <Suspense>
      <ErrorBoundary fallback={<Broken strings={texts} />}>
        <Everything locale={locale} strings={strings} />
      </ErrorBoundary>
    </Suspense>
  );
}
