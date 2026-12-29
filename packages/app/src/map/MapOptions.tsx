import { Layers, Map, Satellite } from "lucide-react";
import { type ColourMode, SLOPE_LIMITS } from "../colours.ts";
import { useI18n } from "../i18n.ts";
import { Swatch } from "../Level.tsx";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Picker } from "../ui/picker.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group.tsx";

/** What each colour of the trails means, with the unknown one last. */
function useLevels() {
  const { t, format } = useI18n();
  const colour = useStore((state) => state.colour);
  const levels: Record<ColourMode, [label: string, meaning: string][]> = {
    grade: t.grades.slice(1).map((name, i) => [`T${i + 1}`, name]),
    exposure: t.exposures.map((name, i) => [`E${i}`, name]),
    slope: t.slopes.map((range, i) => [format.percent([0, ...SLOPE_LIMITS][i]), range]),
  };
  return [...levels[colour].map(([label, meaning], step) => ({ step, label, meaning })), { step: -1, label: "?", meaning: t.unknown }];
}

/** Keeps the same size whatever it explains, so that nothing around it moves. */
function Legend() {
  return (
    <span className="flex w-40 overflow-hidden rounded-sm md:w-64">
      {useLevels().map(({ label, meaning, step }) => <Swatch key={label} step={step} title={meaning} className="min-w-0 flex-1 rounded-none px-0">{label}</Swatch>)}
    </span>
  );
}

function Meanings() {
  return (
    <ul className="grid gap-1.5">
      {useLevels().map(({ label, meaning, step }) => (
        <li key={label} className="flex items-center gap-2"><Swatch step={step} className="w-12">{label}</Swatch><span className="first-letter:uppercase">{meaning}</span></li>
      ))}
    </ul>
  );
}

function Choices() {
  const { t } = useI18n();
  const { basemap, colour } = useParts("basemap", "colour");
  return (
    <>
      <ToggleGroup
        type="single" outline small className="max-md:w-full" aria-label={t.basemap} value={basemap}
        onValueChange={(value) => value && useStore.setState({ basemap: value as typeof basemap })}
      >
        <ToggleGroupItem value="map" className="flex-1"><Map />{t.map}</ToggleGroupItem>
        <ToggleGroupItem value="satellite" className="flex-1"><Satellite />{t.satellite}</ToggleGroupItem>
      </ToggleGroup>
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
      <div className="floating flex w-fit items-center gap-2 p-1.5 max-md:hidden"><Choices /><Legend /></div>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="floating" className="w-fit px-2! md:hidden" aria-label={t.mapOptions} title={t.mapOptions}><Layers /><Legend /></Button>
        </PopoverTrigger>
        <PopoverContent side="top" className="grid w-72 gap-3" aria-label={t.mapOptions}><Choices /><Meanings /></PopoverContent>
      </Popover>
    </>
  );
}
