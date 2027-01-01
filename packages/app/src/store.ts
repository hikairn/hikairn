import {
  AWAY,
  type Bounds,
  boundsOf,
  centerOf,
  distancesOf,
  insist,
  type Limits,
  type LonLat,
  type Outing,
  parseGpx,
  slice,
  type Track,
  USUAL_PACE,
} from "@hikairn/engine";
import type { LayerName } from "@hikairn/forecast";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";
import type { ColorMode } from "./colors.ts";
import type { Kept } from "./data/lines.ts";
import type { Sent } from "./data/link.ts";
import type { Hike } from "./data/hikes.ts";
import { askFirst, rating } from "./data/rating.ts";
import type { Measure, Span } from "./data/activities.ts";
import {
  againIdOf,
  describe,
  openSaved,
  type Saved,
  summaryOf,
  toggleSaved,
} from "./data/saved.ts";
import { cut, hoursOf, linesOf, pack, type Trace, unpack } from "./data/trace.ts";
import { type Range, USUAL } from "./limits.ts";
import { openOf, type PanelName } from "./open.ts";
import { during } from "./loading.ts";
import { type Networks, USUAL_NETWORKS } from "./networks.ts";
import type { Strings } from "./i18n.ts";
import { createPlanning } from "./planning.ts";
import { type Units, usualUnits } from "./units.ts";

type Notice =
  | "noTrailNear"
  | "noLine"
  | "unreachable"
  | "gpxFailed"
  | "linkFailed"
  | "eraseFailed"
  | "accountFailed"
  | "locationRefused"
  | "outingWaiting"
  | ((t: Strings) => string);

/** The hike, route or file being looked at. `needs` is set when it breaks the limits. */
export interface Selection {
  /** Set for a marked hike. */
  id?: number;
  /** Set for one that is saved here. */
  saved?: string;
  /** Set for a walk that was recorded: whether it is also among the hikes to do. */
  again?: boolean;
  name?: string;
  /** Where it goes, when that is known before it is rated. */
  lines?: LonLat[][];
  /** Its ratings. They are `rough` until the fine relief is read. */
  track?: Track;
  rough?: boolean;
  needs?: Limits;
  /** The stops that it was made from, for a route that is saved, which can then be changed again. */
  stops?: LonLat[];
  /** All that a file told of it, to keep it as it was. */
  trace?: Trace;
}

/** Who is signed in, and what this device knows of their hikes. */
export interface Account {
  id: string;
  /** First and last name. */
  name: string;
  /** Address of their picture, which Clerk keeps. */
  picture: string;
  /** Version of the hikes of the account that is here already. */
  version: number;
}

/** The route being made. A loop holds its start twice. */
export interface Route extends Pick<Selection, "saved" | "name" | "track" | "needs"> {
  stops: LonLat[];
  /** The way from each stop to the next one, once it is known, or `null` where no trail links them. */
  legs: (Track | null)[];
}

