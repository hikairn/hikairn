import { SlidersHorizontal } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { EVERYTHING, useParts } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { Slider } from "../ui/slider.tsx";

const scales = [["grade", "T"], ["exposure", "E"]] as const;

/** The easiest and hardest technique and exposure that the user wants, with what the hardest one means. */
export function Limits() {
  const { t } = useI18n();
  const { range, setRange } = useParts("range", "setRange");
  const meanings = { grade: t.gradeMeanings, exposure: t.exposureMeanings };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="floating" className="max-md:px-2!" aria-label={t.limits} title={t.limits}>
          <SlidersHorizontal className="max-md:hidden" />
          {scales.map(([key, scale]) => (
            <span key={key} className="flex items-center gap-0.5"><Level scale={scale} level={range[key][0]} /><span className="max-md:hidden">–</span><Level scale={scale} level={range[key][1]} /></span>
          ))}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="grid gap-6" aria-label={t.limits}>
        {scales.map(([key, scale]) => {
          const [first, last] = EVERYTHING[key];
          const [least, most] = range[key];
          return (
            <div key={key} className="grid gap-2">
              <span className="font-semibold">{t[key]}</span>
              <Slider
                aria-label={t[key]} min={first} max={last} step={1} value={[least, most]}
                onValueChange={([from, to]) => setRange({ [key]: [from, to] })}
              />
              <div className="flex justify-between">
                {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((level) => (
                  <span key={level} className={level < least || level > most ? "opacity-30" : undefined}><Level scale={scale} level={level} /></span>
                ))}
              </div>
              <p className="mt-1 text-muted-foreground">{meanings[key][most]}</p>
            </div>
          );
        })}
        <p className="border-t pt-5 text-xs text-muted-foreground">{t.ratingLimits}</p>
      </PopoverContent>
    </Popover>
  );
}
