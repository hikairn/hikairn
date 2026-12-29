import { type Bounds, boundsOf, join, type Limits, type LonLat, type Outing, parseGpx, type Track } from "@hikairn/engine";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import type { ColourMode } from "./colours.ts";
import type { Hike } from "./data/hikes.ts";
import { rating } from "./data/rating.ts";
import { describe, type Saved, saved, unpackLine } from "./data/saved.ts";
import { during } from "./loading.ts";

type Notice = "trailsFailed" | "hikesFailed" | "noTrailNear" | "unreachable" | "gpxFailed" | "analysisFailed" | "locationRefused" | "outingWaiting";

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
  /** The list that is open: marked hikes around, or those of the user. */
  list: "nearby" | "saved" | null;
  /** Weight of the user in kilograms, to estimate the energy that a walk takes. */
  weight: number;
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
  /** Opens a hike as soon as its lines are known. Its ratings come as they are ready, from the `sketch` if it has one, then in full. */
  show: (about: Pick<Selection, "name" | "id" | "saved">, lines: LonLat[][], full: Promise<Track>, sketch?: Promise<{ track: Track }>) => Promise<void>;
  /** Opens a marked hike, with its sketch if the list has it. */
  openHike: (hike: Hike, sketch?: Track) => Promise<void>;
  openGpx: (file: File) => Promise<void>;
  openSaved: (hike: Saved) => Promise<void>;
  /** Keeps what is being looked at on this device, or removes it. */
  toggleSaved: (name: string) => Promise<void>;
  rename: (name: string) => void;
  close: () => void;
}

/** Zoom from which trails are drawn. */
export const TRAIL_ZOOM = 9;
/** Zoom from which the phone reception shows. */
export const RECEPTION_ZOOM = 12;
/** Zoom from which the hikes of the visible area are known. */
export const HIKE_ZOOM = 11;
/** The same place always has the same numbers, as stops come from the points of trails. */
const isSame = (a: LonLat, b: LonLat) => a[0] === b[0] && a[1] === b[1];