export interface State {
  basemap: "map" | "satellite";
  /** Whether the map is only seen straight from above. */
  flat: boolean;
  /**
   * What is painted on the ground: the forecast, or where phones find a network. Only one shows at
   * a time.
   */
  painted: "forecast" | "reception" | null;
  networks: Networks;
  /** What the map leaves out, of all that its legend explains. */
  hidden: string[];
  /** Which part of the forecast is painted. */
  layer: LayerName;
  /** Whether the snow comes with the slopes where avalanches can start. */
  steep: boolean;
  color: ColorMode;
  range: Range;
  /** Time whose sun lights the map, or `null` for the usual shading. */
  moment: number | null;
  /** Time of the forecast that shows, or `null` for now. It does not change the light. */
  forecastTime: number | null;
  /**
   * What is open beside the map: marked hikes around, the route being made, the hikes of the user,
   * or the account.
   */
  list: "nearby" | "route" | "saved" | "account" | null;
  /** Which hikes of the user show: those to walk, or those that they walked. */
  mine: "toDo" | "done";
  /** Where the page of the account goes, as it is drawn from inside what Clerk gives. */
  accountRoom: HTMLElement | null;
  /** Which statistics of the walks show. Without a moment, they are those of now. */
  log: {
    span: Span;
    at: number | null;
    measure: Measure;
  };
  /** These walks as the map shows them, with their lines between pauses. */
  walks: { hike: Saved; parts: LonLat[][] }[];
  /** The one that is pointed at, in the list or on the map. */
  walk: string | null;
  units: Units;
  /** Weight of the user in kilograms, to estimate the energy that a walk takes. */
  weight: number;
  /** How fast the user walks on the flat, in km/h, which tells how long hikes last. */
  pace: number;
  /** When the user last changed one of their preferences, in milliseconds, or 0 for never. */
  tuned: number;
  /** How far from a route the phone lets one go before it warns, in meters, or `null` for never. */
  away: number | null;
  /** Whether the site still offers the phone app over the map. */
  offersApp: boolean;
  /**
   * The account that this device follows, or `asked` while the user signs in. Nothing is asked to
   * the service of the accounts without one.
   */
  account: "asked" | Account | null;
  /** Corners of the ground that is looked at. */
  area: LonLat[];
  /** Center of the view, once the map is there. */
  center: LonLat | null;
  zoom: number;
  /** What the panel takes once it is at rest, in pixels. What the map shows is told again then. */
  panelHeight: number;
  /** It stays, with its line on the map, while something else is looked at. */
  route: Route | null;
  /** The route before each change. */
  past: (Route | null)[];
  selection: Selection | null;
  /** Where the user is, once the map was asked to find them. */
  position: Sent | null;
  /** Walk that the phone records. */
  outing: Outing | null;
  /** A walk about to be recorded, along a route if there is one. It starts when the user says so. */
  ready: { route?: { name: string; track: Track } } | null;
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
  /** Of the selected track. */
  kept: Kept | null;
  /** Area the map should move to, seen from `above` to show a whole hike, or a zoom where it is. */
  focus: { bounds: Bounds; above?: boolean } | { zoom: number } | null;
  notice: Notice | null;
  /** What was asked for and does not come. Each one tells whether it is still of use. */
  late: (() => boolean)[];

  setRange: (range: Partial<Range>) => void;
  point: (hikes: Hike[]) => void;
  /** Changes what follows the user on all their devices. */
  tune: (change: Partial<Pick<State, "units" | "weight" | "pace" | "away">>) => void;
  setLog: (log: Partial<State["log"]>) => void;
  /** Hides some things of the legend, or shows them again. */
  toggleShown: (names: string[]) => void;
  /** Opens something in the panel. A list closes all that was over it. */
  open: (name: Exclude<PanelName, "result">) => void;
  /** Closes what the panel shows, for what is under it to show again. */
  close: () => void;
  moveTo: (area: LonLat[], zoom: number) => void;
  /** Opens the route and adds a stop at its end, or in one of its legs. */
  addStop: (point: LonLat, leg?: number) => Promise<void>;
  /** Moves a stop to the closest trail. */
  moveStop: (stop: LonLat, point: LonLat) => Promise<void>;
  /** Gives the route other stops, or another order. */
  setStops: (stops: LonLat[]) => void;
  /** Goes on with the saved route that is looked at. */
  editRoute: () => void;
  clearRoute: () => void;
  undo: () => void;
  /**
   * Asks for something until it comes, as long as it is of use, by the same rule as all that the
   * app loads. A message says meanwhile that it is late.
   */
  ask: <T>(work: () => Promise<T>, useful: () => boolean) => Promise<T | undefined>;
  /**
   * Opens a hike as soon as its lines are known. Its ratings come as they are ready, from the
   * `sketch` if it has one, then in full.
   */
  show: (
    about: Pick<Selection, "name" | "id" | "saved" | "again" | "stops" | "trace">,
    lines: LonLat[][],
    full: () => Promise<Track | null>,
    sketch?: Promise<{ track: Track } | null>,
  ) => Promise<void>;
  /** Opens a marked hike, with its sketch if the list has it. */
  openHike: (hike: Hike, sketch?: Track) => Promise<void>;
  openGpx: (file: File) => Promise<void>;
  /** Opens what a file or a link tells of a hike. */
  openTrace: (name: string, trace: Trace) => Promise<void>;
  openSaved: (hike: Saved) => Promise<void>;
  /** Keeps what is being looked at on this device, or removes it. */
  toggleSaved: (name: string) => Promise<void>;
  /** Removes the walk that is looked at. */
  eraseWalk: () => Promise<void>;
  rename: (name: string) => Promise<void>;
  /** Only keeps what is between two distances of the hike that is looked at, for good. */
  shorten: () => Promise<void>;
}

/** Who is signed in, or `null`. */
export const accountOf = ({ account }: State) => (account === "asked" ? null : account);

