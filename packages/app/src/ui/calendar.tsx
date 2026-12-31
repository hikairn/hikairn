import { cn } from "cn";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { use } from "react";
import {
  type DateLib,
  DayPicker,
  type DayPickerLocale,
  type DropdownProps,
} from "react-day-picker";
import { once } from "../data/memory.ts";
import type { Locale } from "../i18n.ts";
import { buttonVariants } from "./button.tsx";
import { Picker } from "./picker.tsx";

/** Names of days and months, and the day that starts a week. */
const texts = {
  en: () => import("react-day-picker/locale/en-US").then(({ enUS }) => enUS),
  fr: () => import("react-day-picker/locale/fr").then(({ fr }) => fr),
  de: () => import("react-day-picker/locale/de").then(({ de }) => de),
  it: () => import("react-day-picker/locale/it").then(({ it }) => it),
  es: () => import("react-day-picker/locale/es").then(({ es }) => es),
  nl: () => import("react-day-picker/locale/nl").then(({ nl }) => nl),
  pt: () => import("react-day-picker/locale/pt").then(({ pt }) => pt),
} satisfies Record<Locale, () => Promise<DayPickerLocale>>;
const textsOf = once((locale: Locale): Promise<DayPickerLocale> => texts[locale]());

/** Years to choose from on each side of the present one. */
const YEARS = 5;
const ARROWS = { left: ChevronLeft, right: ChevronRight, up: ChevronDown, down: ChevronDown };

/** The month or the year, chosen in the menu of the app. */
const Menu = ({ options = [], value, onChange, "aria-label": label = "" }: DropdownProps) => (
  <Picker
    small
    label={label}
    value={String(value)}
    options={options.map(({ value, label }) => ({ value: String(value), label }))}
    onChange={(value) =>
      onChange?.({ target: { value } } as Parameters<NonNullable<typeof onChange>>[0])
    }
  />
);

const ARROW = cn(buttonVariants({ variant: "ghost" }), "h-(--small) min-h-0 px-2!");
const toDate = (day: string) => new Date(`${day}T12:00`);

/** Chooses a day, such as 2026-12-31, in a month at a time. */
export function Calendar({
  locale,
  day,
  onChange,
}: {
  locale: Locale;
  day: string;
  onChange: (day: string) => void;
}) {
  const year = new Date().getFullYear();
  return (
    <DayPicker
      mode="single"
      required
      locale={use(textsOf(locale))}
      captionLayout="dropdown"
      startMonth={new Date(year - YEARS, 0)}
      endMonth={new Date(year + YEARS, 11)}
      selected={toDate(day)}
      defaultMonth={toDate(day)}
      onSelect={(date) => onChange(date.toLocaleDateString("sv"))}
      showOutsideDays
      fixedWeeks
      formatters={{
        formatMonthDropdown: (month: Date, lib?: DateLib) => lib!.format(month, "LLL"),
      }}
      components={{
        Dropdown: Menu,
        Chevron: ({ orientation = "left" }) => {
          const Arrow = ARROWS[orientation];
          return <Arrow />;
        },
      }}
      classNames={{
        months: "relative",
        nav: "absolute inset-x-0 top-0 flex justify-between",
        button_previous: ARROW,
        button_next: ARROW,
        month_caption: "mb-3 flex justify-center",
        dropdowns: "flex gap-1",
        month_grid: "w-full table-fixed",
        weekday: "pb-1 caption font-normal first-letter:uppercase",
        day: "p-0 text-center",
        day_button:
          "h-(--small) w-full rounded-md tabular-nums hover:bg-muted focus-ring focus-visible:ring-inset",
        today: "font-semibold underline underline-offset-4",
        outside: "text-muted-foreground/60",
        selected: "[&>button]:bg-primary! [&>button]:text-primary-foreground",
      }}
    />
  );
}
