import Constants from "expo-constants";

export interface Theme {
  background: string;
  foreground: string;
}

/** Colours of the site, for what shows around it or in its place. `app.config.ts` reads them. */
export const themes = Constants.expoConfig!.extra!.themes as Record<"light" | "dark", Theme>;
