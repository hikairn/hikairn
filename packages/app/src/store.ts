import { AWAY, type Bounds, boundsOf, insist, type Limits, type LonLat, type Outing, parseGpx, type Track, USUAL_PACE } from "@hikairn/engine";
import type { LayerName } from "@hikairn/forecast";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import type { ColorMode } from "./colors.ts";
import type { Sent } from "./data/link.ts";
import type { Hike } from "./data/hikes.ts";
import { rating } from "./data/rating.ts";
import type { Measure, Span } from "./data/activities.ts";
import { openSaved, type Saved, toggleSaved, unpackLine } from "./data/saved.ts";
import { type Range, USUAL } from "./limits.ts";
import { during } from "./loading.ts";
import { type Networks, USUAL_NETWORKS } from "./networks.ts";
import { createPlanning } from "./planning.ts";
import { type Units, usualUnits } from "./units.ts";

type Notice = "failing" | "noTrailNear" | "unreachable" | "gpxFailed" | "locationRefused" | "outingWaiting";

/** The hike, route or file being looked at. `needs` is set when it breaks the limits. */
export interface Selection {
  /** Set for a marked hike. */
  id?: number;
  /** Set for one that is saved here. */
  saved?: string;
  name?: string;
  /** Where it goes, when that is known before it is rated. */
  lines?: LonLat[][];
  /** Its ratings. They are `rough` until the fine relief is read. */
  track?: Track;
  rough?: boolean;
  needs?: Limits;
}

export interface State {
  basemap: "map" | "satellite";
  /** Whether the map is only seen straight from above. */
  flat: boolean;
  /** What is painted on the ground: the forecast, or where phones find a network. One at a time, as colors laid on others say nothing. */
  painted: "forecast" | "reception" | null;
  networks: Networks;
  /** Whether the map shows where there is a webcam. */
  webcams: boolean;
  /** Which part of the forecast is painted. */
  layer: LayerName;
  /** Whether the snow comes with the slopes where avalanches can start. */
  steep: boolean;
  color: ColorMode;
  range: Range;
  /** Time whose sun lights the map, or `null` for the usual shading. */
  moment: number | null;
  /** Time of the forecast that shows, in the same way. It changes nothing to the light. */
  forecastTime: number | null;
  /** The list that is open: marked hikes around, those of the user, or what was walked, which takes the whole page. */
  list: "nearby" | "saved" | "walked" | null;
  /** Which statistics of the walks show. Without a moment, they are those of now. */
  log: { span: Span; at: number | null; measure: Measure };
  units: Units;
  /** Weight of the user in kilograms, to estimate the energy that a walk takes. */
  weight: number;
  /** How fast the user walks on the flat, in km/h, which tells how long hikes last. */
  pace: number;
  /** How far from a route the phone lets one go before it warns, in meters, or `null` for never. */
  away: number | null;
  /** Whether the site still offers the phone app over the map. */
  offersApp: boolean;
  /** Whether the user was told that a recording goes on with the screen off. */
  knowsRecording: boolean;
  /** Corners of the ground that is looked at, then the box around it. */
  area: LonLat[];
  bounds: Bounds | null;
  zoom: number;
  /** Points of the route being made. A loop holds its start twice. */
  stops: LonLat[];
  /** The way from each stop to the next one. */
  legs: Track[];
  /** The stops before each change. */
  past: LonLat[][];
  selection: Selection | null;
  /** Where the user is, once the map was asked to find them. */
  position: Sent | null;
  /** Walk that the phone records. */
  outing: Outing | null;
  /** Marked hikes around the place that is looked at, or `null` while they are not known. */
  hikes: Hike[] | null;
  /** The same, as they came for each tile. */
  hikeTiles: Hike[][];
  /** Those under the pointer. */
  pointed: Hike[];
  /** Hike pointed at in the list. */
  preview: Track | null;
  /** Point of the selected track under the pointer. */
  cursor: number | null;
  /** Area the map should move to, seen from `above` to show a whole hike. */
  focus: { bounds: Bounds; above?: boolean } | null;
  notice: Notice | null;

  setRange: (range: Partial<Range>) => void;
  point: (hikes: Hike[]) => void;
  setLog: (log: Partial<State["log"]>) => void;
  /** Opens a list, leaving the hike being looked at, or closes it. */
  toggleList: (list: NonNullable<State["list"]>) => void;
  moveTo: (area: LonLat[], zoom: number) => void;
  /** Adds a stop at the end of the route, or in one of its legs. */
  addStop: (point: LonLat, leg?: number) => Promise<void>;
  /** Moves a stop to the closest trail. */
  moveStop: (stop: LonLat, point: LonLat) => Promise<void>;
  removeStop: (stop: LonLat) => void;
  /** Ends the route where it starts, by the shortest way or by the same one. */
  goBack: (sameWay: boolean) => void;
  undo: () => void;
  /** Asks for something until it comes, as long as it is of use, by the same rule as all that the app loads. A notice says meanwhile that it is late. */
  ask: <T>(work: () => Promise<T>, useful: () => boolean) => Promise<T | undefined>;
  /** Opens a hike as soon as its lines are known. Its ratings come as they are ready, from the `sketch` if it has one, then in full. */
  show: (about: Pick<Selection, "name" | "id" | "saved">, lines: LonLat[][], full: () => Promise<Track>, sketch?: Promise<{ track: Track }>) => Promise<void>;
  /** Opens a marked hike, with its sketch if the list has it. */
  openHike: (hike: Hike, sketch?: Track) => Promise<void>;
  openGpx: (file: File) => Promise<void>;
  openSaved: (hike: Saved) => Promise<void>;
  /** Keeps what is being looked at on this device, or removes it. */
  toggleSaved: (name: string) => Promise<void>;
  rename: (name: string) => Promise<void>;
  close: () => void;
}

