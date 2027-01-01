import { tileAt } from "@hikairn/engine";
import { FORECAST_ZOOM, type LayerName, LAYERS, timeOf } from "@hikairn/forecast";
import { CloudSun } from "lucide-react";
import { Suspense } from "react";
import { SCALES } from "../colors.ts";
import { workshop } from "../data/workshop.ts";
import { useI18n } from "../i18n.ts";
import { Notes } from "../ui/notes.tsx";
import { useStore } from "../store.ts";
import { Gradients } from "../ui/gradient.tsx";
import { Picker } from "../ui/picker.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { LabeledSwitch } from "../ui/switch.tsx";
import { useAnswer } from "../useAnswer.ts";
import { useChosen, useStep } from "../useStep.ts";
import { endsOf, FRESH, LOOKS, type Measure, SLOPES } from "./forecast.ts";
import { PaintPopover } from "./PaintPopover.tsx";
import { TimeChoice } from "./TimeControl.tsx";
import { usePalette } from "./usePalette.ts";
import { useRow } from "./useRow.ts";

/** Slopes written under their colors, in degrees. */
const STEEP = [30, 35, 40, 45];

/** What the colors of a layer mean. */
function Legend({ layer }: { layer: LayerName }) {
  const { t, format } = useI18n();
  const [palette, rowOf] = [usePalette(), useRow()];
  const { inks, frozen, marks, measure, names, even } = LOOKS[layer];
  const { lapse, value } = LAYERS[layer];
  const [least, most] = endsOf(layer);
  // A temperature is kept as the altitude where it freezes, and nothing is over a whole sky.
  const largest = lapse ? Infinity : value.most;
  const placeOf = (value: number) =>
    even ? (value - least) / (most - least) : Math.log(value / least) / Math.log(most / least);
  /**
   * What is written under the colors, in a measure of which each unit of the layer is worth so
   * many.
   */
  const written = (
    { size = 1, convert = (value) => value / size, unit, digits = 0 }: Measure,
    worth = 1,
  ) =>
    marks.map((value, i) => ({
      at: placeOf(value),
      label: [
        i === marks.length - 1 && value < largest && "≥",
        // Under the first value, the others do not show.
        !i && lapse && "≤",
        format.number(convert(value * worth), digits),
        !i && unit,
      ]
        .filter(Boolean)
        .join(" "),
    }));
  return (
    <Gradients
      scales={[
        {
          label: frozen && t.skies.rain,
          look: rowOf(inks(palette)),
          marks: measure
            ? written(measure(format.measures))
            : marks.map((value, i) => ({ at: placeOf(value), label: names!(t)[i] })),
        },
        ...(frozen
          ? [
              {
                label: t.skies.snow,
                look: rowOf(frozen(palette)),
                marks: written({ ...format.measures.snow, digits: 1 }, FRESH),
              },
            ]
          : []),
      ]}
    />
  );
}

/** Slopes under the snow where avalanches start. */
function Steep() {
  const { t } = useI18n();
  const [palette, rowOf] = [usePalette(), useRow()];
  const steep = useStore((state) => state.steep);
  return (
    <div className="grid gap-2">
      <LabeledSwitch
        label={t.steepSnow(SLOPES[0])}
        checked={steep}
        onCheckedChange={(value) => useStore.setState({ steep: value })}
      />
      {steep && (
        <Gradients
          scales={[
            {
              look: rowOf(SCALES.slopes(palette)),
              marks: STEEP.map((slope, i) => ({
                at: (slope - SLOPES[0]) / (SLOPES[1] - SLOPES[0]),
                label: `${i === STEEP.length - 1 ? "≥ " : ""}${slope}°`,
              })),
            },
          ]}
        />
      )}
    </div>
  );
}

/**
 * What to know of a layer, with when the forecast in view was worked out, by the clock of the
 * device.
 */
function LayerNotes({ layer }: { layer: LayerName }) {
  const { t, format } = useI18n();
  const center = useStore((state) => state.center);
  const step = useStep(layer);
  const { x, y } = tileAt(center ?? [0, 0], FORECAST_ZOOM);
  const start = useAnswer(() => workshop.forecastStart(layer, step, x, y), [layer, step, x, y], {
    keep: true,
  });
  const { avalanches } = LOOKS[layer];
  return (
    <Notes warning={avalanches ? t.snowSafety : t.weatherSafety}>
      {[
        avalanches && t.avalanches,
        t.forecastLimits[layer],
        t.noForecast,
        start && t.calculated(format.when(timeOf(start))),
      ]}
    </Notes>
  );
}

/** Shows a layer of the forecast on the map, at a time that is chosen here. */
export function ForecastControl() {
  const { t } = useI18n();
  const layer = useStore((state) => state.layer);
  return (
    <PaintPopover
      icon={CloudSun}
      label={t.weather}
      paint="forecast"
      title={
        <Picker
          small
          className="min-w-0 flex-1"
          label={t.weather}
          value={layer}
          onChange={(value) => useStore.setState({ layer: value })}
          options={Object.entries(LOOKS).map(([value, { name }]) => ({
            value: value as LayerName,
            label: name(t),
          }))}
        />
      }
    >
      <Suspense fallback={<Skeleton className="h-24" />}>
        <TimeChoice
          time={useChosen(layer)}
          onChange={(value) => useStore.setState({ forecastTime: value })}
          layer={layer}
        />
      </Suspense>
      <Legend layer={layer} />
      {LOOKS[layer].avalanches && <Steep />}
      <LayerNotes layer={layer} />
    </PaintPopover>
  );
}
