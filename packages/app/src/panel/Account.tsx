import { useState } from "react";
import { ask } from "../account/ask.ts";
import { useI18n } from "../i18n.ts";
import { type Account as Known, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { Switch } from "../ui/switch.tsx";

/** Lets the user sign in, for their hikes to follow them. The app does all the rest without it. */
export function Account() {
  const account = useStore((state) => state.account);
  const { t } = useI18n();
  if (account && account !== "asked") return <SignedIn account={account} />;
  const signIn = () => {
    // The window may have been closed.
    if (account) window.Clerk?.openSignIn({ withSignUp: true });
    else useStore.setState({ account: "asked" });
  };
  return (
    <Field
      label={t.account}
      note={t.accountUse}
      chosen={
        <Button size="small" onClick={signIn}>
          {t.signIn}
        </Button>
      }
    />
  );
}

function SignedIn({ account }: { account: Known }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  /** Does something that needs the server, or tells that it did not work. */
  const tryTo = async (work: () => Promise<void>) => {
    setFailed(false);
    await work().catch(() => setFailed(true));
  };
  const signOut = async () => {
    await window.Clerk?.signOut();
    useStore.setState({ account: null });
  };
  const sendHeart = (heart: boolean) => {
    if (heart && !confirm(t.heartAgree)) return;
    tryTo(async () => {
      await ask("PUT", "/me", { heart });
      const { saved } = await import("../data/database.ts");
      // All of them go again, with their heart rate or without it.
      await saved.toCollection().modify({ sent: false, changed: Date.now() });
      useStore.setState({ account: { ...account, heart } });
    });
  };
  const leave = () =>
    tryTo(async () => {
      await ask("DELETE", "/me");
      await window.Clerk?.user?.delete();
      useStore.setState({ account: null });
    });
  return (
    <>
      <Field
        label={t.account}
        note={account.email}
        chosen={
          <Button variant="outline" size="small" onClick={signOut}>
            {t.signOut}
          </Button>
        }
      />
      <Field
        label={t.sendHeart}
        note={t.sendHeartUse}
        chosen={
          <Switch aria-label={t.sendHeart} checked={account.heart} onCheckedChange={sendHeart} />
        }
      />
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="link" className="min-h-0 justify-self-start p-0">
            {t.leave}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="grid w-72 gap-3">
          <p>{t.leaveUse}</p>
          <Button onClick={leave}>{t.leave}</Button>
        </PopoverContent>
      </Popover>
      <p role="status" className="caption empty:hidden">
        {failed && t.accountFailed}
      </p>
    </>
  );
}
