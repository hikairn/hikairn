import { SCALE } from "@hikairn/coverage";
import type { LonLat } from "@hikairn/engine";
import { dayNumber } from "@hikairn/snow";
import { snowDepth } from "../data/workshop.ts";
import { useI18n } from "../i18n.ts";
import { useParts } from "../store.ts";
import { useAnswer } from "../useAnswer.ts";
import { Figure } from "./Figure.tsx";
import { chanceOf } from "./reception.ts";
import { useSnowDate } from "./useSnowDate.ts";

/** What each layer that is on says of a point, from what it draws there. The altitude is `undefined` until it is known, and `null` when it cannot be. */
export function LayerFigures({ point, altitude }: { point: LonLat; altitude?: number | null }) {
  const { t, format } = useI18n();
  const { snow, reception, networks } = useParts("snow", "reception", "networks");
  const date = useSnowDate();
  const depth = useAnswer(snow && altitude !== undefined && (async () => (altitude === null ? null : snowDepth(dayNumber(date), point, altitude))), [snow, date, point, altitude]);
  const found = useAnswer(reception && (async () => ({ chance: await chanceOf(point, networks) })), [reception, networks, point]);
  return (
    <>
      {snow && <Figure label={t.snowCover}>{typeof depth === "number" ? `${depth ? "≈ " : ""}${format.measure("snow", depth)}` : depth}</Figure>}
      {reception && <Figure label={t.reception}>{found && (found.chance === null ? `< ${format.percent(SCALE[0].chance)}` : `≈ ${format.percent(found.chance)}`)}</Figure>}
    </>
  );
}
