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
      <div ref={setRoom} className="p-edge" />
    </>
  );
}