/** What is left when nothing is looked at. */
const CLOSED = { selection: null, preview: null, pointed: [], stops: [], legs: [], past: [], cursor: null, notice: null } satisfies Partial<State>;

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const ask: State["ask"] = async (work, useful) => {
        const found = await insist(() => during(work()), useful, () => { if (useful()) set({ notice: "failing" }); });
        if (useful() && get().notice === "failing") set({ notice: null });
        return found;
      };
      const { plan, actions } = createPlanning(set, get);

      const show: State["show"] = async (about, lines, full, sketch) => {
        const shown = boundsOf(lines.flat());
        set({ ...CLOSED, selection: { ...about, lines }, focus: { bounds: shown, above: true } });
        // Something else may have been opened since.
        const current = () => get().selection?.lines === lines;
        const rate = (track: Track, rough: boolean) => {
          const { selection } = get();
          if (!selection || !current() || (rough && selection.track)) return;
          const bounds = boundsOf(track.points);
          // The tiles around only hold a part of a long hike.
          const wider = !selection.track && (bounds[0] < shown[0] || bounds[1] < shown[1] || bounds[2] > shown[2] || bounds[3] > shown[3]);
          set({ selection: { ...selection, track, rough }, cursor: null, ...(wider && { focus: { bounds, above: true } }) });
        };
        // When only the sketch fails, the rest still comes.
        sketch?.then(({ track }) => rate(track, true), () => {});
        const track = await ask(full, current);
        if (track) rate(track, false);
      };

      return {
        basemap: "map",
        flat: false,
        painted: null,
        networks: USUAL_NETWORKS,
        webcams: false,
        layer: "rain",
        steep: false,
        color: "grade",
        range: USUAL,
        moment: null,
        forecastTime: null,
        list: null,
        log: { span: "year", at: null, measure: "distance" },
        units: usualUnits(),
        weight: 70,
        pace: USUAL_PACE,
        away: AWAY,
        offersApp: true,
        knowsRecording: false,
        area: [],
        bounds: null,
        zoom: 0,
        position: null,
        outing: null,
        hikes: null,
        hikeTiles: [],
        focus: null,
        ...CLOSED,
        ...actions,

        setRange: (change) => {
          set({ range: { ...get().range, ...change } });
          // Only the levels close a way.
          if (get().stops.length > 1 && (change.grade || change.exposure)) plan(get().stops);
        },

        point: (pointed) => {
          // The pointer moves all the time over the same ones.
          if (pointed.map(({ id }) => id).join() !== get().pointed.map(({ id }) => id).join()) set({ pointed });
        },

        toggleList: (wanted) => {
          const { selection, list, close } = get();
          if (selection) close();
          set({ list: selection || list !== wanted ? wanted : null, preview: null });
        },

        moveTo: (area, zoom) => {
          set({ area, bounds: boundsOf(area), zoom });
        },

        ask,
        show,

        openHike: async ({ id, name, lines }, sketch) => {
          const opened = show({ id, name }, lines.map(({ points }) => points), () => rating.rateHike(id), sketch ? Promise.resolve({ track: sketch }) : rating.sketchHike(id));
          const known = await (await openSaved()).get(String(id));
          const { selection } = get();
          if (known && selection?.id === id) set({ selection: { ...selection, name: known.name, saved: known.id } });
          await opened;
        },

        openGpx: async (file) => {
          const { name, line } = parseGpx(new DOMParser().parseFromString(await file.text(), "application/xml"));
          if (line.length > 1) await show({ name: name ?? file.name.replace(/\.gpx$/i, "") }, [line], () => rating.rateLine(line));
          else set({ notice: "gpxFailed" });
        },

        openSaved: async ({ id, name, line, stops }) => {
          const points = unpackLine(line);
          await show({ name, saved: id }, [points], () => rating.rateLine(points));
          if (get().selection?.saved === id && stops.length) await plan(stops);
        },

        toggleSaved: async (name) => {
          const { selection, stops } = get();
          if (!selection?.track || selection.rough) return;
          const { id: number, saved, track } = selection;
          const id = saved ?? String(number ?? crypto.randomUUID());
          set({ selection: { ...selection, name, saved: saved ? undefined : id } });
          await toggleSaved(id, name, track, stops);
        },

        rename: async (name) => {
          const { selection } = get();
          if (!selection?.saved || !name) return;
          set({ selection: { ...selection, name } });
          await (await openSaved()).update(selection.saved, { name });
        },

        setLog: (change) => set({ log: { ...get().log, ...change } }),

        close: () => set(CLOSED),
      };
    },
    {
      name: "hikairn",
      partialize: ({ basemap, flat, painted, networks, webcams, layer, steep, color, range, list, units, weight, pace, away, offersApp, knowsRecording }) => ({
        basemap, flat, painted, networks, webcams, layer, steep, color, range, units, weight, pace, away, offersApp, knowsRecording,
        // The app always opens on the map.
        list: list === "walked" ? null : list,
      }),
      version: 3,
      migrate: (kept) => {
        const { snow, reception, ...others } = kept as { snow?: boolean; reception?: boolean };
        return { ...others, ...(snow && { layer: "snow" }), painted: snow ? "forecast" : reception ? "reception" : null };
      },
      // What was kept before a scale existed says nothing of it.
      merge: (kept, now) => ({ ...now, ...(kept as Partial<State>), range: { ...now.range, ...(kept as Partial<State> | undefined)?.range } }),
    },
  ),
);

/** Parts of the state. A component is drawn again when one of those it names changes, and not for the others. */
export const useParts = <Name extends keyof State>(...names: Name[]) =>
  useStore(useShallow((state) => Object.fromEntries(names.map((name) => [name, state[name]])) as Pick<State, Name>));
