import { tileAt } from "@hikairn/engine";
import { hiddenAt } from "@hikairn/engine/scene";
import { FORECAST_ZOOM, type LayerName, LAYERS, timeOf } from "@hikairn/forecast";
import { CloudSun } from "lucide-react";
import { Suspense } from "react";
import { SLOPE_INKS } from "../colors.ts";
import { workshop } from "../data/workshop.ts";
import { useI18n } from "../i18n.ts";
import { Notes } from "../ui/notes.tsx";
import { useParts, useStore } from "../store.ts";
import { Gradients } from "../ui/gradient.tsx";
import { Picker } from "../ui/picker.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { LabeledSwitch } from "../ui/switch.tsx";
import { useAnswer } from "../useAnswer.ts";
import { useStep } from "../useStep.ts";
import { endsOf, FRESH, LOOKS, type Measure, SLOPES } from "./forecast.ts";
import { PaintPopover } from "./PaintPopover.tsx";
import { palettes } from "./style/index.ts";
import { TimeChoice } from "./TimeControl.tsx";
import { usePalette } from "./usePalette.ts";

/** Slope from which each color shows, then where it starts in the legend. */
const slopeAt = (step: number) =>
  SLOPES[0] + (step / (SLOPE_INKS.length - 1)) * (SLOPES[1] - SLOPES[0]);
const partOf = (step: number) => step / SLOPE_INKS.length;

/** Places along a row of colors where what they hide is given, which changes smoothly between them. */
const PLACES = Array.from({ length: 11 }, (_, i) => i / 10);
/** Colors in a row, as they are on the map, where they let the ground show. */
function useInks() {
  const { snow } = palettes[usePalette()];
  return (inks: readonly string[], about: Parameters<typeof hiddenAt>[1]) => ({
    background: `linear-gradient(to right, ${inks.join()}) ${snow}`,
    backgroundBlendMode: "multiply",
    maskImage: `linear-gradient(to right, ${PLACES.map((part) => `rgb(0 0 0 / ${hiddenAt(part, about)})`).join()})`,
  });
}

/** What the colors of a layer mean. */
function Legend({ layer }: { layer: LayerName }) {
  const { t, format } = useI18n();
  const look = useInks();
  const { inks, frozen, marks, measure, names, even, always } = LOOKS[layer];
  const [least, most] = endsOf(layer);
  // Nothing is over a whole sky. A temperature is kept as the altitude where it freezes.
  const largest = always ? Infinity : LAYERS[layer].value.most;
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
        !i && always && "≤",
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
          look: look(inks, { even, always }),
          marks: measure
            ? written(measure(format.measures))
            : marks.map((value, i) => ({ at: placeOf(value), label: names!(t)[i] })),
        },
        ...(frozen
          ? [
              {
                label: t.skies.snow,
                look: look(frozen, { even, always }),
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
  const look = useInks();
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
              look: look(
                SLOPE_INKS.map((ink, i) => `${ink} ${100 * partOf(i)}% ${100 * partOf(i + 1)}%`),
                { always: true },
              ),
              marks: SLOPE_INKS.map((_, i) => ({ at: partOf(i), label: `${slopeAt(i)}°` })),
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
  const { layer, forecastTime } = useParts("layer", "forecastTime");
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
          time={forecastTime}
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
