import { type Bounds, centreOf } from "@hikairn/engine";
import { MapPin, Search as SearchIcon } from "lucide-react";
import { useState } from "react";
import { findPlaces, type Place } from "../data/places.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { useAnswer } from "../useAnswer.ts";

/** Half the width of the area shown around a place, in degrees. */
const VIEW = 0.025;
/** Letters from which places are searched, once nothing was typed for some milliseconds. */
const [LEAST, PAUSE] = [3, 150];
/** Where to look from until the map is there. */
const NOWHERE: Bounds = [0, 0, 0, 0];

export function Search() {
  const { locale, t } = useI18n();
  const [query, setQuery] = useState("");
  const wanted = query.trim();
  const places = useAnswer(wanted.length >= LEAST && (() => findPlaces(wanted, centreOf(useStore.getState().bounds ?? NOWHERE), locale)), [wanted, locale], PAUSE);

  const open = ({ position: [lon, lat] }: Place) => {
    useStore.setState({ focus: { bounds: [lon - VIEW, lat - VIEW, lon + VIEW, lat + VIEW] } });
    setQuery("");
  };
  const message = places === null ? t.searchFailed : places?.length === 0 ? t.noPlace : null;

  return (
    <form
      className="floating relative max-md:mr-12" role="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (places?.length) open(places[0]);
      }}
      onKeyDown={(event) => { if (event.key === "Escape") setQuery(""); }}
    >
      <SearchIcon className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
      <Input type="search" className="border-0 pl-9 text-ellipsis" value={query} placeholder={t.search} aria-label={t.search} onChange={(event) => setQuery(event.target.value)} />
      {(message || !!places?.length) && (
        <div className="floating absolute inset-x-0 top-11 z-2 border p-1">
          {message && <p className="p-2 text-muted-foreground">{message}</p>}
          {places?.map((place) => (
            <Button key={place.id} type="button" variant="ghost" size="row" onClick={() => open(place)}>
              <MapPin className="text-muted-foreground" />
              <span>{place.name}<span className="caption block font-normal">{place.detail}</span></span>
            </Button>
          ))}
        </div>
      )}
    </form>
  );
}
