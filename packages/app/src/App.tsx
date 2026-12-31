import { cn } from "cn";
import { ChartColumn, Disc, Heart, List, Waypoints } from "lucide-react";
import { lazy, type ReactNode, Suspense, use, useMemo, useReducer, useRef, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { ACCOUNTS } from "./account/key.ts";
import { useBack } from "./back.ts";
import { Broken } from "./Broken.tsx";
import { onPhone } from "./data/phone.ts";
import { formatter, I18n, type Locale, loadStrings, type Strings, useI18n } from "./i18n.ts";
import { later, useLoading } from "./loading.ts";
import { BLOCK, type Cells } from "./map/cells.ts";
import { HikeMap } from "./map/HikeMap.tsx";
import { MapOptions } from "./map/MapOptions.tsx";
import { TiltControl } from "./map/TiltControl.tsx";
import { ZoomHint } from "./map/ZoomHint.tsx";
import { Account } from "./panel/Account.tsx";
import { AccountPage } from "./panel/AccountPage.tsx";
import { AppOffer } from "./panel/GetApp.tsx";
import { Hikes } from "./panel/Hikes.tsx";
import { Limits } from "./panel/Limits.tsx";
import { OutingSheet } from "./panel/OutingSheet.tsx";
import { Result } from "./panel/Result.tsx";
import { RoutePanel } from "./panel/RoutePanel.tsx";
import { Search } from "./panel/Search.tsx";
import { Settings } from "./panel/Settings.tsx";
import { Sheet } from "./panel/Sheet.tsx";
import { type State, useParts, useStore } from "./store.ts";
import { Button } from "./ui/button.tsx";
import { Dot } from "./ui/dot.tsx";
import { STAGE } from "./ui/popover.tsx";
import { useOuting, useRecord, useWalk } from "./useOuting.ts";

const Activities = later(async () => (await import("./panel/Activities.tsx")).Activities);
const Friends = later(async () => (await import("./panel/Friends.tsx")).Friends);
const Saved = later(async () => (await import("./panel/Saved.tsx")).Saved);
/** Not loaded with the rest, as it asks something to the service of the accounts. */
const Session = lazy(async () => ({ default: (await import("./account/Session.tsx")).Session }));

/**
 * Opens the lists and the route, and starts a walk on the phone. Over the map on wide screens, and
 * in a bar under it on phones, where thumbs are.
 */
function Places({ bar }: { bar?: boolean }) {
  const { t } = useI18n();
  const { list, selection, route, toggleList } = useParts(
    "list",
    "selection",
    "route",
    "toggleList",
  );
  const record = useRecord();
  const look = bar
    ? ({
        variant: "ghost",
        className:
          "h-14 min-w-0 flex-1 flex-col gap-1 rounded-none px-1! text-xs leading-tight aria-pressed:bg-selected [&_svg]:size-5!",
      } as const)
    : ({ variant: "floating", className: "" } as const);
  const place = (name: NonNullable<State["list"]>, label: string, icon: ReactNode) => (
    <Button
      {...look}
      className={cn("relative", look.className)}
      aria-pressed={list === name && !selection}
      onClick={() => toggleList(name)}
    >
      {icon}
      {label}
    </Button>
  );
  return (
    <>
      {place("nearby", t.hikes, <List />)}
      {place(
        "route",
        t.itinerary,
        <>
          <Waypoints />
          {route && <Dot />}
        </>,
      )}
      {onPhone && (
        <Button {...look} onClick={() => record()}>
          <Disc />
          {t.record}
        </Button>
      )}
      {place("saved", t.saved, <Heart />)}
      {place("walked", t.activities, <ChartColumn />)}
    </>
  );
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
      className="pointer-events-none absolute inset-x-0 top-0 z-2 animate-in fade-in delay-200 fill-mode-backwards"
    >
      <div className="loading h-1 [--moving:var(--foreground)] [--still:transparent]" />
    </div>
  );
}

/** A message for the user. Nothing else moves when it comes or goes. */
function Status() {
  const { t } = useI18n();
  const notice = useStore(
    (state) => state.notice ?? (state.late.some((useful) => useful()) ? "failing" : null),
  );
  return (
    <div role="status" className="min-w-0">
      {notice && (
        <p className="floating flex min-h-10 w-fit items-center px-4 py-2 leading-snug">
          {t[notice]}
        </p>
      )}
    </div>
  );
}

