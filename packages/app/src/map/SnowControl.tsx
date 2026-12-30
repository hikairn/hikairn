import { BANDS } from "@hikairn/snow";
import { Snowflake } from "lucide-react";
import { SNOW_INKS, STEEP_COLOR, unknownColor } from "../colors.ts";
import { useI18n } from "../i18n.ts";
import { Notes } from "../panel/Notes.tsx";
import { useParts, useStore } from "../store.ts";
import { useTheme } from "../theme.ts";
import { Field } from "../ui/field.tsx";
import { MapPopover } from "../ui/map-popover.tsx";
import { Slider } from "../ui/slider.tsx";
import { Switch } from "../ui/switch.tsx";
import { useToday } from "../useToday.ts";
import { dateAfter, INKED, SNOW_DAYS, STEEP_SHARE, WHITES } from "./snow.ts";
import { palettes } from "./style.ts";

/** Stripes in the style sheet, some pixels apart, that cover a share of a color. */
const stripes = (way: number, ink: string, share: number, under: string) => `repeating-linear-gradient(${way}deg, ${ink} 0 ${6 * share}px, ${under} ${6 * share}px 6px)`;

/** What the colors of the snow mean, as they are on the map. */
function SnowLegend() {
  const { t, format } = useI18n();
  const { basemap, steep } = useParts("basemap", "steep");
  const theme = useTheme();
  const colors = palettes[basemap === "satellite" ? basemap : theme];
  const { snow } = colors;
  const ground = "wood" in colors ? colors.wood : colors.bare;
  const { size, unit } = format.measures.snow;
  const depths = BANDS.map((depth) => format.number(depth / size));
  const ranges = [`< ${depths[0]}`, ...depths.map((depth, i) => (i < depths.length - 1 ? `${depth} – ${depths[i + 1]}` : `> ${depth}`))];
  const rows = [
    ...t.snowBands.map((name, i) => ({ name, range: `${ranges[i]} ${unit}`, look: i ? stripes(-45, SNOW_INKS[i - 1], INKED[i - 1], `color-mix(in srgb, ${snow} ${100 * WHITES[i - 1]}%, ${ground})`) : ground })),
    { name: t.unknown, range: "", look: stripes(45, unknownColor, 0.5, ground) },
    ...(steep ? [{ name: t.steepSnow, range: "", look: `color-mix(in srgb, ${STEEP_COLOR} ${100 * STEEP_SHARE}%, ${snow})` }] : []),
  ];
  return (
    <ul className="grid gap-1.5">
      {rows.map(({ name, range, look }) => (
        <li key={name} className="flex items-center gap-2">
          <span className="h-5 w-8 shrink-0 rounded-sm border" style={{ background: look }} />
          <span className="mr-auto first-letter:uppercase">{name}</span>
          <span className="caption whitespace-nowrap tabular-nums">{range}</span>
        </li>
      ))}
    </ul>
  );
}

/** Shows how deep the snow lies on a day, and the slopes where avalanches start. */
export function SnowControl() {
  const { t, format } = useI18n();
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
          <Field label={t.day} chosen={<span className="first-letter:uppercase">{format.day(dates[day])}</span>}>
            <Slider
              aria-label={t.day} aria-valuetext={format.day(dates[day])} min={0} max={SNOW_DAYS - 1} value={[day]}
              onValueChange={([days]) => useStore.setState({ snowDate: days ? dates[days] : null })}
            />
          </Field>
          <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
            {t.steepSnow}
            <Switch checked={steep} onCheckedChange={(value) => useStore.setState({ steep: value })} />
          </label>
        </>
      )}
      <SnowLegend />
      <p className="caption">{t.snowSafety}</p>
      <Notes>{[t.snowLimits]}</Notes>
    </MapPopover>
  );
}