export const useStore = create<State>()(
  persist(
    (set, get) => {
      /** Works out the route through some stops, from what is known of its other legs. */
      const plan = async (stops: LonLat[]) => {
        // A stop on top of the next one leads nowhere.
        stops = stops.filter((stop, i) => !i || !isSame(stop, stops[i - 1]));
        const { selection, range } = get();
        const route = selection?.id === undefined ? selection : null;
        set({ stops, notice: null, cursor: null, selection: stops.length > 1 ? route ?? {} : null, legs: [] });
        if (stops.length < 2) return;
        const { grade, exposure } = limitsOf(range);
        const change: Partial<State> = {};
        try {
          const results = await during(Promise.all(stops.slice(1).map((to, i) => rating.findLeg(...stops[i], ...to, grade, exposure))));
          const found = results.filter((result) => result.status !== "unreachable");
          if (found.length < results.length) Object.assign(change, { notice: "unreachable", selection: null });
          else {
            const blocked = found.filter((result) => result.status === "blocked").map(({ needs }) => needs);
            const needs = blocked.length ? { grade: Math.max(...blocked.map((needs) => needs.grade)), exposure: Math.max(...blocked.map((needs) => needs.exposure)) } : undefined;
            const legs = found.map(({ track }) => track);
            change.legs = legs;
            const track = join(legs);
            change.selection = { name: route?.name, saved: route?.saved, track, needs };
          }
        } catch {
          Object.assign(change, { notice: "trailsFailed", selection: null });
        }
        // The stops may have changed again since.
        if (get().stops !== stops) return;
        set(change);
        const { saved: id, track } = change.selection ?? {};
        if (id && track) await saved.update(id, describe(track, stops));
      };
      const change = (stops: LonLat[]) => {
        set({ past: [...get().past, get().stops] });
        return plan(stops);
      };

      /** The point of a trail for a touched place. */
      const snap = async (point: LonLat) => {
        if (get().stops.some((stop) => isSame(stop, point))) return point;
        set({ notice: null });
        try {
          const found = await during(rating.snap(point));
          set({ notice: found ? null : "noTrailNear" });
          return found?.at;
        } catch {
          set({ notice: "trailsFailed" });
        }
      };

      const show: State["show"] = async (about, lines, full, sketch) => {
        const shown = boundsOf(lines.flat());
        set({ selection: { ...about, lines }, notice: null, preview: null, pointed: [], stops: [], legs: [], past: [], cursor: null, focus: { bounds: shown, above: true } });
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
        try {
          rate(await during(full), false);
        } catch {
          if (current()) set({ selection: null, notice: "analysisFailed" });
        }
      };

      return {
        basemap: "map",
        flat: false,
        reception: false,
        colour: "grade",
        range: { grade: [1, 3], exposure: [0, 3] },
        moment: null,
        list: null,
        weight: 70,
        area: [],
        bounds: null,
        zoom: 0,
        stops: [],
        legs: [],
        past: [],
        selection: null,
        outing: null,
        hikes: null,
        hikeTiles: [],
        pointed: [],
        preview: null,
        cursor: null,
        focus: null,
        notice: null,

        setRange: (change) => {
          const range = { ...get().range, ...change };
          set({ range });
          if (get().stops.length > 1) plan(get().stops);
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

        addStop: async (point, leg) => {
          const stop = await snap(point);
          const { stops } = get();
          if (stop) await change(stops.toSpliced(leg === undefined ? stops.length : leg + 1, 0, stop));
        },

        moveStop: async (stop, point) => {
          const moved = await snap(point);
          if (moved) await change(get().stops.map((other) => (isSame(other, stop) ? moved : other)));
        },

        removeStop: (stop) => void change(get().stops.filter((other) => !isSame(other, stop))),

        goBack: (sameWay) => {
          const { stops } = get();
          change([...stops, ...(sameWay ? stops.slice(0, -1).reverse() : [stops[0]])]);
        },

        undo: () => {
          const { past } = get();
          set({ past: past.slice(0, -1) });
          plan(past.at(-1) ?? []);
        },

        show,

        openHike: ({ id, name, lines }, sketch) =>
          show({ id, name }, lines.map(({ points }) => points), rating.rateHike(id), sketch ? Promise.resolve({ track: sketch }) : rating.sketchHike(id)),

        openGpx: async (file) => {
          const { name, line } = parseGpx(new DOMParser().parseFromString(await file.text(), "application/xml"));
          if (line.length > 1) await show({ name: name ?? file.name.replace(/\.gpx$/i, "") }, [line], rating.rateLine(line));
          else set({ notice: "gpxFailed" });
        },

        openSaved: async ({ id, name, line, stops }) => {
          const points = unpackLine(line);
          await show({ name, saved: id }, [points], rating.rateLine(points));
          if (get().selection?.saved === id && stops.length) await plan(stops);
        },

        toggleSaved: async (name) => {
          const { selection, stops } = get();
          if (!selection?.track || selection.rough) return;
          const { saved: known, track } = selection;
          const id = known ? undefined : crypto.randomUUID();
          set({ selection: { ...selection, name, saved: id } });
          if (known) await saved.delete(known);
          else await saved.add({ id: id!, name, made: Date.now(), ...describe(track, stops) });
        },

        rename: (name) => {
          const { selection } = get();
          if (!selection?.saved || !name) return;
          set({ selection: { ...selection, name } });
          saved.update(selection.saved, { name });
        },

        close: () => set({ selection: null, preview: null, stops: [], legs: [], past: [], cursor: null, notice: null }),
      };
    },
    { name: "hikairn", partialize: ({ basemap, flat, reception, colour, range, list, weight }) => ({ basemap, flat, reception, colour, range, list, weight }) },
  ),
);

/** Parts of the state. A component is drawn again when one of those it names changes, and not for the others. */
export const useParts = <Name extends keyof State>(...names: Name[]) =>
  useStore(useShallow((state) => Object.fromEntries(names.map((name) => [name, state[name]])) as Pick<State, Name>));
