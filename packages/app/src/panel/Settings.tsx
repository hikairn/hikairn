import { Moon, Scale, Settings as Gear, Sun } from "lucide-react";
import { Suspense } from "react";
import { addressIn, type Locale, locales, nameOf, useI18n } from "../i18n.ts";
import { later } from "../loading.ts";
import { LEGAL } from "../site.ts";
import { useParts, useStore } from "../store.ts";
import { setTheme, type Theme, useTheme } from "../theme.ts";
import { buttonVariants } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { Field } from "../ui/field.tsx";
import { Flyout } from "../ui/flyout.tsx";
import { Input } from "../ui/input.tsx";
import { MapButton } from "../ui/map-popover.tsx";
import { Picker } from "../ui/picker.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { measuresOf, type Units } from "../units.ts";
import { AppField } from "./GetApp.tsx";
import { Pace } from "./Pace.tsx";
import { Warnings } from "./Warnings.tsx";

const Backup = later(async () => (await import("./Backup.tsx")).Backup);

/** Weights that can be given, in kilograms. */
const [LIGHTEST, HEAVIEST] = [30, 200];

/** Each language has its own page, which opens at the same place of the map. */
function openIn(locale: Locale) {
  localStorage.setItem("language", locale);
  location.assign(addressIn(locale) + location.hash);
}

/** All that the user chooses once, whatever the map shows. */
export function Settings() {
  const { locale, t } = useI18n();
  const { units, weight } = useParts("units", "weight");
  const theme = useTheme();
  const { unit, size } = measuresOf(units).weight;
  return (
    <Flyout label={t.settings} side="left" button={<MapButton icon={Gear} />}>
      <Field label={t.language}><Picker className="w-full" label={t.language} value={locale} onChange={openIn} options={locales.map((value) => ({ value, label: nameOf(value) }))} /></Field>
      <Field label={t.theme}>
        <Choice<Theme> label={t.theme} value={theme} onChange={setTheme} options={[["light", <><Sun />{t.light}</>], ["dark", <><Moon />{t.dark}</>]]} />
      </Field>
      <Field label={t.units}>
        <Choice<Units> label={t.units} value={units} onChange={(value) => useStore.setState({ units: value })} options={[["metric", t.metric], ["imperial", t.imperial]]} />
      </Field>
      <Pace />
      <Field
        label={t.weight} note={t.weightUse}
        chosen={(
          <>
            {/* As wide as its three digits. */}
            <Input
              key={units} type="number" inputMode="numeric" aria-label={`${t.weight}, ${unit}`} className="w-20 text-right text-foreground"
              min={Math.ceil(LIGHTEST / size)} max={Math.floor(HEAVIEST / size)} defaultValue={Math.round(weight / size)}
              onChange={({ target }) => { if (target.value && target.validity.valid) useStore.setState({ weight: target.valueAsNumber * size }); }}
            />
            {unit}
          </>
        )}
      />
      <Warnings />
      <Suspense fallback={<Skeleton className="h-32" />}><Backup /></Suspense>
      <AppField />
      <a href={addressIn(locale, LEGAL)} className={buttonVariants({ variant: "outline" })}><Scale />{t.legal}</a>
    </Flyout>
  );
}
