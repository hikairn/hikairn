import { SCALE } from "@hikairn/coverage";
import type { LonLat } from "@hikairn/engine";
import type { LayerName } from "@hikairn/forecast";
import { CloudRain, CloudSnow } from "lucide-react";
import { workshop } from "../data/workshop.ts";
import { useI18n } from "../i18n.ts";
import { useParts } from "../store.ts";
import { useAnswer } from "../useAnswer.ts";
import { useStep } from "../useStep.ts";
import { Figure } from "./Figure.tsx";
import { FRESH } from "./forecast.ts";
import { chanceOf } from "./reception.ts";

/** What the forecast says of a point, at its altitude. */
function ForecastFigure({
  layer,
  point,
  altitude,
}: {
  layer: LayerName;
  point: LonLat;
  altitude?: number | null;
}) {
  const { t, format } = useI18n();
  const step = useStep(layer);
  const found = useAnswer(
    altitude !== undefined &&
      (async () => (altitude === null ? null : workshop.forecastAt(layer, step, point, altitude))),
    [layer, step, point, altitude],
  );
  const { measure, measures, percent } = format;
  const { label, write } = {
    snow: { label: t.snowCover, write: (value: number) => measure("snow", value) },
    gusts: { label: t.gusts, write: (value: number) => measure("speed", value) },
    clouds: { label: t.clouds, write: (value: number) => percent(value / 100) },
    rain: {
      label: t.fall,
      write: (value: number, falls: boolean) => {
        // Next to nothing is worth one more digit.
        const more = Number(value < 1);
        return falls
          ? measure("snow", value * FRESH, more)
          : measure("rain", value, measures.rain.digits - 1 + more);
      },
    },
  }[layer];
  const falls = !!found && found.over > 0;
  const Kind = falls ? CloudSnow : CloudRain;
  return (
    <Figure label={label}>
      {found && (
        <span className="flex items-center gap-2">
          {layer === "rain" && !!found.value && (
            <Kind className="size-4" aria-label={falls ? t.skies.snow : t.skies.rain} />
          )}
          {`${found.value ? "≈ " : ""}${write(found.value, falls)}`}
        </span>
      )}
    </Figure>
  );
}

/**
 * What the color painted on a point stands for. The altitude is `undefined` until it is known, and
 * `null` when it cannot be.
 */
export function LayerFigures({ point, altitude }: { point: LonLat; altitude?: number | null }) {
  const { t, format } = useI18n();
  const { painted, layer, networks } = useParts("painted", "layer", "networks");
  const reception = painted === "reception";
  const found = useAnswer(
    reception && (async () => ({ chance: await chanceOf(point, networks) })),
    [reception, networks, point],
  );
  return (
    <>
      {painted === "forecast" && (
        <ForecastFigure key={layer} layer={layer} point={point} altitude={altitude} />
      )}
      {reception && (
        <Figure label={t.reception}>
          {found &&
            (found.chance === null
              ? `< ${format.percent(SCALE[0].chance)}`
              : `≈ ${format.percent(found.chance)}`)}
        </Figure>
      )}
    </>
  );
}
