import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { insist } from "../src/index.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** Fails so many times, then answers, and notes when it was asked, in seconds. */
function service(failures: number) {
  const asked: number[] = [];
  const start = Date.now();
  const ask = async () => {
    asked.push((Date.now() - start) / 1000);
    if (asked.length <= failures) throw new Error("down");
    return "there";
  };
  return { asked, ask };
}

test("what fails is asked again, less and less often, until it comes", async () => {
  const { asked, ask } = service(6);
  const onFailure = vi.fn();
  const answer = insist(ask, () => true, onFailure);
  await vi.advanceTimersByTimeAsync(300_000);
  expect(await answer).toBe("there");
  expect(asked).toEqual([0, 5, 15, 35, 75, 135, 195]);
  expect(onFailure).toHaveBeenCalledTimes(6);
});

test("nothing is asked again once it is of no use", async () => {
  const { asked, ask } = service(9);
  let useful = true;
  const answer = insist(ask, () => useful);
  await vi.advanceTimersByTimeAsync(6_000);
  useful = false;
  await vi.advanceTimersByTimeAsync(100_000);
  expect(await answer).toBeUndefined();
  expect(asked).toEqual([0, 5]);
});

test("the network coming back ends the wait", async () => {
  const listeners = new Set<() => void>();
  vi.stubGlobal("addEventListener", (_: string, listener: () => void) => listeners.add(listener));
  vi.stubGlobal("removeEventListener", (_: string, listener: () => void) => listeners.delete(listener));
  const { asked, ask } = service(1);
  const answer = insist(ask, () => true);
  await vi.advanceTimersByTimeAsync(1_000);
  for (const listener of listeners) listener();
  await vi.advanceTimersByTimeAsync(0);
  expect(await answer).toBe("there");
  expect(asked).toEqual([0, 1]);
  expect(listeners.size).toBe(0);
  vi.unstubAllGlobals();
});
