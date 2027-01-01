import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMenu } from "../back.ts";
import { findPlaces, type Town } from "../data/places.ts";
import { useI18n } from "../i18n.ts";
import { Logo } from "../Logo.tsx";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { useAnswer } from "../useAnswer.ts";

/** Half the width of the area shown around a place, in degrees. */
const VIEW = 0.025;
/** Letters from which places are searched, once nothing was typed for some milliseconds. */
const [LEAST, PAUSE] = [3, 400];

export function Search() {
  const { locale, t } = useI18n();
  const [query, setQuery] = useState("");
  const wanted = query.trim();
  const places = useAnswer(
    wanted.length >= LEAST &&
      (() => findPlaces(wanted, useStore.getState().center ?? [0, 0], locale)),
    [wanted, locale],
    { pause: PAUSE, once: true },
  );

  const open = ({ position: [lon, lat] }: Town) => {
    useStore.setState({ focus: { bounds: [lon - VIEW, lat - VIEW, lon + VIEW, lat + VIEW] } });
    setQuery("");
  };
  const message = places === null ? t.searchFailed : places?.length === 0 ? t.noPlace : null;
  const isOpen = !!message || !!places?.length;
  useMenu(isOpen, () => setQuery(""));
  const form = useRef<HTMLFormElement>(null);
  // As the other menus, the answers go when something else is touched.
  useEffect(() => {
    if (!isOpen) return;
    const leave = ({ target }: MouseEvent) => {
      if (!form.current?.contains(target as Node)) setQuery("");
    };
    document.addEventListener("click", leave);
    return () => document.removeEventListener("click", leave);
  }, [isOpen]);

  return (
    <form
      ref={form}
      className="floating relative [grid-area:search]"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (places?.length) open(places[0]);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setQuery("");
      }}
    >
      <Logo className="pointer-events-none absolute top-2 left-2.5 size-6" />
      <Input
        type="search"
        className="border-0 pl-11 text-ellipsis"
        value={query}
        placeholder={t.search}
        aria-label={t.search}
        onChange={(event) => setQuery(event.target.value)}
      />
      {isOpen && (
        <div className="floating absolute inset-x-0 top-12 z-menu animate-in fade-in max-h-[calc(100dvh-3rem-2*var(--spacing-side))] overflow-y-auto border p-1">
          {message && <p className="p-2 text-muted-foreground">{message}</p>}
          {places?.map((place) => (
            <Button
              key={place.id}
              type="button"
              variant="ghost"
              size="row"
              onClick={() => open(place)}
            >
              <MapPin className="text-muted-foreground" />
              <span>
                {place.name}
                <span className="caption block font-normal">{place.detail}</span>
              </span>
            </Button>
          ))}
        </div>
      )}
    </form>
  );
}
