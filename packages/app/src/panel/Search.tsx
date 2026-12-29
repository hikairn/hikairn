import { MapPin, Search as SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { findPlaces, type Place } from "../data/places.ts";
import { useI18n } from "../i18n.ts";
import { during } from "../loading.ts";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";

/** Half the width of the area shown around a place, in degrees. */
const VIEW = 0.025;
const TYPING_PAUSE = 150;

export function Search() {
  const { locale, t } = useI18n();
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setPlaces(null);
    setFailed(false);
    if (query.trim().length < 3) return;
    let current = true;
    const timer = setTimeout(() => {
      const [west, south, east, north] = useStore.getState().bounds ?? [0, 0, 0, 0];
      during(findPlaces(query.trim(), [(west + east) / 2, (south + north) / 2], locale))
        .then((found) => { if (current) setPlaces(found); }, () => { if (current) setFailed(true); });
    }, TYPING_PAUSE);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, locale]);

  const open = ({ position: [lon, lat] }: Place) => {
    useStore.setState({ focus: { bounds: [lon - VIEW, lat - VIEW, lon + VIEW, lat + VIEW] } });
    setQuery("");
  };
  const message = failed ? t.searchFailed : places?.length === 0 ? t.noPlace : null;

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
            <Button key={place.id} type="button" variant="ghost" className="h-auto w-full justify-start px-2 text-left whitespace-normal" onClick={() => open(place)}>
              <MapPin className="text-muted-foreground" />
              <span>{place.name}<span className="block text-xs font-normal text-muted-foreground">{place.detail}</span></span>
            </Button>
          ))}
        </div>
      )}
    </form>
  );
}
