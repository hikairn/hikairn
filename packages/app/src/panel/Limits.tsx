import { SlidersHorizontal } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { useParts } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Picker } from "../ui/picker.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";

/** The hardest technique and exposure the user accepts, with what each level means. */
export function Limits() {
  const { t } = useI18n();
  const { limits, setLimits } = useParts("limits", "setLimits");
  const menu = (scale: "T" | "E", names: string[], first: number) => names.map((name, i) => ({
    value: String(first + i), label: <><Level scale={scale} level={first + i} />{name}</>,
  }));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="floating" aria-label={t.limits} title={t.limits}>
          <SlidersHorizontal className="max-sm:hidden" />
          <Level scale="T" level={limits.grade} /><Level scale="E" level={limits.exposure} />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="grid gap-4" aria-label={t.limits}>
        {([
          ["grade", t.maxGrade, menu("T", t.grades.slice(1), 1), t.gradeMeanings[limits.grade]],
          ["exposure", t.maxExposure, menu("E", t.exposures, 0), t.exposureMeanings[limits.exposure]],
        ] as const).map(([key, label, options, meaning]) => (
          <div key={key} className="grid gap-2">
            <span className="font-semibold">{label}</span>
            <Picker className="w-full" label={label} value={String(limits[key])} options={options} onChange={(value) => setLimits({ [key]: +value })} />
            <p className="text-muted-foreground">{meaning}</p>
          </div>
        ))}
        <p className="border-t pt-4 text-xs text-muted-foreground">{t.ratingLimits}</p>
      </PopoverContent>
    </Popover>
  );
}