const LISTS = {
  nearby: Hikes,
  route: RoutePanel,
  saved: Saved,
  friends: Friends,
  account: AccountPage,
};

/** What is open beside the map. It only opens on demand. */
function Panel() {
  const { selection, list } = useParts("selection", "list");
  const { toggleList, close } = useStore.getState();
  useBack(!!list, () => toggleList(list!));
  useBack(!!selection, close);
  // What was walked has a page of its own.
  if (!selection && (!list || list === "walked")) return null;
  const List = LISTS[list as keyof typeof LISTS];
  // The map matters more while a route is made on it.
  const low = !selection && list === "route";
  return (
    <Sheet key={String(low)} name={selection ? "result" : list!} low={low}>
      {selection ? (
        <Result {...selection} />
      ) : (
        <Suspense>
          <List />
        </Suspense>
      )}
    </Sheet>
  );
}

/**
 * A map with everything else floating over it, in a single grid. On phones, the main buttons are
 * under it. While a walk is recorded, the panels are hidden.
 */
function Everything({ locale, strings }: { locale: Locale; strings: Promise<Strings> }) {
  const t = use(strings);
  useOuting();
  const walk = useWalk();
  const units = useStore((state) => state.units);
  const hasAccount = useStore((state) => !!state.account) && !!ACCOUNTS;
  const open = useStore(({ list, selection }) => !!list || !!selection);
  const paged = useStore(({ list, selection }) => list === "walked" && !selection) && !walk;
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
        <Suspense>
          <Session />
        </Suspense>
      )}
      <div className="flex h-dvh flex-col overflow-hidden">
        <div className="relative min-h-0 flex-1">
          <div className="contents" inert={paged}>
            <HikeMap key={maps} cells={cells} onRestored={anotherMap} />
            <div className="pointer-events-none absolute inset-0 z-1 grid gap-apart p-side [&_.floating]:pointer-events-auto max-md:grid-cols-[minmax(0,1fr)_auto] max-md:grid-rows-[auto_auto_minmax(0,1fr)_auto] max-md:[grid-template-areas:'search_tools'_'bar_tools'_'view_tools'_'foot_foot'] md:grid-cols-[var(--panel)_minmax(0,1fr)_auto] md:grid-rows-[auto_minmax(0,1fr)_auto] md:[grid-template-areas:'search_middle_tools'_'panel_middle_tools'_'foot_foot_foot']">
              <div id={STAGE} className="col-[1/-1] row-[1/-2]" />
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
                    <>
                      <div className="contents max-md:hidden">
                        <Places />
                      </div>
                      <Limits />
                    </>
                  )}
                  <Status />
                </div>
                <div ref={cells.view} className="max-md:[grid-area:view] md:flex-1" />
              </div>
              <div ref={cells.tools} className="flex min-h-0 flex-col gap-apart [grid-area:tools]">
                {ACCOUNTS && (
                  <div className={BLOCK}>
                    <Account />
                  </div>
                )}
                <div className={BLOCK}>
                  <Settings />
                  <TiltControl />
                </div>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-apart [grid-area:foot]">
                {!walk && <ZoomHint />}
                {!walk && !open && <AppOffer />}
                {/* On phones, the options take the whole width, under the scale and the credits.
                 */}
                <div className="flex gap-apart max-md:flex-col-reverse md:items-end md:justify-between">
                  {!walk && (
                    <div className={cn("contents", open && "max-md:hidden")}>
                      <MapOptions />
                    </div>
                  )}
                  <div
                    ref={cells.credits}
                    className="ml-auto flex shrink-0 items-center gap-apart"
                  />
                </div>
              </div>
              {/* On phones, it goes over all that is under the search. */}
              <div
                ref={cells.panel}
                className="z-1 flex min-h-0 flex-col max-md:col-span-full max-md:row-[3/-1] max-md:-mx-side max-md:-mb-side max-md:justify-end md:[grid-area:panel]"
              >
                {!walk && <Panel />}
              </div>
            </div>
          </div>
          <Loading />
          {paged && (
            <Suspense>
              <Activities />
            </Suspense>
          )}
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
