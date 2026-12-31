import { cn } from "cn";
import { UserRound } from "lucide-react";
import { useState } from "react";
import { ask } from "../account/ask.ts";
import { useI18n } from "../i18n.ts";
import { type Account as Known, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";
import { Flyout } from "../ui/flyout.tsx";
import { MapButton } from "../ui/map-popover.tsx";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { Switch } from "../ui/switch.tsx";

/** The picture of the user, or a drawing while nobody is signed in or without a network. */
function Face({ className }: { className?: string }) {
  const account = useStore((state) => state.account);
  const picture = account && account !== "asked" ? account.picture : "";
  const [missing, setMissing] = useState("");
  if (!picture || picture === missing) return <UserRound className={className} />;
  return (
    <img
      src={picture}
      alt=""
      className={cn("rounded-full object-cover", className)}
      onError={() => setMissing(picture)}
    />
  );
}

/**
 * A button of its own over the others, for the account. The app does all the rest without one,
 * which lets the hikes of the user follow them.
 */
export function Account() {
  const { t } = useI18n();
  const account = useStore((state) => state.account);
  const known = account === "asked" ? null : account;
  return (
    <Flyout label={known ? t.account : t.signIn} side="left" button={<MapButton icon={Face} />}>
      {known ? <SignedIn account={known} /> : <SignedOut />}
    </Flyout>
  );
}

function SignedOut() {
  const { t } = useI18n();
  const signIn = () => {
    // The window may have been closed.
    if (useStore.getState().account) window.Clerk?.openSignIn({ withSignUp: true });
    else useStore.setState({ account: "asked" });
  };
  return (
    <>
      <p>{t.accountUse}</p>
      <PopoverClose asChild>
        <Button onClick={signIn}>{t.signIn}</Button>
      </PopoverClose>
    </>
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
      <div className="flex items-center gap-3">
        <Face className="size-10 shrink-0" />
        <span className="min-w-0 wrap-anywhere">{account.email}</span>
      </div>
      <div className="flex flex-wrap gap-2 *:flex-1">
        {/* Clerk has a window to change the picture, the address and so on. */}
        <PopoverClose asChild>
          <Button variant="outline" size="small" onClick={() => window.Clerk?.openUserProfile()}>
            {t.myProfile}
          </Button>
        </PopoverClose>
        <Button variant="outline" size="small" onClick={signOut}>
          {t.signOut}
        </Button>
      </div>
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
