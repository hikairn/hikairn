import { type Bounds, boundsOf, findRoute, type Limits, type LonLat, parseGpx, type Stop, type Track, TrailIndex } from "@rando/engine";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import type { ColourMode } from "./colours.ts";
import type { Hike } from "./data/hikes.ts";
import { rating } from "./data/rating.ts";

export type Notice = "trailsFailed" | "hikesFailed" | "noTrailNear" | "unreachable" | "gpxFailed" | "analysisFailed";

/** The hike, route or file being looked at. `needs` is set when it breaks the limits. */
export interface Selection {
  /** Set for a marked hike. */
  id?: number;
  name?: string;
  track: Track;
  needs?: Limits;
}

/** Easiest and hardest levels that are wanted, on each scale. */
export type Range = Record<keyof Limits, [least: number, most: number]>;
/** Every level. */
export const EVERYTHING: Range = { grade: [1, 6], exposure: [0, 4] };
/** The hardest levels. Easier passages never close a way. */
export const limitsOf = ({ grade, exposure }: Range): Limits => ({ grade: grade[1], exposure: exposure[1] });

interface State {
  basemap: "map" | "satellite";
  /** Whether the map is only seen straight from above. */
  flat: boolean;
  /** Whether the map shows where phones find a network. */
  reception: boolean;
  colour: ColourMode;
  range: Range;
  /** Time that lights the map, or `null` for the usual shading. */
  moment: number | null;
  /** Whether the list of hikes is shown. */
  listOpen: boolean;
  /** Corners of the ground that is looked at, then the box around it. */
  area: LonLat[];
  bounds: Bounds | null;
  zoom: number;
  /** Whether the relief is fine enough to judge the drop beside any visible trail. */
  exposureKnown: boolean;
  /** Trails rated so far. */
  index: TrailIndex | null;
  stops: Stop[];
  selection: Selection | null;
  /** Marked hikes around the place that is looked at, or `null` while they are not known. */
  hikes: Hike[] | null;
  /** Those that the list shows, then those under the pointer. */
  listed: Hike[];
  pointed: Hike[];
  /** Hike pointed at in the list. */
  preview: Track | null;
  /** Point of the selected track under the pointer. */
  cursor: number | null;
  /** Area the map should move to. */
  focus: Bounds | null;
  busy: "loadingTrails" | "analysing" | null;
  notice: Notice | null;

  setRange: (range: Partial<Range>) => void;
  point: (hikes: Hike[]) => void;
  /** Opens the list, leaving the hike being looked at, or closes it. */
  toggleList: () => void;
  moveTo: (area: LonLat[], zoom: number) => void;
  /** Rates the trails of an area, in addition to those already rated. */
  rate: (area: Bounds) => Promise<void>;
  addStop: (point: LonLat) => Promise<void>;
  undoStop: () => void;
  openHike: (hike: Hike) => Promise<void>;
  openGpx: (file: File) => Promise<void>;
  close: () => void;
}

/** Zoom from which trails are drawn. */
export const TRAIL_ZOOM = 9;
/** Zoom from which every visible trail can be rated without too many downloads. The phone reception shows from there too. */
export const RATING_ZOOM = 13;
/** Zoom from which the hikes of the visible area are known. */
export const HIKE_ZOOM = 11;
/** Furthest a touch can be from a trail, in metres. */
const SNAP = 300;
/** Half the size of the area rated around a touched point, in degrees. */
const AROUND = 0.004;

export const around = ([lon, lat]: LonLat, reach = AROUND): Bounds => [lon - reach, lat - reach, lon + reach, lat + reach];

function planRoute({ index, stops, range }: Pick<State, "index" | "stops" | "range">): Partial<State> {
  if (!index || stops.length < 2) return { selection: null, cursor: null };
  const result = findRoute(index, stops, limitsOf(range));
  if (result.status === "unreachable") return { selection: null, cursor: null, notice: "unreachable" };
  const needs = result.status === "blocked" ? result.needs : undefined;
  return { selection: { track: result.track, needs }, cursor: null };
}

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const setStops = (stops: Stop[]) => set({ stops, notice: null, ...planRoute({ ...get(), stops }) });

      /** Routes need the visible trails. */
      const rateView = async () => {
        const { bounds, zoom, stops, rate } = get();
        if (bounds && zoom >= RATING_ZOOM && stops.length) await rate(bounds);
      };

      const show = async (rated: Promise<Track>, name?: string, id?: number) => {
        set({ busy: "analysing", notice: null });
        try {
          const track = await rated;
          set({ selection: { id, name, track }, preview: null, pointed: [], stops: [], cursor: null, focus: boundsOf(track.points) });
        } catch {
          set({ notice: "analysisFailed" });
        }
        set({ busy: null });
      };

      return {
        basemap: "map",
        flat: false,
        reception: false,
        colour: "grade",
        range: { grade: [1, 3], exposure: [0, 3] },
        moment: null,
        listOpen: false,
        area: [],
        bounds: null,
        zoom: 0,
        exposureKnown: true,
        index: null,
        stops: [],
        selection: null,
        hikes: null,
        listed: [],
        pointed: [],
        preview: null,
        cursor: null,
        focus: null,
        busy: null,
        notice: null,

        setRange: (change) => {
          const range = { ...get().range, ...change };
          set({ range, ...(get().stops.length > 1 && planRoute({ ...get(), range })) });
        },

        point: (pointed) => {
          // The pointer moves all the time over the same ones.
          if (pointed.map(({ id }) => id).join() !== get().pointed.map(({ id }) => id).join()) set({ pointed });
        },

        toggleList: () => {
          const { selection, listOpen, close } = get();
          if (selection) close();
          set({ listOpen: !!selection || !listOpen, preview: null });
        },

        moveTo: (area, zoom) => {
          set({ area, bounds: boundsOf(area), zoom });
          rateView();
        },

        rate: async (area) => {
          set({ busy: "loadingTrails" });
          try {
            const rated = await rating.rateArea(area);
            const known = new Map(get().index?.trails.map((trail) => [trail.id, trail]));
            const added = rated.filter(({ id }) => !known.has(id));
            if (added.length) set({ index: new TrailIndex([...known.values(), ...added]) });
            if (get().notice === "trailsFailed") set({ notice: null });
          } catch {
            set({ notice: "trailsFailed" });
          }
          set({ busy: null });
        },

        addStop: async (point) => {
          await get().rate(around(point));
          const stop = get().index?.nearest(point, SNAP);
          if (!stop) {
            set({ notice: "noTrailNear" });
            return;
          }
          const first = !get().stops.length;
          setStops([...get().stops, stop]);
          if (first) await rateView();
        },

        undoStop: () => setStops(get().stops.slice(0, -1)),

        openHike: ({ id, name }) => show(rating.rateHike(id), name, id),

        openGpx: async (file) => {
          const { name, line } = parseGpx(new DOMParser().parseFromString(await file.text(), "application/xml"));
          if (line.length > 1) await show(rating.rateLine(line), name ?? file.name.replace(/\.gpx$/i, ""));
          else set({ notice: "gpxFailed" });
        },

        close: () => set({ selection: null, preview: null, stops: [], cursor: null, notice: null }),
      };
    },
    { name: "rando", partialize: ({ basemap, flat, reception, colour, range, listOpen }) => ({ basemap, flat, reception, colour, range, listOpen }) },
  ),
);

/** Parts of the state. A component is drawn again when one of those it names changes, and not for the others. */
export const useParts = <Name extends keyof State>(...names: Name[]) =>
  useStore(useShallow((state) => Object.fromEntries(names.map((name) => [name, state[name]])) as Pick<State, Name>));
