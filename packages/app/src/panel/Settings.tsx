import { Settings as Gear, Monitor, Moon, Sun } from "lucide-react";
import { Suspense } from "react";
import { addressIn, type Locale, locales, nameOf, useI18n } from "../i18n.ts";
import { later } from "../loading.ts";
import { LEGAL } from "../site.ts";
import { useParts, useStore } from "../store.ts";
import { chooseTheme, type ThemeChoice, useThemeChoice } from "../theme.ts";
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
  useStore.getState().tune({});
  location.assign(addressIn(locale) + location.hash);
}

/** All that the user chooses once, whatever the map shows. */
export function Settings() {
  const { locale, t } = useI18n();
  const { units, weight } = useParts("units", "weight");
  const theme = useThemeChoice();
  const { unit, size } = measuresOf(units).weight;
  return (
    <Flyout label={t.settings} beside button={<MapButton icon={Gear} />}>
      <Field
        label={t.language}
        chosen={
          <Picker
            small
            label={t.language}
            value={locale}
            onChange={openIn}
            options={locales.map((value) => ({ value, label: nameOf(value) }))}
          />
        }
      />
      <Field
        label={t.theme}
        chosen={
          <Choice<ThemeChoice>
            small
            label={t.theme}
            value={theme}
            onChange={chooseTheme}
            options={[
              ["system", <Monitor key="system" />, t.system],
              ["light", <Sun key="light" />, t.light],
              ["dark", <Moon key="dark" />, t.dark],
            ]}
          />
        }
      />
      <Field
        label={t.units}
        chosen={
          <Choice<Units>
            small
            label={t.units}
            value={units}
            onChange={(value) => useStore.getState().tune({ units: value })}
            options={[
              ["metric", t.metric],
              ["imperial", t.imperial],
            ]}
          />
        }
      />
      <Pace />
      <Field
        label={t.weight}
        note={t.weightUse}
        chosen={
          <>
            {/* As wide as its three digits. */}
            <Input
              key={units}
              type="number"
              inputMode="numeric"
              aria-label={`${t.weight}, ${unit}`}
              className="h-(--small) w-16 text-right text-foreground"
              min={Math.ceil(LIGHTEST / size)}
              max={Math.floor(HEAVIEST / size)}
              defaultValue={Math.round(weight / size)}
              onChange={({ target }) => {
                if (target.value && target.validity.valid)
                  useStore.getState().tune({ weight: target.valueAsNumber * size });
              }}
            />
            {unit}
          </>
        }
      />
      <Warnings />
      <Suspense fallback={<Skeleton className="h-20" />}>
        <Backup />
      </Suspense>
      <AppField />
      <p className="caption">
        <a href={addressIn(locale, LEGAL)}>{t.legal}</a>
      </p>
    </Flyout>
  );
}
