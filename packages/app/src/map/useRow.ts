import { palettes } from "./style/index.ts";
import { usePalette } from "./usePalette.ts";

/** Gives the look of colors in a row over bare ground, as they are on the map. */
export function useRow() {
  const { bare } = palettes[usePalette()];
  return (inks: readonly string[]) => ({
    backgroundImage: `linear-gradient(to right, ${inks.join()})`,
    backgroundColor: bare,
  });
}
