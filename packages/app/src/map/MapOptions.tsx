import { Map, Satellite, TreePine } from "lucide-react";
import { type ColourMode, inkOn, ramp, unknownColour } from "../colours.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Picker } from "../ui/picker.tsx";
import { Toggle } from "../ui/toggle.tsx";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group.tsx";

const SLOPES = ["<15%", "15-30%", "30-45%", ">45%"];

/** Keeps the same size whatever it explains, so that the bar never moves. */
function Legend({ colour }: { colour: ColourMode }) {
  const { t } = useI18n();
  const levels: Record<ColourMode, [label: string, meaning: string][]> = {
    grade: t.grades.slice(1).map((name, i) => [`T${i + 1}`, name]),
    exposure: t.exposures.map((name, i) => [`E${i}`, name]),
    slope: t.slopes.map((range, i) => [SLOPES[i], range]),
  };
  return (
    <ul className="flex h-6 w-72 overflow-hidden rounded-sm text-xs font-semibold">
      {levels[colour].map(([label, meaning], i) => (
        <li key={label} title={meaning} className="grid flex-1 place-items-center" style={{ background: ramp[i], color: inkOn(i) }}>{label}</li>
      ))}
      <li title={t.unknown} className="grid w-9 place-items-center text-white" style={{ background: unknownColour }}>?</li>
    </ul>
  );
}

/** Everything that changes how the map looks, in one place. */
export function MapOptions() {
  const { t } = useI18n();
  const { basemap, realistic, colour } = useStore();
  return (
    <div className="floating flex w-fit flex-wrap items-center gap-2 p-2">
      <ToggleGroup
        type="single" variant="outline" aria-label={t.basemap} value={basemap}
        onValueChange={(value) => value && useStore.setState({ basemap: value as typeof basemap })}
      >
        <ToggleGroupItem value="map" title={t.map}><Map /><span className="max-sm:sr-only">{t.map}</span></ToggleGroupItem>
        <ToggleGroupItem value="satellite" title={t.satellite}><Satellite /><span className="max-sm:sr-only">{t.satellite}</span></ToggleGroupItem>
      </ToggleGroup>
      <Toggle variant="outline" className="px-3" title={t.realisticMeaning} pressed={realistic} onPressedChange={(value) => useStore.setState({ realistic: value })}>
        <TreePine /><span className="max-sm:sr-only">{t.realistic}</span>
      </Toggle>
      <Picker
        className="w-32" label={t.colourBy} value={colour} onChange={(value: ColourMode) => useStore.setState({ colour: value })}
        options={(["grade", "exposure", "slope"] as const).map((value) => ({ value, label: t[value] }))}
      />
      <Legend colour={colour} />
    </div>
  );
}
