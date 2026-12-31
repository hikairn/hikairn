import { ClerkProvider, useAuth, useClerk, useUser } from "@clerk/react";
import { liveQuery } from "dexie";
import { use, useEffect } from "react";
import { onPhone } from "../data/phone.ts";
import { gone, saved } from "../data/database.ts";
import { sync } from "../data/sync.ts";
import { type Locale, useI18n } from "../i18n.ts";
import { type Account, useStore } from "../store.ts";
import { ask } from "./ask.ts";
import { ACCOUNTS } from "./key.ts";

/** Texts of the windows of Clerk. */
const texts = {
  en: () => import("@clerk/localizations/en-GB").then(({ enGB }) => enGB),
  fr: () => import("@clerk/localizations/fr-FR").then(({ frFR }) => frFR),
  de: () => import("@clerk/localizations/de-DE").then(({ deDE }) => deDE),
  it: () => import("@clerk/localizations/it-IT").then(({ itIT }) => itIT),
  es: () => import("@clerk/localizations/es-ES").then(({ esES }) => esES),
  nl: () => import("@clerk/localizations/nl-NL").then(({ nlNL }) => nlNL),
  pt: () => import("@clerk/localizations/pt-PT").then(({ ptPT }) => ptPT),
} satisfies Record<Locale, () => Promise<object>>;
const loaded = new Map<Locale, ReturnType<(typeof texts)[Locale]>>();
const textsOf = (locale: Locale) => {
  if (!loaded.has(locale)) loaded.set(locale, texts[locale]());
  return loaded.get(locale)!;
};

/** The same look as the rest of the app, in both themes. */
const variables = {
  colorPrimary: "var(--primary)",
  colorPrimaryForeground: "var(--primary-foreground)",
  colorBackground: "var(--background)",
  colorForeground: "var(--foreground)",
  colorMutedForeground: "var(--muted-foreground)",
  colorInput: "var(--background)",
  colorInputForeground: "var(--foreground)",
  colorNeutral: "var(--foreground)",
  borderRadius: "var(--radius)",
  fontFamily: "inherit",
};
/** Google refuses to open in a page that an app shows. */
const elements = onPhone ? { socialButtons: "hidden", dividerRow: "hidden" } : {};

/** Pause after a change before it is sent, then between two tries, in milliseconds. */
const [SOON, LATER] = [2000, 60_000];

const change = (about: Partial<Account>) => {
  const { account } = useStore.getState();
  if (account && account !== "asked") useStore.setState({ account: { ...account, ...about } });
};

/** Opens the window to sign in, then keeps the hikes of this device and of the account the same. */
function Keeper() {
  const { isLoaded, userId } = useAuth();
  const { user } = useUser();
  const { openSignIn } = useClerk();
  const isAsked = useStore(({ account }) => account === "asked");
  const heart = useStore(({ account }) => account !== "asked" && !!account?.heart);
  const email = user?.primaryEmailAddress?.emailAddress ?? "";

  useEffect(() => {
    if (isLoaded && !userId && isAsked) openSignIn({ withSignUp: true });
    // The session may have ended elsewhere.
    if (isLoaded && !userId && !isAsked) useStore.setState({ account: null });
  }, [isLoaded, userId, isAsked]);

  useEffect(() => {
    if (!userId || !email) return;
    const { account } = useStore.getState();
    const isKnown = account && account !== "asked" && account.id === userId;
    if (!isKnown) useStore.setState({ account: { id: userId, email, version: 0, heart: false } });
  }, [userId, email]);

  useEffect(() => {
    if (!userId) return;
    let [timer, isBusy, isLate]: [ReturnType<typeof setTimeout> | undefined, boolean, boolean] = [
      undefined,
      false,
      false,
    ];
    const run = async () => {
      const { account } = useStore.getState();
      if (!account || account === "asked" || account.id !== userId) return;
      if (isBusy) return void (isLate = true);
      isBusy = true;
      try {
        change({ version: await sync(ask, account.version, account.heart) });
      } catch {
        // Without a network, or when the server does not answer, all stays here and goes later.
        plan(LATER);
      }
      isBusy = false;
      if (isLate) plan(SOON);
      isLate = false;
    };
    const plan = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(run, delay);
    };
    const back = () => {
      if (!document.hidden) plan(0);
    };
    // Tells when something waits to be sent.
    const waiting = liveQuery(
      async () => (await saved.filter(({ sent }) => !sent).count()) + (await gone.count()),
    ).subscribe((count) => {
      if (count) plan(SOON);
    });
    plan(0);
    document.addEventListener("visibilitychange", back);
    addEventListener("online", back);
    return () => {
      clearTimeout(timer);
      waiting.unsubscribe();
      document.removeEventListener("visibilitychange", back);
      removeEventListener("online", back);
    };
  }, [userId, heart]);
  return null;
}

/** The account of the user, which is only loaded once they want one. */
export function Session() {
  const { locale } = useI18n();
  return (
    <ClerkProvider
      publishableKey={ACCOUNTS}
      telemetry={false}
      localization={use(textsOf(locale))}
      appearance={{ variables, elements }}
    >
      <Keeper />
    </ClerkProvider>
  );
}
