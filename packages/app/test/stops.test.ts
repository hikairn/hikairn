import type { LonLat } from "@hikairn/engine";
import type { Map as MapLibre } from "maplibre-gl";
import { parseHTML } from "linkedom";
import { act, createElement } from "react";
import { expect, test, vi } from "vitest";

vi.mock("comlink", () => ({
  wrap: () => ({
    wayNear: async (point: unknown) => point,
    findLeg: async () => ({ status: "unreachable" }),
  }),
}));
/** The map only holds the elements of its markers. */
vi.mock("maplibre-gl", () => ({
  Marker: class {
    element: HTMLElement;
    constructor({ element }: { element: HTMLElement }) {
      this.element = element;
    }
    setLngLat() {
      return this;
    }
    addTo() {
      document.body.append(this.element);
      return this;
    }
    on() {}
    remove() {
      this.element.remove();
    }
  },
}));

const { window, document } = parseHTML("<!doctype html><html><body><main></main></body></html>");
vi.stubGlobal(
  "window",
  Object.assign(window, {
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  }),
);
vi.stubGlobal("document", document);
for (const name of [
  "Node",
  "Element",
  "HTMLElement",
  "ShadowRoot",
  "MutationObserver",
  "Event",
  "CustomEvent",
] as const)
  vi.stubGlobal(name, window[name]);
vi.stubGlobal("NodeFilter", { SHOW_ELEMENT: 1, FILTER_ACCEPT: 1, FILTER_SKIP: 3 });
vi.stubGlobal("matchMedia", () => ({ matches: false }));
vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal("requestAnimationFrame", (work: () => void) => setTimeout(work));
vi.stubGlobal("cancelAnimationFrame", clearTimeout);
vi.stubGlobal("Worker", class {});
vi.stubGlobal("screen", { width: 1280, height: 800 });
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const { createRoot } = await import("react-dom/client");
const { isPanelOpen } = await import("../src/back.ts");
const { formatter, I18n } = await import("../src/i18n.ts");
const { default: t } = await import("../src/languages/en.ts");
const { RouteMarkers } = await import("../src/map/RouteMarkers.tsx");
const { useStore } = await import("../src/store.ts");

const labelled = (label: string) =>
  [...document.querySelectorAll("button")].find(
    (button) => button.getAttribute("aria-label") === label || button.textContent === label,
  )!;
const touch = (label: string) =>
  act(async () => {
    labelled(label).click();
  });

test("the panel of a stop closes once it is used", async () => {
  const stops: LonLat[] = [
    [6, 45],
    [6.1, 45],
    [6.2, 45],
  ];
  useStore.setState({ list: "route", route: { stops, legs: [] } });
  const root = createRoot(document.querySelector("main")!);
  await act(async () =>
    root.render(
      createElement(
        I18n,
        { value: { locale: "en", t, format: formatter("en", "metric") } },
        createElement(RouteMarkers, { map: {} as MapLibre }),
      ),
    ),
  );
  await touch(t.stop(1));
  expect(isPanelOpen()).toBe(true);
  await touch(t.removeStop);
  expect(useStore.getState().route?.stops).toEqual(stops.slice(1));
  expect(isPanelOpen()).toBe(false);
  await act(async () => root.unmount());
});
