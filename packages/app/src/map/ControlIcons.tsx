import { Locate, LocateFixed, type LucideIcon, Minus, Navigation2, Plus } from "lucide-react";
import { useMemo } from "react";
import { createPortal } from "react-dom";
import type { Cells } from "./cells.ts";

/**
 * What each button that MapLibre builds shows. The one that finds the user has two, of which the
 * style sheet shows one.
 */
const ICONS: Record<string, LucideIcon[]> = {
  "zoom-in": [Plus],
  "zoom-out": [Minus],
  compass: [Navigation2],
  geolocate: [Locate, LocateFixed],
};

/**
 * Gives the buttons of MapLibre the icons of the rest of the app. It turns the one of the compass
 * with the map.
 */
export function ControlIcons({ tools }: Pick<Cells, "tools">) {
  const places = useMemo(
    () =>
      Object.entries(ICONS).flatMap(([name, icons]) => {
        const place = tools.current!.querySelector(
          `.maplibregl-ctrl-${name} .maplibregl-ctrl-icon`,
        );
        return place ? [{ name, icons, place }] : [];
      }),
    [tools],
  );
  return places.map(({ name, icons, place }) =>
    createPortal(
      icons.map((Icon, i) => <Icon key={i} className="size-5" />),
      place,
      name,
    ),
  );
}
