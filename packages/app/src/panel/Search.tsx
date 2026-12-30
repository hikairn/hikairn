import { type Bounds, centerOf } from "@hikairn/engine";
import { MapPin, Search as SearchIcon } from "lucide-react";
import { useState } from "react";
import { findPlaces, type Place } from "../data/places.ts";
import { useI18n } from "../i18n.ts";
import { Logo } from "../Logo.tsx";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { useAnswer } from "../useAnswer.ts";

/** Half the width of the area shown around a place, in degrees. */
const VIEW = 0.025;
/** Where to look from until the map is there. */
const NOWHERE: Bounds = [0, 0, 0, 0];

export function Search() {
  const { locale, t } = useI18n();
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const wanted = query.trim();
  const places = useAnswer(!!asked && (() => findPlaces(asked, centerOf(useStore.getState().bounds ?? NOWHERE), locale)), [asked, locale]);

  const type = (text: string) => {
    setQuery(text);
    setAsked("");
  };
  const open = ({ position: [lon, lat] }: Place) => {
    useStore.setState({ focus: { bounds: [lon - VIEW, lat - VIEW, lon + VIEW, lat + VIEW] } });
    type("");
  };
  const message = places === null ? t.searchFailed : places?.length === 0 ? t.noPlace : null;

  return (
    <form
      className="floating relative [grid-area:search]" role="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (places?.length) open(places[0]);
        else setAsked(wanted);
      }}
      onKeyDown={(event) => { if (event.key === "Escape") type(""); }}
    >
      <Logo className="pointer-events-none absolute top-2 left-2.5 size-6" />
      <Input type="search" className="border-0 pl-11 text-ellipsis" value={query} placeholder={t.search} aria-label={t.search} onChange={(event) => type(event.target.value)} />
      {(message || !!places?.length || (wanted && !asked)) && (
        <div className="floating absolute inset-x-0 top-11 z-2 border p-1">
          {wanted && !asked && <Button variant="ghost" size="row"><SearchIcon className="text-muted-foreground" />{wanted}</Button>}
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
