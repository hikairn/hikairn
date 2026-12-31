import { cn } from "cn";
import { Layers, Map, Satellite, Shapes } from "lucide-react";
import type { ComponentProps } from "react";
import { CLOSED, type ColorMode, INK, SLOPE_LIMITS } from "../colors.ts";
import { useI18n } from "../i18n.ts";
import { Swatch } from "../Level.tsx";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { Flyout } from "../ui/flyout.tsx";
import { Picker } from "../ui/picker.tsx";
import { MapLegend } from "./MapLegend.tsx";
import { palettes } from "./style/index.ts";

/** What each color of the trails means, with closed ways and the unknown last. */
function useLevels() {
  const { t, format } = useI18n();
  const color = useStore((state) => state.color);
  const levels: Record<ColorMode, [label: string, meaning: string][]> = {
    grade: t.grades.slice(1).map((name, i) => [`T${i + 1}`, name]),
    exposure: t.exposures.map((name, i) => [`E${i}`, name]),
    slope: t.slopes(SLOPE_LIMITS.map((limit) => format.number(100 * limit))).map((range, i) => [format.percent([0, ...SLOPE_LIMITS][i]), range]),
  };
  return [...levels[color].map(([label, meaning], step) => ({ step, label, meaning })), { step: CLOSED, label: "", meaning: t.closed }, { step: -1, label: "?", meaning: t.unknown }];
}

/** Closed ways, as the map draws them: a dashed line on pale ground. */
const ClosedSwatch = ({ className, ...props }: ComponentProps<"span">) => (
  <span className={cn("inline-flex h-6 min-w-8 items-center justify-center rounded-sm", className)} style={{ background: palettes.light.bare }} {...props}>
    <svg className="size-4" viewBox="0 0 16 16" aria-hidden="true"><path d="M0 8H16" stroke={INK} strokeWidth="2.5" strokeDasharray="4 2" /></svg>
  </span>
);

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
  const { basemap, color } = useParts("basemap", "color");
  return (
    <>
      <Choice
        small className="md:w-fit" label={t.basemap} value={basemap} onChange={(value) => useStore.setState({ basemap: value })}
        options={[["map", <><Map />{t.map}</>], ["satellite", <><Satellite />{t.satellite}</>]]}
      />
      <Picker
        small className="w-32 max-md:w-full" label={t.colorBy} value={color} onChange={(value: ColorMode) => useStore.setState({ color: value })}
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
      <div className="floating flex min-w-0 items-center gap-2 p-1.5 max-md:hidden">
        <Choices /><Legend />
        <Flyout label={t.legend} side="top" className="w-96" button={<Button variant="ghost" size="small"><Shapes />{t.legend}</Button>}><MapLegend /></Flyout>
      </div>
      <Flyout label={t.mapOptions} side="top" button={<Button variant="floating" className="min-w-0 shrink px-2! md:hidden"><Layers /><Legend /></Button>}>
        <Choices /><Meanings /><div className="border-t pt-4"><MapLegend /></div>
      </Flyout>
    </>
  );
}
