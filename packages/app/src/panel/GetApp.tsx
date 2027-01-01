import type { VariantProps } from "class-variance-authority";
import { Download, X } from "lucide-react";
import { onPhone } from "../data/phone.ts";
import { useI18n } from "../i18n.ts";
import { Logo } from "../Logo.tsx";
import { APP_FILE } from "../site.ts";
import { useStore } from "../store.ts";
import { buttonVariants, IconButton } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";

/** Where the app is for each system, by the name that browsers give to it. */
const APPS = [{ system: "Android", address: APP_FILE }];
/** The one to offer here, unless the app is what shows the site. */
const app = onPhone ? undefined : APPS.find(({ system }) => navigator.userAgent.includes(system));
const forget = () => useStore.setState({ offersApp: false });

function DownloadApp(look: VariantProps<typeof buttonVariants>) {
  const { t } = useI18n();
  return (
    <a href={app?.address} download className={buttonVariants(look)} onClick={forget}>
      <Download />
      {t.getApp}
    </a>
  );
}

/** Offers the app once, when the credits are closed, which open first. It stays in the settings. */
export function useAppOffer() {
  const { t } = useI18n();
  const offers = useStore((state) => state.offersApp);
  if (!app || !offers) return null;
  return (
    <aside
      aria-label={t.app}
      className="floating flex max-w-md items-center gap-3 p-2 pl-3 group-has-[.maplibregl-compact-show]:hidden"
    >
      <Logo width={32} height={32} className="shrink-0" />
      <p className="flex-1 text-sm leading-snug">{t.appUse}</p>
      <DownloadApp />
      <IconButton label={t.close} onClick={forget}>
        <X />
      </IconButton>
    </aside>
  );
}

export function AppField() {
  const { t } = useI18n();
  return (
    app && (
      <Field label={t.app} note={`${t.appUse} ${t.appInstall}`}>
        <DownloadApp variant="outline" size="small" />
      </Field>
    )
  );
}
