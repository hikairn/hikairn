import { Snowflake } from "lucide-react";
import { SLOPE_INKS, SNOW_INKS } from "../colors.ts";
import { useI18n } from "../i18n.ts";
import { Days } from "../panel/Days.tsx";
import { Notes } from "../panel/Notes.tsx";
import { useParts, useStore } from "../store.ts";
import { useTheme } from "../theme.ts";
import { Gradient } from "../ui/gradient.tsx";
import { MapPopover } from "../ui/map-popover.tsx";
import { Switch } from "../ui/switch.tsx";
import { useToday } from "../useToday.ts";
import { dateAfter, DEPTHS, SLOPES, SNOW_DAYS } from "./snow.ts";
import { palettes } from "./style.ts";
import { useSnowDate } from "./useSnowDate.ts";

/** Depths written under the colors, in meters. */
const MARKS = [0.05, 0.2, 0.5, 1, 2, 4];
const placeOf = (depth: number) => Math.log(depth / DEPTHS[0]) / Math.log(DEPTHS[1] / DEPTHS[0]);

const slopeAt = (share: number) => SLOPES[0] + share * (SLOPES[1] - SLOPES[0]);

/** Colors in a row, as they are on the map. */
function useInks() {
  const { basemap } = useParts("basemap");
  const theme = useTheme();
  const { snow } = palettes[basemap === "satellite" ? basemap : theme];
  return (inks: readonly string[]) => ({ background: `linear-gradient(to right, ${inks.join()}) ${snow}`, backgroundBlendMode: "multiply" });
}

/** Shows how deep the snow lies on a day, and the slopes where avalanches start. */
export function SnowControl() {
  const { t, format } = useI18n();
  const { size, unit } = format.measures.snow;
  const look = useInks();
  const { snow, steep } = useParts("snow", "steep");
  const today = useToday();
  const dates = Array.from({ length: SNOW_DAYS }, (_, days) => dateAfter(today, days));
  const day = Math.max(dates.indexOf(useSnowDate()), 0);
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
          <Gradient look={look(SNOW_INKS)} marks={MARKS.map((depth, i) => ({ at: placeOf(depth), label: `${format.number(depth / size)}${i ? "" : ` ${unit}`}` }))} />
          <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
            {t.steepSnow}
            <Switch checked={steep} onCheckedChange={(value) => useStore.setState({ steep: value })} />
          </label>
          {steep && <Gradient look={look(SLOPE_INKS)} marks={SLOPE_INKS.map((_, i) => i / (SLOPE_INKS.length - 1)).map((at) => ({ at, label: `${slopeAt(at)}°` }))} />}
        </>
      )}
      <p className="caption">{t.snowSafety}</p>
      <Notes>{[t.avalanches, t.snowLimits]}</Notes>
    </MapPopover>
  );
}
