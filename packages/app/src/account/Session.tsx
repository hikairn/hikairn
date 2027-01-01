import {
  ClerkFailed,
  ClerkLoaded,
  ClerkLoading,
  ClerkProvider,
  useAuth,
  useUser,
} from "@clerk/react";
import { liveQuery } from "dexie";
import { use, useEffect } from "react";
import { createPortal } from "react-dom";
import { askPhone, onPhone } from "../data/phone.ts";
import { syncPreferences } from "../data/preferences.ts";
import { countWaiting, sync } from "../data/sync.ts";
import { addressIn, type Locale, locales, useI18n } from "../i18n.ts";
import { Busy, during } from "../loading.ts";
import { AccountFailed } from "../panel/AccountPage.tsx";
import { accountOf, changeAccount, forgetAccount, type State, useStore } from "../store.ts";
import { ask } from "./ask.ts";
import { openSignIn } from "./clerk.ts";
import { signInByPhone } from "./google.ts";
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
  const isAsked = useStore(({ account }) => account === "asked");
  const { locale } = useI18n();
  const name = user?.fullName ?? "";
  // Without a picture of the user, Clerk gives one of its own, in its colors.
  const picture = user?.hasImage ? `${user.imageUrl}?width=120` : "";

  useEffect(() => {
    if (isLoaded && !userId && isAsked) openSignIn();
    // The session may have ended elsewhere.
    if (isLoaded && !userId && !isAsked) forgetAccount();
  }, [isLoaded, userId, isAsked]);

  useEffect(() => {
    if (!onPhone) return;
    document.addEventListener("click", signInByPhone, true);
    return () => document.removeEventListener("click", signInByPhone, true);
  }, []);

  useEffect(() => {
    if (!user) return;
    const account = accountOf(useStore.getState());
    const isKnown = account?.id === user.id;
    if (isKnown) changeAccount({ name, picture });
    // What the account has already wins over what this device was set to before.
    else
      useStore.setState({
        account: { id: user.id, name, picture, version: 0 },
        tuned: 0,
      });
  }, [user?.id, name, picture]);

  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** Ends with what runs already, as two at once would send the same hikes. */
    let last = Promise.resolve();
    let isFirst = true;
    const run = async () => {
      const account = accountOf(useStore.getState());
      if (account?.id !== userId) return;
      try {
        const work = follow(locale).then(() => sync(ask, userId, account.version));
        // The user waits for the hikes of an account that is new here. The rest goes by itself.
        const isAwaited = isFirst && !account.version;
        isFirst = false;
        changeAccount({ version: await (isAwaited ? during(work) : work) });
      } catch {
        // Without a network, or when the server does not answer, all stays here and goes later.
        plan(LATER);
      }
    };
    const plan = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => (last = last.then(run)), delay);
    };
    const back = () => {
      if (!document.hidden) plan(0);
    };
    // Tells when something waits to be sent.
    const waiting = liveQuery(() => countWaiting(userId)).subscribe((count) => {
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

/** Clerk would go back to the first page, and lose the map, each time that someone signs in. */
const stay = async () => {};

/** The account of the user, which is only loaded once they want one. */
export function Session() {
  const { locale } = useI18n();
  const room = useStore((state) => state.accountRoom);
  return (
    <ClerkProvider
      publishableKey={import.meta.env.PUBLIC_CLERK_KEY}
      telemetry={false}
      routerPush={stay}
      routerReplace={stay}
      localization={use(textsOf(locale))}
      appearance={look}
    >
      <Keeper />
      <ClerkLoading>
        <Busy />
      </ClerkLoading>
      <ClerkLoaded>{room && createPortal(<Manage />, room)}</ClerkLoaded>
      <ClerkFailed>
        <AccountFailed />
      </ClerkFailed>
    </ClerkProvider>
  );
}
