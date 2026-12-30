import { centerOf, tileAt } from "@hikairn/engine";
import { FINEST, type LayerName, timeOf } from "@hikairn/forecast";
import { CloudSun } from "lucide-react";
import { Suspense } from "react";
import { SLOPE_INKS } from "../colors.ts";
import { workshop } from "../data/workshop.ts";
import { useI18n } from "../i18n.ts";
import { Notes } from "../panel/Notes.tsx";
import { useParts, useStore } from "../store.ts";
import { useTheme } from "../theme.ts";
import { Choice } from "../ui/choice.tsx";
import { Gradient } from "../ui/gradient.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { Switch } from "../ui/switch.tsx";
import { useAnswer } from "../useAnswer.ts";
import { useStep } from "../useTime.ts";
import { endsOf, FRESH, LOOKS, SLOPES } from "./forecast.ts";
import { PaintPopover } from "./LayerPopover.tsx";
import { palettes } from "./style.ts";
import { TimeChoice } from "./TimeControl.tsx";

const slopeAt = (share: number) => SLOPES[0] + share * (SLOPES[1] - SLOPES[0]);

/** Colors in a row, as they are on the map. */
function useInks() {
  const { basemap } = useParts("basemap");
  const theme = useTheme();
  const { snow } = palettes[basemap === "satellite" ? basemap : theme];
  return (inks: readonly string[]) => ({ background: `linear-gradient(to right, ${inks.join()}) ${snow}`, backgroundBlendMode: "multiply" });
}

/** What the colors of a layer mean. */
function Legend({ layer }: { layer: LayerName }) {
  const { t, format } = useI18n();
  const look = useInks();
  const { inks, frozen, marks } = LOOKS[layer];
  const [least, most] = endsOf(layer);
  const { snow, rain, speed } = format.measures;
  /** What is written under the colors, in a measure of which each unit of the layer is worth so many. */
  const written = ({ size, unit, digits }: { size: number; unit: string; digits: number }, worth = 1) =>
    marks.map((value, i) => ({ at: Math.log(value / least) / Math.log(most / least), label: `${format.number((value * worth) / size, digits)}${i ? "" : ` ${unit}`}` }));
  return (
    <>
      <div className="grid gap-1"><p className="text-sm">{t.legends[layer]}</p><Gradient look={look(inks)} marks={written({ digits: 0, ...{ snow, rain, gusts: speed }[layer] })} /></div>
      {frozen && <div className="grid gap-1"><p className="text-sm">{t.legends.frozen}</p><Gradient look={look(frozen)} marks={written({ ...snow, digits: 1 }, FRESH)} /></div>}
    </>
  );
}

/** Slopes under the snow where avalanches start. */
function Steep() {
  const { t } = useI18n();
  const look = useInks();
  const steep = useStore((state) => state.steep);
  return (
    <>
      <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
        {t.steepSnow}
        <Switch checked={steep} onCheckedChange={(value) => useStore.setState({ steep: value })} />
      </label>
      {steep && <Gradient look={look(SLOPE_INKS)} marks={SLOPE_INKS.map((_, i) => i / (SLOPE_INKS.length - 1)).map((at) => ({ at, label: `${slopeAt(at)}°` }))} />}
    </>
  );
}

/** When the forecast in view was worked out, by the clock of the device. */
function Calculated({ layer }: { layer: LayerName }) {
  const { t, format } = useI18n();
  const bounds = useStore((state) => state.bounds);
  const step = useStep(layer);
  const { x, y } = tileAt(bounds ? centerOf(bounds) : [0, 0], FINEST);
  const start = useAnswer(() => workshop.forecastStart(layer, step, x, y), [layer, step, x, y], { keep: true });
  // The line keeps its place meanwhile.
  return <p className="caption min-h-lh">{start && t.calculated(format.when(timeOf(start)))}</p>;
}

/** Shows the rain, the gusts or the snow on the map, at the time that lights it. */
export function ForecastControl() {
  const { t } = useI18n();
  const layer = useStore((state) => state.layer);
  return (
    <PaintPopover icon={CloudSun} label={t.weather} paint="forecast">
      <Choice
        small label={t.weather} value={layer} onChange={(value) => useStore.setState({ layer: value })}
        options={[["rain", t.skies.rain], ["gusts", t.gusts], ["snow", t.snowCover]]}
      />
      <Suspense fallback={<Skeleton className="h-36" />}><TimeChoice layer={layer} /></Suspense>
      <Legend layer={layer} />
      {layer === "snow" && <Steep />}
      <div className="grid gap-1">
        <Calculated layer={layer} />
        <p className="caption">{layer === "snow" ? t.snowSafety : t.weatherSafety}</p>
      </div>
      <Notes>{[layer === "snow" && t.avalanches, t.forecastLimits[layer], t.noForecast]}</Notes>
    </PaintPopover>
  );
}
