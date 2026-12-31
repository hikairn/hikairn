import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { FAR, type LonLat, type Outing } from "@hikairn/engine";
import type { FromPhone } from "@hikairn/app/messages";
import CheapRuler from "cheap-ruler";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Positions = { data: { locations: unknown[] } };

/**
 * What stands in for the phone: its positions, its notifications and its database, which outlive
 * the app.
 */
const phone = vi.hoisted(() => ({
  send: undefined as ((positions: Positions) => Promise<void>) | undefined,
  following: false,
  allowed: true,
  warnings: 0,
  database: undefined as unknown as DatabaseSync,
}));

vi.mock("expo-task-manager", () => ({
  defineTask: (_: string, task: typeof phone.send) => void (phone.send = task),
}));
vi.mock("expo-location", () => ({
  Accuracy: {},
  ActivityType: {},
  requestForegroundPermissionsAsync: async () => ({ granted: phone.allowed }),
  hasStartedLocationUpdatesAsync: async () => phone.following,
  startLocationUpdatesAsync: async () => void (phone.following = true),
  stopLocationUpdatesAsync: async () => void (phone.following = false),
}));
vi.mock("expo-notifications", () => ({
  AndroidImportance: {},
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async () => {},
  requestPermissionsAsync: async () => {},
  scheduleNotificationAsync: async () => void phone.warnings++,
}));
vi.mock("expo-sqlite", () => ({
  openDatabaseSync: () => ({
    execSync: (sql: string) => phone.database.exec(sql),
    runSync: (sql: string, ...values: SQLInputValue[]) =>
      phone.database.prepare(sql).run(...values),
    getFirstSync: (sql: string) => phone.database.prepare(sql).get() ?? null,
    getAllSync: (sql: string) => phone.database.prepare(sql).all(),
  }),
}));

const ruler = new CheapRuler(45, "meters");
const at = (east: number, north: number) => ruler.offset([6, 45], east, north) as LonLat;
const walk = (...places: [east: number, north: number][]) =>
  phone.send!({
    data: {
      locations: places.map(([east, north], i) => {
        const [longitude, latitude] = at(east, north);
        return { coords: { longitude, latitude, accuracy: 8 }, timestamp: i * 1000 };
      }),
    },
  });

let heard: FromPhone[];
/** Opens the app, as after the phone or the system closed it. */
async function open() {
  vi.resetModules();
  const recorder = await import("../src/recorder.ts");
  heard = [];
  recorder.listen((message) => heard.push(message));
  return recorder;
}
const told = () => heard.findLast((message) => message.type === "outing")!.outing as Outing | null;

const route = {
  name: "Tour",
  line: [at(0, 0), at(0, 1000)],
  away: 40,
  texts: { recording: "Recording", strayed: "Off the route" },
};

beforeEach(() => {
  Object.assign(phone, {
    following: false,
    allowed: true,
    warnings: 0,
    database: new DatabaseSync(":memory:"),
  });
});

describe("recording on the phone", () => {
  it("keeps every part of a walk after the app is closed", async () => {
    let recorder = await open();
    await recorder.start(route);
    await walk([0, 0], [0, 20]);
    await recorder.change("paused");
    expect(phone.following).toBe(false);
    await walk([0, 40]);
    await recorder.change("recording");
    await walk([0, 60], [0, 80]);

    recorder = await open();
    expect(told()).toMatchObject({ name: "Tour", state: "recording", line: route.line });
    expect(told()!.parts.map((part) => part.length)).toEqual([2, 2]);

    phone.following = false;
    await recorder.carryOn();
    expect(phone.following).toBe(true);
  });

  it("holds a finished walk until the site has it", async () => {
    let recorder = await open();
    await recorder.start(route);
    await walk([0, 0], [0, 20]);
    await recorder.change("finished");
    await recorder.change("recording");

    recorder = await open();
    expect(told()).toMatchObject({ state: "finished" });
    recorder.forget("another");
    expect(told()).not.toBeNull();
    recorder.forget(told()!.id);
    expect(told()).toBeNull();
    await open();
    expect(told()).toBeNull();
  });

  it("starts a single walk, and none without the right to know where the phone is", async () => {
    const recorder = await open();
    phone.allowed = false;
    await recorder.start(route);
    expect(heard.at(-1)).toEqual({ type: "refused" });
    expect(phone.following).toBe(false);

    phone.allowed = true;
    await Promise.all([recorder.start(route), recorder.start(route)]);
    expect(heard.filter((message) => message.type === "outing" && message.outing)).toHaveLength(1);
  });

  it("warns once each time one leaves the route", async () => {
    const recorder = await open();
    await recorder.start(route);
    const away = Array.from({ length: FAR + 2 }, (_, i): [number, number] => [60, 100 + 20 * i]);
    await walk(...away);
    expect(phone.warnings).toBe(1);
    await walk([0, 300], ...away);
    expect(phone.warnings).toBe(2);
  });

  it("follows the limit that the user chooses, even during the walk", async () => {
    let recorder = await open();
    await recorder.start({ ...route, away: null });
    const away = Array.from({ length: FAR + 2 }, (_, i): [number, number] => [60, 100 + 20 * i]);
    await walk(...away);
    expect(phone.warnings).toBe(0);
    recorder.warn(100);
    recorder = await open();
    expect(told()).toMatchObject({ away: 100 });
    await walk([0, 300], ...away);
    expect(phone.warnings).toBe(0);
    recorder.warn(20);
    await walk([0, 300], ...away);
    expect(phone.warnings).toBe(1);
  });
});
