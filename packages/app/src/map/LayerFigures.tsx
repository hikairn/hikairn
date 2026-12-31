import { SCALE } from "@hikairn/coverage";
import type { LonLat } from "@hikairn/engine";
import type { LayerName } from "@hikairn/forecast";
import { workshop } from "../data/workshop.ts";
import { useI18n } from "../i18n.ts";
import { useParts } from "../store.ts";
import { useAnswer } from "../useAnswer.ts";
import { useStep } from "../useStep.ts";
import { Figure } from "./Figure.tsx";
import { FRESH } from "./forecast.ts";
import { chanceOf } from "./reception.ts";

/** Next to nothing is worth one more digit. */
const digitsOf = (millimeters: number) => Number(millimeters < 1);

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
  const about = (value: number, text: string) => `${value ? "≈ " : ""}${text}`;
  if (layer === "snow")
    return (
      <Figure label={t.snowCover}>
        {found && about(found.value, format.measure("snow", found.value))}
      </Figure>
    );
  if (layer === "gusts")
    return (
      <Figure label={t.gusts}>
        {found && about(found.value, format.measure("speed", found.value))}
      </Figure>
    );
  if (layer === "clouds")
    return (
      <Figure label={t.clouds}>
        {found && about(found.value, format.percent(found.value / 100))}
      </Figure>
    );
  if (found && found.over > 0)
    return (
      <Figure label={t.legends.frozen}>
        {about(found.value, format.measure("snow", found.value * FRESH, digitsOf(found.value)))}
      </Figure>
    );
  return (
    <Figure label={t.legends.rain}>
      {found &&
        about(
          found.value,
          format.measure(
            "rain",
            found.value,
            format.measures.rain.digits - 1 + digitsOf(found.value),
          ),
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
