import { useSyncExternalStore } from "react";
import type { Theme } from "./map/style.ts";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** Theme set by the page on its root element. */
export const useTheme = () =>
  useSyncExternalStore(subscribe, () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light") satisfies Theme);
