import { cn } from "cn";
import { Bookmark, ChartColumn, Disc, List, Trash2, Undo2 } from "lucide-react";
import { type ReactNode, Suspense, use, useMemo, useState } from "react";
import { onPhone } from "./data/phone.ts";
import { formatter, I18n, type Locale, loadStrings, type Strings, useI18n } from "./i18n.ts";
import { useLoading } from "./loading.ts";
import { HikeMap } from "./map/HikeMap.tsx";
import { MapOptions } from "./map/MapOptions.tsx";
import { Activities } from "./panel/Activities.tsx";
import { Hikes } from "./panel/Hikes.tsx";
import { Limits } from "./panel/Limits.tsx";
import { OutingSheet } from "./panel/OutingSheet.tsx";
import { Result } from "./panel/Result.tsx";
import { Saved } from "./panel/Saved.tsx";
import { Search } from "./panel/Search.tsx";
import { Settings } from "./panel/Settings.tsx";
import { Sheet } from "./panel/Sheet.tsx";
import { FIRST_ZOOM } from "./map/zooms.ts";
import { type State, useParts, useStore } from "./store.ts";
import { Button, IconButton } from "./ui/button.tsx";
import { useOuting, useRecord, useWalk } from "./useOuting.ts";

/** Opens the lists, and starts a walk on the phone. Over the map on wide screens, and in a bar under it on phones, where thumbs are. */
function Places({ bar }: { bar?: boolean }) {
  const { t } = useI18n();
  const { list, selection, toggleList } = useParts("list", "selection", "toggleList");
  const record = useRecord();
  const look = bar ? { variant: "ghost", className: "h-14 min-w-0 flex-1 flex-col gap-1 rounded-none px-1! text-xs leading-tight whitespace-normal aria-pressed:bg-selected [&_svg]:size-5!" } as const : { variant: "floating" } as const;
  const place = (name: NonNullable<State["list"]>, label: string, icon: ReactNode) =>
    <Button {...look} aria-pressed={list === name && !selection} onClick={() => toggleList(name)}>{icon}{label}</Button>;
  return (
    <>
      {place("nearby", t.hikes, <List />)}
      {onPhone && <Button {...look} onClick={() => record()}><Disc />{t.record}</Button>}
      {place("saved", t.saved, <Bookmark />)}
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
    <div role="progressbar" aria-label={t.loading} className="pointer-events-none absolute inset-x-0 top-0 z-2 animate-in fade-in delay-200 fill-mode-backwards">
      <div className="loading h-1 [--moving:var(--foreground)] [--still:transparent]" />
    </div>
  );
}

/** What the map is waiting for. It pushes nothing when it comes or goes. */
function Status() {
  const { t } = useI18n();
  const { notice, reception, zoom, stops, legs, past, undo, close } = useParts(
    "notice", "reception", "zoom", "stops", "legs", "past", "undo", "close",
  );
  const tooFar = reception && zoom < FIRST_ZOOM;
  const message = notice ? t[notice] : stops.length || past.length ? (legs.length ? t.moveStop : t.nextStop) : tooFar ? t.zoomForReception : null;
  return (
    <div role="status" className="min-w-0">
      {message && (
        <div className="floating flex min-h-10 w-fit items-center gap-2 py-1 pr-2 pl-4 leading-snug">
          <span className="py-1 pr-2">{message}</span>
          {(stops.length > 0 || past.length > 0) && (
            <div className="flex shrink-0">
              <IconButton label={t.undo} disabled={!past.length} onClick={undo}><Undo2 /></IconButton>
              <IconButton label={t.clear} onClick={close}><Trash2 /></IconButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** What is open beside the map. It only opens on demand. */
function Panel() {
  const { selection, list, stops } = useParts("selection", "list", "stops");
  if (!selection && !list) return null;
  // The route goes on being drawn under it.
  return <Sheet name={selection ? "result" : list!} low={stops.length > 0}>{selection ? <Result {...selection} /> : list === "saved" ? <Saved /> : <Hikes />}</Sheet>;
}

/** A map with everything else floating over it. On phones, what one does most is under it. A walk being recorded leaves nothing else. */
function Everything({ locale, strings }: { locale: Locale; strings: Promise<Strings> }) {
  const t = use(strings);
  useOuting();
  const walk = useWalk();
  const units = useStore((state) => state.units);
  const open = useStore(({ list, selection }) => !!list || !!selection);
  const paged = useStore(({ list, selection }) => list === "walked" && !selection) && !walk;
  const i18n = useMemo(() => ({ locale, t, format: formatter(locale, units) }), [locale, t, units]);
  return (
    <I18n value={i18n}>
      <div className="flex h-dvh flex-col overflow-hidden">
        <div className="relative min-h-0 flex-1">
          <div className="contents" inert={paged}><HikeMap /></div>
          <Loading />
          {paged ? <Activities /> : (
            <div className="pointer-events-none absolute inset-3 z-1 flex flex-col gap-2 [&_.floating]:pointer-events-auto">
              <div className="absolute top-0 right-0 [&>button]:pointer-events-auto"><Settings /></div>
              {walk ? <Status /> : (
                <>
                  <div className="grid min-h-0 flex-1 gap-2 max-md:grid-cols-[minmax(0,1fr)] max-md:grid-rows-[auto_auto_minmax(0,1fr)] md:grid-cols-[var(--panel)_1fr] md:grid-rows-[auto_minmax(0,1fr)]">
                    <Search />
                    <div className="mr-12 flex flex-wrap content-start gap-2 md:row-span-2"><div className="contents max-md:hidden"><Places /></div><Limits /><Status /></div>
                    <div className="flex min-h-0 flex-col max-md:-mx-3 max-md:-mb-3 max-md:justify-end"><Panel /></div>
                  </div>
                  <div className={cn("contents", open && "max-md:hidden")}><MapOptions /></div>
                </>
              )}
            </div>
          )}
        </div>
        {walk ? <OutingSheet outing={walk} /> : <nav className="flex border-t md:hidden"><Places bar /></nav>}
      </div>
    </I18n>
  );
}

/** The whole app, in one language. The page around it sets the theme before it shows. */
export default function App({ locale }: { locale: Locale }) {
  const [strings] = useState(() => loadStrings(locale));
  return <Suspense><Everything locale={locale} strings={strings} /></Suspense>;
}
