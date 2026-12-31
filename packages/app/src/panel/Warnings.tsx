import { AWAY } from "@hikairn/engine";
import { askPhone, onPhone } from "../data/phone.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Field } from "../ui/field.tsx";
import { Slider } from "../ui/slider.tsx";
import { Steady } from "../ui/steady.tsx";
import { Switch } from "../ui/switch.tsx";

/** Closest and furthest limits, in meters. A phone is often wrong by less than the first. */
const [CLOSEST, FURTHEST] = [20, 200];

function set(away: number | null) {
  useStore.getState().tune({ away });
  // For a walk that is under way.
  askPhone({ type: "warn", away });
}

/** How far from the route the phone lets one go before it warns. */
export function Warnings() {
  const { t, format } = useI18n();
  const away = useStore((state) => state.away);
  if (!onPhone) return null;
  const { size } = format.measures.height;
  const step = format.measures.step * size;
  const max = Math.floor(FURTHEST / step) * step;
  return (
    <Field
      label={t.strayWarning}
      note={t.strayWarningUse}
      chosen={
        <>
          <Steady widest={[format.length(max)]}>{away ? format.length(away) : ""}</Steady>
          <Switch
            aria-label={t.strayWarning}
            checked={!!away}
            onCheckedChange={(on) => set(on ? AWAY : null)}
          />
        </>
      }
    >
      {away && (
        <Slider
          aria-label={t.strayWarning}
          aria-valuetext={format.length(away)}
          min={Math.ceil(CLOSEST / step) * step}
          max={max}
          step={step}
          value={[away]}
          onValueChange={([value]) => set(value)}
        />
      )}
    </Field>
  );
}
