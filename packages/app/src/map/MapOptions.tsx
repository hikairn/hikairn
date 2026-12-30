import { Layers, Map, Satellite } from "lucide-react";
import type { ComponentProps } from "react";
import { CLOSED, type ColourMode, SLOPE_LIMITS } from "../colours.ts";
import { useI18n } from "../i18n.ts";
import { ClosedSwatch, Swatch } from "../Level.tsx";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { Flyout } from "../ui/flyout.tsx";
import { Picker } from "../ui/picker.tsx";

/** What each colour of the trails means, with closed ways and the unknown last. */
function useLevels() {
  const { t, format } = useI18n();
  const colour = useStore((state) => state.colour);
  const levels: Record<ColourMode, [label: string, meaning: string][]> = {
    grade: t.grades.slice(1).map((name, i) => [`T${i + 1}`, name]),
    exposure: t.exposures.map((name, i) => [`E${i}`, name]),
    slope: t.slopes.map((range, i) => [format.percent([0, ...SLOPE_LIMITS][i]), range]),
  };
  return [...levels[colour].map(([label, meaning], step) => ({ step, label, meaning })), { step: CLOSED, label: "", meaning: t.closed }, { step: -1, label: "?", meaning: t.unknown }];
}

const Step = (props: ComponentProps<typeof Swatch>) => (props.step === CLOSED ? <ClosedSwatch title={props.title} className={props.className} /> : <Swatch {...props} />);

/** Keeps the same size whatever it explains, so that nothing around it moves. */
function Legend() {
  return (
    <span className="flex w-44 min-w-0 overflow-hidden rounded-sm md:w-64">
      {useLevels().map(({ label, meaning, step }) => <Step key={step} step={step} title={meaning} className="min-w-0 flex-1 rounded-none px-0">{label}</Step>)}
    </span>
  );
}

function Meanings() {
  return (
    <ul className="grid gap-2">
      {useLevels().map(({ label, meaning, step }) => (
        <li key={step} className="flex items-center gap-2"><Step step={step} className="w-12">{label}</Step><span className="first-letter:uppercase">{meaning}</span></li>
      ))}
    </ul>
  );
}

function Choices() {
  const { t } = useI18n();
  const { basemap, colour } = useParts("basemap", "colour");
  return (
    <>
      <Choice
        small className="md:w-fit" label={t.basemap} value={basemap} onChange={(value) => useStore.setState({ basemap: value })}
        options={[["map", <><Map />{t.map}</>], ["satellite", <><Satellite />{t.satellite}</>]]}
      />
      <Picker
        size="sm" className="w-32 max-md:w-full" label={t.colourBy} value={colour} onChange={(value: ColourMode) => useStore.setState({ colour: value })}
        options={(["grade", "exposure", "slope"] as const).map((value) => ({ value, label: t[value] }))}
      />
    </>
  );
}

/** Everything that changes how the map looks. A bar on wide screens, and on phones its legend, which opens the rest. */
export function MapOptions() {
  const { t } = useI18n();
  return (
    <>
      <div className="floating flex min-w-0 items-center gap-2 p-1.5 max-md:hidden"><Choices /><Legend /></div>
      <Flyout label={t.mapOptions} side="top" button={<Button variant="floating" className="min-w-0 shrink px-2! md:hidden"><Layers /><Legend /></Button>}>
        <Choices /><Meanings />
      </Flyout>
    </>
  );
}
