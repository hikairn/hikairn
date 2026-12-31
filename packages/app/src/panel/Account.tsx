import { LogOut, UserRoundCog, UsersRound } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { accountOf, type Account as Known, forgetAccount, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Face } from "../ui/face.tsx";
import { Flyout } from "../ui/flyout.tsx";
import { MapButton } from "../ui/map-popover.tsx";
import { PopoverClose } from "../ui/popover.tsx";

const Mine = ({ className }: { className?: string }) => (
  <Face picture={useStore((state) => accountOf(state)?.picture) ?? ""} className={className} />
);

/**
 * A button of its own over the others, for the account. The app does all the rest without one,
 * which lets the hikes of the user follow them.
 */
export function Account() {
  const { t } = useI18n();
  const account = useStore(accountOf);
  return (
    <Flyout
      label={account ? t.account : t.signIn}
      side="left"
      button={<MapButton icon={Mine} on={!!account?.waiting} />}
    >
      {account ? <SignedIn account={account} /> : <SignedOut />}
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
  const go = (list: "friends" | "account") =>
    useStore.setState({ list, person: null, selection: null });
  const signOut = async () => {
    await window.Clerk?.signOut();
    forgetAccount();
  };
  return (
    <>
      <div className="flex items-center gap-3">
        <Mine className="size-10" />
        <span className="min-w-0 wrap-anywhere">
          {account.handle && <span className="block font-semibold">{account.handle}</span>}
          {account.email}
        </span>
      </div>
      <div className="-mx-2 grid">
        <PopoverClose asChild>
          <Button variant="ghost" size="row" onClick={() => go("friends")}>
            <UsersRound />
            {t.friends}
            {!!account.waiting && (
              <span className="caption ml-auto">{t.waiting(account.waiting)}</span>
            )}
          </Button>
        </PopoverClose>
        <PopoverClose asChild>
          <Button variant="ghost" size="row" onClick={() => go("account")}>
            <UserRoundCog />
            {t.myAccount}
          </Button>
        </PopoverClose>
        <Button variant="ghost" size="row" onClick={signOut}>
          <LogOut />
          {t.signOut}
        </Button>
      </div>
    </>
  );
}