/** Changes what is known of the one who is signed in. */
export const changeAccount = (about: Partial<Account>) => {
  const account = accountOf(useStore.getState());
  if (account) useStore.setState({ account: { ...account, ...about } });
};

/** Forgets the one who was signed in, and closes what was theirs. */
export const forgetAccount = () =>
  void useStore.setState(({ list }) => ({
    account: null,
    list: list === "account" ? null : list,
  }));

/** What the panel tells about: what was opened, or else the route being made. */
export const shownOf = ({ selection, route }: State): Selection | null => selection ?? route;

/** What is left when nothing is looked at. */
const CLOSED = {
  ready: null,
  selection: null,
  preview: null,
  pointed: [],
  cursor: null,
  kept: null,
  notice: null,
} satisfies Partial<State>;

/** Tells whether something that was asked for does not come. */
export function tellLate(useful: () => boolean, is: boolean) {
  const { late } = useStore.getState();
  if (late.includes(useful) !== is)
    useStore.setState({ late: is ? [...late, useful] : late.filter((other) => other !== useful) });
}

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const ask: State["ask"] = async (work, useful) => {
        const found = await insist(work, useful, () => tellLate(useful, true));
        tellLate(useful, false);
        return useful() ? found : undefined;
      };
      const { plan, actions } = createPlanning(set, get);
      const changeShown = (change: Pick<Selection, "name" | "saved" | "again">) => {
        const { selection, route } = get();
        if (selection) set({ selection: { ...selection, ...change } });
        else if (route) set({ route: { ...route, ...change } });
      };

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
          const wider =
            !selection.track &&
            (bounds[0] < shown[0] ||
              bounds[1] < shown[1] ||
              bounds[2] > shown[2] ||
              bounds[3] > shown[3]);
          set({
            selection: { ...selection, track, rough },
            cursor: null,
            ...(wider && { focus: { bounds, above: true } }),
          });
        };
        // When only the sketch fails, the rest still comes.
        sketch?.then(
          (found) => {
            if (found) rate(found.track, true);
          },
          () => {},
        );
        const track = await ask(() => during(full()), current);
        if (track) rate(track, false);
        else if (track === null) set({ selection: null, notice: "noLine" });
      };

      return {
        basemap: "map",
        flat: true,
        painted: null,
        networks: USUAL_NETWORKS,
        // There are thousands of them.
        hidden: ["webcam"],
        layer: "rain",
        steep: false,
        color: "grade",
        range: USUAL,
        moment: null,
        forecastTime: null,
        list: null,
        log: { span: "all", at: null, measure: "distance" },
        mine: "toDo",
        walks: [],
        walk: null,
        units: usualUnits(),
        weight: 70,
        pace: USUAL_PACE,
        tuned: 0,
        away: AWAY,
        offersApp: true,
        account: null,
        accountRoom: null,
        area: [],
        center: null,
        zoom: 0,
        panelHeight: 0,
        position: null,
        outing: null,
        hikes: null,
        hikeTiles: [],
        focus: null,
        route: null,
        past: [],
        late: [],
        ...CLOSED,
        ...actions,

        setRange: (change) => {
          set({ range: { ...get().range, ...change } });
          // Only the levels close a way.
          if (change.grade || change.exposure) plan(get().route);
        },

        point: (pointed) => {
          // The pointer moves all the time over the same ones.
          if (
            pointed.map(({ id }) => id).join() !==
            get()
              .pointed.map(({ id }) => id)
              .join()
          )
            set({ pointed });
        },

        toggleShown: (names) => {
          const { hidden } = get();
          const others = hidden.filter((name) => !names.includes(name));
          set({ hidden: others.length < hidden.length ? others : [...hidden, ...names] });
        },

        open: (name) => set(name === "ready" ? { ready: {} } : { ...CLOSED, list: name }),
        close: () => {
          const open = openOf(get());
          if (open === "ready") set({ ready: null });
          else set(open === "result" ? CLOSED : { list: null, preview: null });
        },

        moveTo: (area, zoom) => {
          set({ area, center: centerOf(boundsOf(area)), zoom });
        },

        ask,
        show,

        openHike: async ({ id, name, lines }, sketch) => {
          const opened = show(
            { id, name },
            lines.map(({ points }) => points),
            () => askFirst(() => rating.rateHike(id)),
            sketch ? Promise.resolve({ track: sketch }) : askFirst(() => rating.sketchHike(id)),
          );
          const known = await (await openSaved()).get(String(id));
          const { selection } = get();
          if (known && selection?.id === id)
            set({ selection: { ...selection, name: known.name, saved: known.id } });
          await opened;
        },

        openGpx: async (file) => {
          const { name = file.name.replace(/\.gpx$/i, ""), parts } = parseGpx(
            new DOMParser().parseFromString(await file.text(), "application/xml"),
          );
          let trace: Trace;
          try {
            trace = pack(parts);
          } catch {
            return void set({ notice: "gpxFailed" });
          }
          await get().openTrace(name, trace);
        },

        openTrace: async (name, trace) => {
          const lines = linesOf(unpack(trace));
          await show({ name, trace }, lines, () => rating.rateLine(lines.flat()));
        },

        openSaved: async ({ id, name, trace, stops, outing }) => {
          const lines = linesOf(unpack(trace));
          const marked = Number(id);
          const about = {
            ...(marked && { id: marked }),
            ...(stops.length && { stops }),
            ...(outing && { again: !!(await (await openSaved()).get(againIdOf(id))) }),
          };
          await show({ name, saved: id, trace, ...about }, lines, () =>
            rating.rateLine(lines.flat()),
          );
          const { selection } = get();
          if (selection?.saved !== id || !selection.track || selection.rough) return;
          // The trails may have been graded since.
          const { grade, estimated } = summaryOf(selection.track);
          await (
            await openSaved()
          ).update(id, { "summary.grade": grade, "summary.estimated": estimated });
        },

        toggleSaved: async (name) => {
          const shown = shownOf(get());
          if (!shown?.track || shown.rough) return;
          const { id: number, saved, again, track, stops, trace } = shown;
          if (saved && again !== undefined) {
            await toggleSaved(againIdOf(saved), name, describe(track));
            if (get().selection?.saved === saved) changeShown({ again: !again });
            return;
          }
          const id = saved ?? String(number ?? crypto.randomUUID());
          await toggleSaved(id, name, describe(track, stops, trace));
          if (shownOf(get())?.track === track) changeShown({ name, saved: saved ? undefined : id });
        },

        eraseWalk: async () => {
          const { saved, again } = get().selection ?? {};
          if (!saved || again === undefined) return;
          set(CLOSED);
          await (await import("./data/database.ts")).remove(saved);
        },

        rename: async (name) => {
          const saved = shownOf(get())?.saved;
          if (!saved || !name) return;
          changeShown({ name });
          await (await openSaved()).update(saved, { name });
        },

        shorten: async () => {
          const { selection, kept: ends } = get();
          const { saved, again, track, trace: whole } = selection ?? {};
          if (!track || !whole || !ends) return;
          const [from, to] = ends;
          const distances = distancesOf(track);
          const total = distances.at(-1)!;
          const parts = cut(unpack(whole), from / total, to / total);
          const kept = slice(
            track,
            distances.findIndex((distance) => distance >= from),
            distances.findLastIndex((distance) => distance <= to),
          );
          const trace = pack(parts);
          if (saved) {
            const isWalk = again !== undefined;
            const made = parts[0][0].time;
            await (
              await openSaved()
            ).update(saved, {
              trace,
              summary: { ...summaryOf(kept), ...(isWalk && { hours: hoursOf(parts) }) },
              ...(isWalk && made && { made }),
            });
          }
          if (get().selection !== selection) return;
          set({
            selection: { ...selection, trace, track: kept, lines: linesOf(parts) },
            cursor: null,
            kept: null,
          });
        },

        tune: (change) => set({ ...change, tuned: Date.now() }),

        setLog: (change) => set({ log: { ...get().log, ...change } }),
      };
    },
    {
      name: "hikairn",
      partialize: ({
        basemap,
        flat,
        painted,
        networks,
        hidden,
        layer,
        steep,
        color,
        range,
        list,
        units,
        weight,
        pace,
        tuned,
        away,
        offersApp,
        account,
      }) => ({
        basemap,
        flat,
        painted,
        networks,
        hidden,
        layer,
        steep,
        color,
        range,
        units,
        weight,
        pace,
        tuned,
        away,
        offersApp,
        account: account === "asked" ? null : account,
        // The app always opens on the map.
        list: list === "nearby" || list === "saved" ? list : null,
      }),
      version: 3,
    },
  ),
);

/** Parts of the state. A component is only drawn again when one of those it names changes. */
export const useParts = <Name extends keyof State>(...names: Name[]) =>
  useStore(
    useShallow(
      (state) => Object.fromEntries(names.map((name) => [name, state[name]])) as Pick<State, Name>,
    ),
  );
