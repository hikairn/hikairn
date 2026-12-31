import { useStore } from "../store.ts";
import { useTheme } from "../theme.ts";
import type { Palette } from "./style/index.ts";

/** The palette of the map: that of the photos, or the one of the theme. */
export function usePalette(): Palette {
  const theme = useTheme();
  const satellite = useStore((state) => state.basemap === "satellite");
  return satellite ? "satellite" : theme;
}
