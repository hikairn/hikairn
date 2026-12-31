import type { VariantProps } from "class-variance-authority";
import { Download, X } from "lucide-react";
import { onPhone } from "../data/phone.ts";
import { useI18n } from "../i18n.ts";
import { Logo } from "../Logo.tsx";
import { APP_FILE } from "../site.ts";
import { useStore } from "../store.ts";
import { buttonVariants, IconButton } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";

/** Whether the app can be installed here, and is not what shows the site. */
const canInstall = !onPhone && navigator.userAgent.includes("Android");
const forget = () => useStore.setState({ offersApp: false });

function DownloadApp(look: VariantProps<typeof buttonVariants>) {
  const { t } = useI18n();
  return (
    <a href={APP_FILE} download className={buttonVariants(look)} onClick={forget}>
      <Download />
      {t.getApp}
    </a>
  );
}

/** Offers the app once, over the map. It stays in the settings. */
export function AppOffer() {
  const { t } = useI18n();
  const offers = useStore((state) => state.offersApp);
  if (!canInstall || !offers) return null;
  return (
    <aside aria-label={t.app} className="floating flex items-center gap-3 p-2 pl-3 md:w-fit">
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
    canInstall && (
      <Field label={t.app} note={`${t.appUse} ${t.appInstall}`}>
        <DownloadApp variant="outline" size="small" />
      </Field>
    )
  );
}
