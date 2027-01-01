import { createContext, useContext } from "react";
import type { Strings } from "./languages/en.ts";
import { measuresOf, type Units } from "./units.ts";

export type { Strings };

/**
 * Languages of the app, the usual one first. Each has its own file, which is only loaded when it is
 * used.
 */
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

export const loadStrings = async (locale: Locale): Promise<Strings> =>
  (await languages[locale]()).default;

/** Address of a page of the site in a language, or of its map. The usual language has no folder. */
export const addressIn = (locale: Locale, page = "") =>
  (locale === locales[0] ? "/" : `/${locale}/`) + page;

/** Name of a language, as its speakers write it. */
export function nameOf(locale: Locale) {
  const name = new Intl.DisplayNames(locale, { type: "language" }).of(locale)!;
  return name[0].toLocaleUpperCase(locale) + name.slice(1);
}

export function formatter(locale: Locale, units: Units) {
  const measures = measuresOf(units);
  const number = (value: number, digits = 0, least = 0) =>
    value.toLocaleString(locale, {
      minimumFractionDigits: least,
      maximumFractionDigits: digits,
      signDisplay: "negative",
    });
  type Kind = "height" | "distance" | "speed" | "rain" | "snow";
  /** With as many decimals whatever the value, so that nothing moves when it changes. */
  const measure = (kind: Kind, value: number, digits = 0) =>
    `${number(value / measures[kind].size, digits, digits)} ${measures[kind].unit}`;
  const height = (meters: number) => measure("height", meters);
  return {
    number,
    measures,
    measure,
    height,
    /** Rounds what is short to a step, for it never to be nothing, and the rest to a tenth. */
    length: (meters: number) => {
      const step = measures.step * measures.height.size;
      return meters < measures.short
        ? height(meters && Math.max(1, Math.round(meters / step)) * step)
        : measure("distance", meters, 1);
    },
    /** A place along a way. */
    mark: (meters: number) =>
      `${measures.distance.unit} ${number(meters / measures.distance.size, 1, 1)}`,
    /** Rounded to 10 kcal, as it is an estimate. */
    energy: (kilocalories: number) => `≈ ${number(Math.round(kilocalories / 10) * 10)} kcal`,
    hours: (hours: number) => {
      const minutes = Math.round(hours * 12) * 5;
      return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
    },
    /** Hours, minutes and seconds, for what is under way. */
    clock: (seconds: number) =>
      [seconds / 3600, (seconds / 60) % 60, seconds % 60]
        .map((part, i) => String(Math.floor(part)).padStart(i && 2, "0"))
        .join(":"),
    percent: (share: number) => share.toLocaleString(locale, { style: "percent" }),
    /** A moment to the minute, by the clock of the device. */
    when: (time: number) =>
      new Date(time).toLocaleString(locale, {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      }),
    /** The day, month or year of a moment, by the clock of the device. */
    moment: (time: number, part: "day" | "month" | "year" | "all") =>
      new Date(time).toLocaleDateString(locale, {
        year: "numeric",
        ...(part === "month" && { month: "long" }),
        ...(part === "day" && { month: "short", day: "numeric" }),
      }),
    /** The same as short as it gets: a number, or the first letter of a month. */
    brief: (time: number, part: "day" | "month" | "year") =>
      new Date(time).toLocaleDateString(locale, {
        [part]: part === "month" ? "narrow" : "numeric",
      }),
    weekday: (date: string) =>
      new Date(`${date}T12:00`).toLocaleDateString(locale, { weekday: "short" }).replace(".", ""),
    whole: (date: string) =>
      new Date(`${date}T12:00`).toLocaleDateString(locale, {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    day: (date: string) =>
      new Date(`${date}T12:00`).toLocaleDateString(locale, { weekday: "long", day: "numeric" }),
  };
}

export const I18n = createContext<{
  locale: Locale;
  t: Strings;
  format: ReturnType<typeof formatter>;
} | null>(null);

export const useI18n = () => useContext(I18n)!;
