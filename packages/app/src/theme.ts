import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** Theme that the page sets on its root element before it shows, from what was chosen last or from the system. */
export const useTheme = () =>
  useSyncExternalStore(subscribe, (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"));

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
}
