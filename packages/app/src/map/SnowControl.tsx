import { Snowflake } from "lucide-react";
import { SNOW_INKS, unknownColor } from "../colors.ts";
import { useI18n } from "../i18n.ts";
import { Days } from "../panel/Days.tsx";
import { Notes } from "../panel/Notes.tsx";
import { useParts, useStore } from "../store.ts";
import { useTheme } from "../theme.ts";
import { MapPopover } from "../ui/map-popover.tsx";
import { Switch } from "../ui/switch.tsx";
import { useToday } from "../useToday.ts";
import { dateAfter, DEPTHS, SNOW_DAYS } from "./snow.ts";
import { palettes } from "./style.ts";

/** Depths written under the colors, in meters. */
const MARKS = [0.05, 0.2, 0.5, 1, 2, 4];
const placeOf = (depth: number) => Math.log(depth / DEPTHS[0]) / Math.log(DEPTHS[1] / DEPTHS[0]);

const stripes = (way: number, ink: string, under: string) => `repeating-linear-gradient(${way}deg, ${ink} 0 2px, ${under} 2px 6px)`;

/** What the colors of the snow mean, as they are on the map. */
function SnowLegend() {
  const { t, format } = useI18n();
  const { basemap, steep } = useParts("basemap", "steep");
  const theme = useTheme();
  const colors = palettes[basemap === "satellite" ? basemap : theme];
  const { snow } = colors;
  const ground = "wood" in colors ? colors.wood : colors.bare;
  const { size, unit } = format.measures.snow;
  const others = [
    [t.unknown, stripes(45, unknownColor, ground)],
    ...(steep ? [[t.steepSnow, stripes(-45, `color-mix(in srgb, ${SNOW_INKS[1]} 35%, black)`, SNOW_INKS[1])]] : []),
  ];
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <span className="h-5 rounded-sm border" style={{ background: `linear-gradient(to right, ${SNOW_INKS.join()}) ${snow}`, backgroundBlendMode: "multiply" }} />
        <span className="relative h-4 text-xs text-muted-foreground tabular-nums">
          {MARKS.map((depth, i) => (
            <span key={depth} className="absolute whitespace-nowrap" style={{ left: `${100 * placeOf(depth)}%`, translate: `${-100 * (i / (MARKS.length - 1))}%` }}>
              {format.number(depth / size)}{!i && ` ${unit}`}
            </span>
          ))}
        </span>
      </div>
      {others.map(([name, look]) => (
        <span key={name} className="flex items-center gap-2"><span className="h-5 w-8 shrink-0 rounded-sm border" style={{ background: look }} /><span className="inline-block first-letter:uppercase">{name}</span></span>
      ))}
    </div>
  );
}

/** Shows how deep the snow lies on a day, and the slopes where avalanches start. */
export function SnowControl() {
  const { t } = useI18n();
  const { snow, snowDate, steep } = useParts("snow", "snowDate", "steep");
  const today = useToday();
  const dates = Array.from({ length: SNOW_DAYS }, (_, days) => dateAfter(today, days));
  const day = Math.max(dates.indexOf(snowDate ?? today), 0);
  return (
    <MapPopover icon={Snowflake} label={t.snowCover} on={snow}>
      <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
        {t.snowCover}
        <Switch checked={snow} onCheckedChange={(value) => useStore.setState({ snow: value })} />
      </label>
      {snow && (
        <>
          <Days dates={dates} day={day} onDay={(days) => useStore.setState({ snowDate: days ? dates[days] : null })}>
            {(i) => <span className="font-semibold text-foreground">{Number(dates[i].slice(-2))}</span>}
          </Days>
          <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
            {t.steepSnow}
            <Switch checked={steep} onCheckedChange={(value) => useStore.setState({ steep: value })} />
          </label>
        </>
      )}
      <SnowLegend />
      <p className="caption">{t.snowSafety}</p>
      <Notes>{[t.avalanches, t.snowLimits]}</Notes>
    </MapPopover>
  );
}
