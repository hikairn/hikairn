import { Bookmark, Disc, List, Trash2, Undo2 } from "lucide-react";
import { Suspense, use, useMemo, useState } from "react";
import { onPhone } from "./data/phone.ts";
import { formatter, I18n, type Locale, loadStrings, type Strings, useI18n } from "./i18n.ts";
import { HikeMap } from "./map/HikeMap.tsx";
import { MapOptions } from "./map/MapOptions.tsx";
import { GpxImport } from "./panel/GpxImport.tsx";
import { Hikes } from "./panel/Hikes.tsx";
import { Limits } from "./panel/Limits.tsx";
import { OutingBar } from "./panel/OutingBar.tsx";
import { Result } from "./panel/Result.tsx";
import { Saved } from "./panel/Saved.tsx";
import { Search } from "./panel/Search.tsx";
import { RECEPTION_ZOOM, useParts } from "./store.ts";
import { Button } from "./ui/button.tsx";
import { useOuting, useRecord } from "./useOuting.ts";

function Toolbar() {
  const { t } = useI18n();
  const { list, selection, outing, toggleList } = useParts("list", "selection", "outing", "toggleList");
  const record = useRecord();
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="floating" aria-pressed={list === "nearby" && !selection} onClick={() => toggleList("nearby")}><List className="max-md:hidden" />{t.hikes}</Button>
      <Button variant="floating" aria-pressed={list === "saved" && !selection} onClick={() => toggleList("saved")}><Bookmark className="max-md:hidden" />{t.saved}</Button>
      <Limits />
      <GpxImport />
      {onPhone && !outing && <Button variant="floating" onClick={() => record()}><Disc />{t.record}</Button>}
    </div>
  );
}

/** What the map is doing or waiting for. It pushes nothing when it comes or goes. */
function Status() {
  const { t } = useI18n();
  const { busy, notice, reception, zoom, stops, past, undo, close } = useParts(
    "busy", "notice", "reception", "zoom", "stops", "past", "undo", "close",
  );
  const tooFar = reception && zoom < RECEPTION_ZOOM;
  const message = notice ? t[notice] : busy ? t[busy] : stops.length || past.length ? t.nextStop : tooFar ? t.zoomForReception : null;
  return (
    <div role="status" className="min-w-0">
      {message && (
        <div className="floating flex min-h-10 w-fit flex-wrap items-center gap-2 px-4 py-1">
          {message}
          {(stops.length > 0 || past.length > 0) && (
            <div className="flex">
              <Button variant="ghost" size="icon" title={t.undo} aria-label={t.undo} disabled={!past.length} onClick={undo}><Undo2 /></Button>
              <Button variant="ghost" size="icon" title={t.clear} aria-label={t.clear} onClick={close}><Trash2 /></Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The panel is a column on wide screens and a sheet at the bottom of phones. It only opens on demand. */
function Panel() {
  const { selection, list } = useParts("selection", "list");
  if (!selection && !list) return null;
  return (
    <aside
      key={selection ? "result" : list}
      className="floating max-h-full overflow-y-auto overscroll-contain [scrollbar-width:thin] max-md:max-h-[50dvh]"
    >
      {selection ? <Result {...selection} /> : list === "saved" ? <Saved /> : <Hikes />}
    </aside>
  );
}

/** A map that fills the window, with everything else floating over it. */
function Everything({ locale, strings }: { locale: Locale; strings: Promise<Strings> }) {
  const t = use(strings);
  useOuting();
  const i18n = useMemo(() => ({ locale, t, format: formatter(locale) }), [locale, t]);
  return (
    <I18n value={i18n}>
      <div className="relative h-dvh overflow-hidden">
        <HikeMap />
        <div className="pointer-events-none absolute inset-3 z-1 flex flex-col gap-2 [&_.floating]:pointer-events-auto">
          <div className="grid min-h-0 flex-1 gap-2 max-md:grid-cols-[minmax(0,1fr)] max-md:grid-rows-[auto_auto_minmax(0,1fr)] md:grid-cols-[var(--panel)_1fr] md:grid-rows-[auto_minmax(0,1fr)]">
            <Search />
            <div className="mr-12 flex flex-wrap content-start gap-2 md:row-span-2"><Toolbar /><OutingBar /><Status /></div>
            <div className="flex min-h-0 flex-col max-md:justify-end"><Panel /></div>
          </div>
          <MapOptions />
        </div>
      </div>
    </I18n>
  );
}

/** The whole app, in one language. The page around it provides the theme. */
export default function App({ locale }: { locale: Locale }) {
  const [strings] = useState(() => loadStrings(locale));
  return <Suspense><Everything locale={locale} strings={strings} /></Suspense>;
}
