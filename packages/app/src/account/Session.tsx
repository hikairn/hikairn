import { ClerkProvider, useAuth, useClerk, useUser } from "@clerk/react";
import { liveQuery } from "dexie";
import { use, useEffect } from "react";
import { createPortal } from "react-dom";
import { askPhone } from "../data/phone.ts";
import { syncPreferences } from "../data/preferences.ts";
import { gone, saved } from "../data/database.ts";
import { sync } from "../data/sync.ts";
import { addressIn, type Locale, locales, useI18n } from "../i18n.ts";
import { accountOf, changeAccount, forgetAccount, type State, useStore } from "../store.ts";
import { ask } from "./ask.ts";
import { ACCOUNTS } from "./key.ts";
import { look } from "./look.ts";
import { Manage } from "./Manage.tsx";
import { textsOf } from "./texts.ts";

/** Pause after a change before it is sent, then between two tries, in milliseconds. */
const [SOON, LATER] = [2000, 60_000];

/** Makes the preferences of this device and of the account the same, and tells what it knows. */
async function follow(locale: Locale) {
  const chosen = ({ units, weight, pace, away }: State) => ({ units, weight, pace, away });
  const { tuned, route } = useStore.getState();
  const here = chosen(useStore.getState());
  const language = localStorage.getItem("language") ?? undefined;
  const areUsual =
    !language && JSON.stringify(here) === JSON.stringify(chosen(useStore.getInitialState()));
  const me = await syncPreferences(ask, { ...here, language }, tuned, areUsual);
  // The user may have changed something meanwhile, which goes next.
  if (!me.preferences || useStore.getState().tuned !== tuned) return me;
  const { language: wanted, ...others } = me.preferences;
  useStore.setState({ ...others, tuned: me.tuned });
  if (others.away !== here.away) askPhone({ type: "warn", away: others.away });
  const next = locales.find((known) => known === wanted);
  if (next && next !== language) {
    localStorage.setItem("language", next);
    // Another language is another page, where a route being made would be lost.
    if (next !== locale && !route) location.assign(addressIn(next) + location.hash);
  }
  return me;
}

/** Opens the window to sign in, then keeps this device and the account the same. */
function Keeper() {
  const { isLoaded, userId } = useAuth();
  const { user } = useUser();
  const { openSignIn } = useClerk();
  const isAsked = useStore(({ account }) => account === "asked");
  const { locale } = useI18n();
  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const picture = user ? `${user.imageUrl}?width=120` : "";

  useEffect(() => {
    if (isLoaded && !userId && isAsked) openSignIn({ withSignUp: true });
    // The session may have ended elsewhere.
    if (isLoaded && !userId && !isAsked) forgetAccount();
  }, [isLoaded, userId, isAsked]);

  useEffect(() => {
    if (!userId || !email) return;
    const account = accountOf(useStore.getState());
    const isKnown = account?.id === userId;
    if (isKnown) changeAccount({ email, picture });
    // What the account has already wins over what this device was set to before.
    else
      useStore.setState({
        account: {
          id: userId,
          email,
          picture,
          version: 0,
          heart: false,
          handle: null,
          open: false,
          waiting: 0,
        },
        tuned: 0,
      });
  }, [userId, email, picture]);

  useEffect(() => {
    if (!userId) return;
    let [timer, isBusy, isLate]: [ReturnType<typeof setTimeout> | undefined, boolean, boolean] = [
      undefined,
      false,
      false,
    ];
    const run = async () => {
      const account = accountOf(useStore.getState());
      if (account?.id !== userId) return;
      if (isBusy) return void (isLate = true);
      isBusy = true;
      try {
        const { heart, handle, open, waiting, picture } = await follow(locale);
        changeAccount({ heart, handle, open, waiting });
        // The others see the picture as Clerk has it now.
        if (handle && picture !== account.picture)
          await ask("PUT", "/me/profile", { handle, open, picture: account.picture });
        changeAccount({ version: await sync(ask, account.version, heart) });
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
    const unfollow = useStore.subscribe((now, before) => {
      if (now.tuned > before.tuned) plan(SOON);
    });
    plan(0);
    document.addEventListener("visibilitychange", back);
    addEventListener("online", back);
    return () => {
      clearTimeout(timer);
      waiting.unsubscribe();
      unfollow();
      document.removeEventListener("visibilitychange", back);
      removeEventListener("online", back);
    };
  }, [userId]);
  return null;
}

/** The account of the user, which is only loaded once they want one. */
export function Session() {
  const { locale } = useI18n();
  const room = useStore((state) => state.accountRoom);
  return (
    <ClerkProvider
      publishableKey={ACCOUNTS}
      telemetry={false}
      localization={use(textsOf(locale))}
      appearance={look}
    >
      <Keeper />
      {room && createPortal(<Manage />, room)}
    </ClerkProvider>
  );
}
