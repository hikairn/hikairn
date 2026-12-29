import type { Map as MapLibre } from "maplibre-gl";

/**
 * Icons and dashed lines are rare, so the first one would come into view during a movement, and stop it while its program is prepared.
 * One of each is drawn once the map `shows` and rests, too faint to be seen, then taken away.
 */
export function prepareRareKinds(map: MapLibre, shows: () => boolean) {
  const prepare = () => {
    if (!shows()) return;
    map.off("idle", prepare);
    const { lng, lat } = map.getCenter();
    const names = map.getLayersOrder().find((id) => map.getLayer(id)?.type === "symbol");
    // Beside the other lines, or all the ground would be painted in two parts.
    const scene = map.getLayersOrder().find((id) => map.getLayer(id)?.type === "custom");
    map.addSource("rare", { type: "geojson", data: { type: "LineString", coordinates: [[lng, lat], [lng + 0.01, lat]] } });
    map.addLayer({ id: "rare-line", source: "rare", type: "line", paint: { "line-dasharray": [5, 3], "line-opacity": 0.001 } }, scene);
    map.addLayer({ id: "rare-icon", source: "rare", type: "symbol", layout: { "icon-image": "parking_11", "icon-allow-overlap": true, "icon-ignore-placement": true }, paint: { "icon-opacity": 0.001 } }, names);
    map.once("idle", () => {
      // A new style may have taken them away.
      for (const id of ["rare-line", "rare-icon"]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource("rare")) map.removeSource("rare");
    });
  };
  map.on("idle", prepare);
}
