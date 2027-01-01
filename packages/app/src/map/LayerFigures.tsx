import { LAYERS } from "@hikairn/forecast";
import { SCALE } from "@hikairn/coverage";
import type { LonLat } from "@hikairn/engine";
import { CloudRain, CloudSnow } from "lucide-react";
import type { ComponentType } from "react";
import { workshop } from "../data/workshop.ts";
import { useI18n } from "../i18n.ts";
import { type State, useParts } from "../store.ts";
import { useAnswer } from "../useAnswer.ts";
import { useStep } from "../useStep.ts";
import { Figure } from "./Figure.tsx";
import { LOOKS } from "./forecast.ts";
import { chanceOf } from "./reception.ts";

interface Props {
  point: LonLat;
  /** It is `undefined` until it is known, and `null` when it cannot be. */
  altitude?: number | null;
}

/** What the forecast says of a point, at its altitude. */
function ForecastFigure({ point, altitude }: Props) {
  const { t, format } = useI18n();
  const { layer } = useParts("layer");
  const step = useStep(layer);
  const found = useAnswer(
    altitude !== undefined &&
      (async () => (altitude === null ? null : workshop.forecastAt(layer, step, point, altitude))),
    [layer, step, point, altitude],
  );
  const { name, figure = name, frozen, write } = LOOKS[layer];
  const falls = !!frozen && !!found && found.over > 0;
  const Kind = falls ? CloudSnow : CloudRain;
  return (
    <Figure label={figure(t)}>
      {found && (
        <span className="flex items-center gap-2">
          {frozen && !!found.value && (
            <Kind className="size-4" aria-label={falls ? t.skies.snow : t.skies.rain} />
          )}
          {`${found.value || LAYERS[layer].lapse ? "≈ " : ""}${write(found.value, format, falls, t)}`}
        </span>
      )}
    </Figure>
  );
}

/** How likely a phone is to find a network at a point. */
function ReceptionFigure({ point }: Props) {
  const { t, format } = useI18n();
  const { networks } = useParts("networks");
  const found = useAnswer(
    async () => ({ chance: await chanceOf(point, networks) }),
    [networks, point],
  );
  return (
    <Figure label={t.reception}>
      {found &&
        (found.chance === null
          ? `< ${format.percent(SCALE[0].chance)}`
          : `≈ ${format.percent(found.chance)}`)}
    </Figure>
  );
}

const FIGURES: Record<NonNullable<State["painted"]>, ComponentType<Props>> = {
  forecast: ForecastFigure,
  reception: ReceptionFigure,
};

/** What the color painted on a point stands for. */
export function LayerFigures(props: Props) {
  const { painted, layer } = useParts("painted", "layer");
  const Painted = painted && FIGURES[painted];
  return Painted && <Painted key={layer} {...props} />;
}
