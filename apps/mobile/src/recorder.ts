import { isStep, type Outing, STEP, stray, type Straying } from "@hikairn/engine";
import type { FromPhone } from "@hikairn/app/messages";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import * as storage from "./storage.ts";

const TASK = "outing";
const WARNINGS = "warnings";
/** Shortest time between two positions, in milliseconds. */
const OFTEN = 2000;
/** How the phone shakes for a warning: rests and shakes in turn, in milliseconds. */
const SHAKES = [0, 600, 200, 600, 200, 600];

let outing: Outing | null = storage.read();
/** How the walk leaves its route, if it does. */
let straying: Straying | undefined;
let tell: (message: FromPhone) => void = () => {};

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Who hears about what happens, which is told what is going on first. */
export function listen(listener: typeof tell) {
  tell = listener;
  tell({ type: "outing", outing });
}

function receive(locations: Location.LocationObject[]) {
  for (const { coords, timestamp } of locations) {
    if (outing?.state !== "recording") return;
    const part = outing.parts.at(-1)!;
    const fix = {
      at: [coords.longitude, coords.latitude] as [number, number],
      accuracy: coords.accuracy ?? Infinity,
      time: timestamp,
    };
    if (!isStep(part.at(-1), fix)) continue;
    storage.add(outing.parts.length - 1, fix);
    part.push(fix);
    tell({ type: "fix", fix });
    if (!outing.line || !outing.away) continue;
    straying = stray(outing.line, fix, outing.away, straying);
    if (straying.warns) {
      Notifications.scheduleNotificationAsync({
        content: { title: outing.name, body: outing.texts.strayed },
        trigger: { channelId: WARNINGS },
      });
    }
  }
}

// The system may start the app again only for this, without showing it.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (!error) receive(data.locations);
});

async function follow({ name, texts }: Outing) {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) return;
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    distanceInterval: STEP,
    timeInterval: OFTEN,
    activityType: Location.ActivityType.Fitness,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: name,
      notificationBody: texts.recording,
      killServiceOnDestroy: false,
    },
  });
}

async function rest() {
  if (await Location.hasStartedLocationUpdatesAsync(TASK))
    await Location.stopLocationUpdatesAsync(TASK);
}

/** Goes on with what was being recorded when the app was closed. */
export async function carryOn() {
  if (outing?.state === "recording") await follow(outing);
}

export async function start({
  name,
  line,
  away,
  texts,
}: Pick<Outing, "name" | "line" | "away" | "texts">) {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return tell({ type: "refused" });
  // Without this one, the walk is still recorded.
  await Notifications.setNotificationChannelAsync(WARNINGS, {
    name: "Hikairn",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: SHAKES,
  });
  await Notifications.requestPermissionsAsync();
  // Two touches ask for two walks.
  if (outing) return;
  outing = { id: `walk-${Date.now()}`, name, line, away, texts, state: "recording", parts: [[]] };
  straying = undefined;
  storage.create(outing);
  tell({ type: "outing", outing });
  await follow(outing);
}

export async function change(state: Outing["state"]) {
  if (!outing || outing.state === state || outing.state === "finished") return;
  outing = {
    ...outing,
    state,
    parts: state === "recording" ? [...outing.parts, []] : outing.parts,
  };
  storage.setState(outing);
  tell({ type: "outing", outing });
  await (state === "recording" ? follow(outing) : rest());
}

/** Changes how far one can go without a warning. */
export function warn(away: Outing["away"]) {
  if (!outing) return;
  outing = { ...outing, away };
  straying = undefined;
  storage.setAbout(outing);
}

export async function forget(id: string) {
  if (outing?.id !== id) return;
  outing = null;
  storage.clear();
  tell({ type: "outing", outing });
  await rest();
}
