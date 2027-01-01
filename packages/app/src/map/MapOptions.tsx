import { cn } from "cn";
import { Layers, Map, Satellite } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { CLOSED, type ColorMode, INK, nameOfStep, SLOPE_LIMITS } from "../colors.ts";
import { useI18n } from "../i18n.ts";
import { Swatch } from "../Level.tsx";
import { useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { Flyout } from "../ui/flyout.tsx";
import { Picker } from "../ui/picker.tsx";
import { LEFT_OUT, LegendRow } from "./LegendRow.tsx";
import { MapLegend } from "./MapLegend.tsx";
import { palettes } from "./style/index.ts";

/** What each color of the trails means, with closed ways and the unknown last. */
function useLevels() {
  const { t, format } = useI18n();
  const color = useStore((state) => state.color);
  const levels: Record<ColorMode, [label: string, meaning: string][]> = {
    grade: t.grades.slice(1).map((name, i) => [`T${i + 1}`, name]),
    exposure: t.exposures.map((name, i) => [`E${i}`, name]),
    slope: t
      .slopes(SLOPE_LIMITS.map((limit) => format.number(100 * limit)))
      .map((range, i) => [format.percent([0, ...SLOPE_LIMITS][i]), range]),
  };
  const steps = [
    ...levels[color].map(([label, meaning], step) => ({ step, label, meaning })),
    { step: CLOSED, label: "", meaning: t.closed },
    { step: -1, label: "?", meaning: t.unknown },
  ];
  return steps.map((step) => ({ ...step, name: nameOfStep(color, step.step) }));
}

/** Closed ways, as the map draws them: a dashed line on pale ground. */
const ClosedSwatch = ({ className, ...props }: ComponentProps<"span">) => (
  <span
    className={cn("inline-flex h-6 min-w-12 items-center justify-center rounded-sm", className)}
    style={{ background: palettes.light.bare }}
    {...props}
  >
    <svg className="size-4" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M0 8H16" stroke={INK} strokeWidth="2.5" strokeDasharray="4 2" />
    </svg>
  </span>
);

const Step = (props: ComponentProps<typeof Swatch>) =>
  props.step === CLOSED ? (
    <ClosedSwatch title={props.title} className={props.className} />
  ) : (
    <Swatch {...props} />
  );

/** Keeps the same size whatever it explains, so that nothing around it moves. */
function Levels() {
  const hidden = useStore((state) => state.hidden);
  return (
    <span className="flex w-full min-w-0 overflow-hidden rounded-sm md:w-64">
      {useLevels().map(({ label, meaning, step, name }) => (
        <Step
          key={step}
          step={step}
          title={meaning}
          className={cn("min-w-0 flex-1 rounded-none px-0", hidden.includes(name) && LEFT_OUT)}
        >
          {label}
        </Step>
      ))}
    </span>
  );
}

function Meanings() {
  return (
    <ul className="-mx-2 text-xs">
      {useLevels().map(({ label, meaning, step, name }) => (
        <LegendRow key={step} names={[name]} className="h-7.5">
          <Step step={step}>{label}</Step>
          <span className="first-letter:uppercase">{meaning}</span>
        </LegendRow>
      ))}
    </ul>
  );
}

function Basemap({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <Choice
      small
      className={className}
      label={t.basemap}
      value={useStore((state) => state.basemap)}
      onChange={(basemap) => useStore.setState({ basemap })}
      options={[
        [
          "map",
          <>
            <Map />
            {t.map}
          </>,
        ],
        [
          "satellite",
          <>
            <Satellite />
            {t.satellite}
          </>,
        ],
      ]}
    />
  );
}

function ColorBy() {
  const { t } = useI18n();
  return (
    <Picker
      small
      className="w-28 shrink-0 md:w-32"
      side="top"
      label={t.colorBy}
      value={useStore((state) => state.color)}
      onChange={(color: ColorMode) => useStore.setState({ color })}
      options={(["grade", "exposure", "slope"] as const).map((value) => ({
        value,
        label: t[value],
      }))}
    />
  );
}

/** One half at a time, as both would fill the screen of a phone. */
function Legend() {
  const { t } = useI18n();
  const [part, setPart] = useState<keyof typeof t.legendParts>("trails");
  return (
    <>
      <Choice
        small
        label={t.legend}
        value={part}
        onChange={setPart}
        options={[
          ["trails", t.legendParts.trails],
          ["signs", t.legendParts.signs],
        ]}
      />
      {part === "signs" ? <MapLegend /> : <Meanings />}
    </>
  );
}

/**
 * Everything that changes how the map looks. The colors of the trails open what they and the signs
 * mean and, on phones, the background.
 */
export function MapOptions() {
  const { t } = useI18n();
  return (
    <div className="floating flex min-w-0 items-center gap-1 p-1">
      <Basemap className="w-fit max-md:hidden" />
      <ColorBy />
      <Flyout
        label={t.mapOptions}
        side="top"
        button={
          <Button variant="ghost" size="small" className="min-w-0 shrink gap-2 px-1 max-md:flex-1">
            <Layers />
            <Levels />
          </Button>
        }
      >
        <Basemap className="md:hidden" />
        <Legend />
      </Flyout>
    </div>
  );
}
