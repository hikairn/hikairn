import { clamp, paceOf, USUAL_PACE } from "@hikairn/engine";
import { openSaved } from "../data/saved.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";
import { Slider } from "../ui/slider.tsx";
import { Steady } from "../ui/steady.tsx";
import { useAnswer } from "../useAnswer.ts";

/** Paces that can be chosen, in km/h. */
const [SLOWEST, FASTEST] = [2, 8];

/** The pace of the walks that were recorded. */
async function walkedPace() {
  const walks = await (await openSaved()).filter(({ outing }) => !!outing).toArray();
  return paceOf(walks.flatMap(({ summary: { hours, ...way } }) => (hours ? [{ ...way, hours }] : [])));
}

/** How fast the user walks, by hand or from what they walked. */
export function Pace() {
  const { t, format } = useI18n();
  const pace = useStore((state) => state.pace);
  const walked = useAnswer(walkedPace, []);
  const write = (pace: number) => format.measure("speed", pace, 1);
  const step = format.measures.speed.size / 10;
  const [min, max] = [Math.ceil(SLOWEST / step) * step, Math.floor(FASTEST / step) * step];
  const real = walked && clamp(Math.round(walked / step) * step, min, max);
  const set = (pace: number) => useStore.setState({ pace });
  return (
    <Field label={t.pace} note={t.paceUse(write(USUAL_PACE))} chosen={<Steady widest={[write(max - step), write(max)]}>{write(pace)}</Steady>}>
      <div className="flex items-center gap-3 caption">
        <span aria-hidden>{t.slow}</span>
        <Slider aria-label={t.pace} aria-valuetext={write(pace)} min={min} max={max} step={step} value={[pace]} onValueChange={([value]) => set(value)} />
        <span aria-hidden>{t.fast}</span>
      </div>
      {real && write(real) !== write(pace) && <Button variant="secondary" onClick={() => set(real)}>{t.paceFromWalks(write(real))}</Button>}
    </Field>
  );
}
