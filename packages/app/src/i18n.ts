import { createContext, useContext } from "react";
import type { Strings } from "./languages/en.ts";

export type { Strings };

/** Languages of the app, the usual one first. Each has its own file, which is only loaded when it is used. */
const languages = {
  en: () => import("./languages/en.ts"),
  fr: () => import("./languages/fr.ts"),
  de: () => import("./languages/de.ts"),
  it: () => import("./languages/it.ts"),
  es: () => import("./languages/es.ts"),
  nl: () => import("./languages/nl.ts"),
  pt: () => import("./languages/pt.ts"),
} satisfies Record<string, () => Promise<{ default: Strings }>>;

export type Locale = keyof typeof languages;
export const locales = Object.keys(languages) as Locale[];

export const loadStrings = async (locale: Locale): Promise<Strings> => (await languages[locale]()).default;

/** Name of a language, as its speakers write it. */
export function nameOf(locale: Locale) {
  const name = new Intl.DisplayNames(locale, { type: "language" }).of(locale)!;
  return name[0].toLocaleUpperCase(locale) + name.slice(1);
}

export function formatter(locale: Locale) {
  const number = (value: number, digits = 0) => value.toLocaleString(locale, { maximumFractionDigits: digits, signDisplay: "negative" });
  return {
    number,
    metres: (value: number) => `${number(value)} m`,
    /** Rounds to 10 m, or to 0.1 km from one kilometre. */
    length: (metres: number) => (metres < 995 ? `${number(Math.max(10, Math.round(metres / 10) * 10))} m` : `${number(metres / 1000, 1)} km`),
    kilometre: (metres: number) => `km ${number(metres / 1000, 1)}`,
    /** Rounded to 10 kcal, as it is an estimate. */
    energy: (kilocalories: number) => `${number(Math.round(kilocalories / 10) * 10)} kcal`,
    hours: (hours: number) => {
      const minutes = Math.round(hours * 12) * 5;
      return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
    },
    /** Hours, minutes and seconds, for what is under way. */
    clock: (seconds: number) => [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((part, i) => String(Math.floor(part)).padStart(i && 2, "0")).join(":"),
    percent: (share: number) => share.toLocaleString(locale, { style: "percent" }),
    date: (date: string) => new Date(`${date}T12:00`).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }),
    weekday: (date: string) => new Date(`${date}T12:00`).toLocaleDateString(locale, { weekday: "short" }).replace(".", ""),
    day: (date: string) => new Date(`${date}T12:00`).toLocaleDateString(locale, { weekday: "long", day: "numeric" }),
  };
}

export const I18n = createContext<{ locale: Locale; t: Strings; format: ReturnType<typeof formatter> } | null>(null);

export const useI18n = () => useContext(I18n)!;
