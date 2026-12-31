import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
/** What the user chooses. The theme of the system is not kept, as it can change. */
export type ThemeChoice = Theme | "system";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function subscribeChoice(onChange: () => void) {
  addEventListener("storage", onChange);
  return () => removeEventListener("storage", onChange);
}

/** Theme that the page sets on its root element, from what is chosen or from the system. */
export const useTheme = () =>
  useSyncExternalStore(subscribe, (): Theme =>
    document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  );

export const useThemeChoice = () =>
  useSyncExternalStore(
    subscribeChoice,
    () => (localStorage.getItem("theme") ?? "system") as ThemeChoice,
  );

export function chooseTheme(choice: ThemeChoice) {
  if (choice === "system") localStorage.removeItem("theme");
  else localStorage.setItem("theme", choice);
  // Browsers only tell the other tabs.
  dispatchEvent(new StorageEvent("storage"));
}
