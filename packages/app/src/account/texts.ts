import type { ClerkProvider } from "@clerk/react";
import type { ComponentProps } from "react";
import type { Locale } from "../i18n.ts";

type LocalizationResource = NonNullable<ComponentProps<typeof ClerkProvider>["localization"]>;

/** What Clerk tells, in its window as when it refuses something. */
const texts = {
  en: () => import("@clerk/localizations/en-GB").then(({ enGB }) => enGB),
  fr: () => import("@clerk/localizations/fr-FR").then(({ frFR }) => frFR),
  de: () => import("@clerk/localizations/de-DE").then(({ deDE }) => deDE),
  it: () => import("@clerk/localizations/it-IT").then(({ itIT }) => itIT),
  es: () => import("@clerk/localizations/es-ES").then(({ esES }) => esES),
  nl: () => import("@clerk/localizations/nl-NL").then(({ nlNL }) => nlNL),
  pt: () => import("@clerk/localizations/pt-PT").then(({ ptPT }) => ptPT),
} satisfies Record<Locale, () => Promise<LocalizationResource>>;
const loaded = new Map<Locale, Promise<LocalizationResource>>();
export const textsOf = (locale: Locale) => {
  if (!loaded.has(locale)) loaded.set(locale, texts[locale]());
  return loaded.get(locale)!;
};
