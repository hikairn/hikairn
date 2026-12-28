import { type Bounds, boundsOf, findRoute, type Limits, type LonLat, parseGpx, type Stop, type Track, TrailIndex } from "@rando/engine";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import type { ColourMode } from "./colours.ts";
import type { HikeName } from "./data/hikes.ts";
import { rating } from "./data/rating.ts";

export type Notice = "trailsFailed" | "hikesFailed" | "noTrailNear" | "unreachable" | "gpxFailed" | "analysisFailed";

/** The hike, route or file being looked at. `needs` is set when it breaks the limits. */
export interface Selection {
  name?: string;
  track: Track;
  needs?: Limits;
}

interface State {
  basemap: "map" | "satellite";
  /** Whether the map is only seen straight from above. */
  flat: boolean;
  /** Whether the map shows where phones find a network. */
  reception: boolean;
  colour: ColourMode;
  limits: Limits;
  /** Time that lights the map, or `null` for the usual shading. */
  moment: number | null;
  /** Whether the list of hikes is shown. */
  listOpen: boolean;
  bounds: Bounds | null;
  zoom: number;
  /** Whether the relief is fine enough to judge the drop beside any visible trail. */
  exposureKnown: boolean;
  /** Trails rated so far. */
  index: TrailIndex | null;
  stops: Stop[];
  selection: Selection | null;
  /** Hike pointed at in the list. */
  preview: Track | null;
  /** Point of the selected track under the pointer. */
  cursor: number | null;
  /** Area the map should move to. */
  focus: Bounds | null;
  busy: "loadingTrails" | "analysing" | null;
  notice: Notice | null;

  setLimits: (limits: Partial<Limits>) => void;
  /** Opens the list, leaving the hike being looked at, or closes it. */
  toggleList: () => void;
  moveTo: (bounds: Bounds, zoom: number) => void;
  /** Rates the trails of an area, in addition to those already rated. */
  rate: (area: Bounds) => Promise<void>;
  addStop: (point: LonLat) => Promise<void>;
  undoStop: () => void;
  openHike: (hike: HikeName) => Promise<void>;
  openGpx: (file: File) => Promise<void>;
  close: () => void;
}

/** Zoom from which trails are drawn. */
export const TRAIL_ZOOM = 9;
/** Zoom from which every visible trail can be rated without too many downloads. */
export const RATING_ZOOM = 13;
/** Furthest a touch can be from a trail, in metres. */
const SNAP = 300;
/** Half the size of the area rated around a touched point, in degrees. */
const AROUND = 0.004;

export const around = ([lon, lat]: LonLat, reach = AROUND): Bounds => [lon - reach, lat - reach, lon + reach, lat + reach];

function planRoute({ index, stops, limits }: Pick<State, "index" | "stops" | "limits">): Partial<State> {
  if (!index || stops.length < 2) return { selection: null, cursor: null };
  const result = findRoute(index, stops, limits);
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

      const show = async (rated: Promise<Track>, name?: string) => {
        set({ busy: "analysing", notice: null });
        try {
          const track = await rated;
          set({ selection: { name, track }, preview: null, stops: [], cursor: null, focus: boundsOf(track.points) });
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
        limits: { grade: 3, exposure: 3 },
        moment: null,
        listOpen: false,
        bounds: null,
        zoom: 0,
        exposureKnown: true,
        index: null,
        stops: [],
        selection: null,
        preview: null,
        cursor: null,
        focus: null,
        busy: null,
        notice: null,

        setLimits: (change) => {
          const limits = { ...get().limits, ...change };
          set({ limits, ...(get().stops.length > 1 && planRoute({ ...get(), limits })) });
        },

        toggleList: () => {
          const { selection, listOpen, close } = get();
          if (selection) close();
          set({ listOpen: !!selection || !listOpen, preview: null });
        },

        moveTo: (bounds, zoom) => {
          set({ bounds, zoom });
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

        openHike: ({ id, name }) => show(rating.rateHike(id), name),

        openGpx: async (file) => {
          const { name, line } = parseGpx(new DOMParser().parseFromString(await file.text(), "application/xml"));
          if (line.length > 1) await show(rating.rateLine(line), name ?? file.name.replace(/\.gpx$/i, ""));
          else set({ notice: "gpxFailed" });
        },

        close: () => set({ selection: null, preview: null, stops: [], cursor: null, notice: null }),
      };
    },
    { name: "rando", partialize: ({ basemap, flat, reception, colour, limits, listOpen }) => ({ basemap, flat, reception, colour, limits, listOpen }) },
  ),
);

/** Parts of the state. A component is drawn again when one of those it names changes, and not for the others. */
export const useParts = <Name extends keyof State>(...names: Name[]) =>
  useStore(useShallow((state) => Object.fromEntries(names.map((name) => [name, state[name]])) as Pick<State, Name>));
