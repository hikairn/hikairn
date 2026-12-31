import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { PanelHead } from "./PanelHead.tsx";

const setRoom = (accountRoom: HTMLElement | null) => void useStore.setState({ accountRoom });

/** The account of the user, which is drawn from where Clerk is. */
export function AccountPage() {
  const { t } = useI18n();
  return (
    <>
      <PanelHead title={t.myAccount} />
      <div ref={setRoom} className="peer p-edge empty:hidden" />
      <p className="hidden animate-in p-edge text-muted-foreground fade-in delay-1000 fill-mode-backwards peer-empty:block">
        {t.accountFailed}
      </p>
    </>
  );
}
