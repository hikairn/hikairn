import type { Map as MapLibre } from "maplibre-gl";

/**
 * Shows and hides names at once. MapLibre can do it with `fadeDuration: 0`, but it then looks for the place of every name again in each
 * picture, which takes a quarter of the time of the page.
 */
export function showNamesAtOnce(map: MapLibre) {
  // Nothing is placed before that.
  map.once("idle", () => {
    Object.getPrototypeOf(map.style.placement).symbolFadeChange = () => 1;
  });
}
