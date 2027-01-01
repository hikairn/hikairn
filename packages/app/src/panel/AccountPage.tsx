import { createPortal } from "react-dom";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Skeleton } from "../ui/skeleton.tsx";
import { PanelHead } from "./PanelHead.tsx";

const setRoom = (accountRoom: HTMLElement | null) => void useStore.setState({ accountRoom });

/** The account of the user, which is drawn from where Clerk is. */
export function AccountPage() {
  const { t } = useI18n();
  return (
    <>
      <PanelHead title={t.myAccount} />
      <div ref={setRoom} className="peer p-edge empty:hidden" />
      <div className="hidden p-edge peer-empty:block">
        <Skeleton className="h-24" />
      </div>
    </>
  );
}

/** Tells there that the account does not come. */
export function AccountFailed() {
  const { t } = useI18n();
  const room = useStore((state) => state.accountRoom);
  return room && createPortal(<p className="text-muted-foreground">{t.accountFailed}</p>, room);
}
