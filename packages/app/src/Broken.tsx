import { RotateCcw } from "lucide-react";
import { use } from "react";
import type { Strings } from "./i18n.ts";
import { NamedLogo } from "./Logo.tsx";
import { Button } from "./ui/button.tsx";

/** Stands in for the app after an error that nothing expected. The texts may be what is missing. */
export function Broken({ strings }: { strings: Promise<Strings | null> }) {
  const t = use(strings);
  return (
    <div
      role="alert"
      className="grid h-dvh place-content-center justify-items-center gap-4 p-edge text-center"
    >
      <NamedLogo />
      {t && <p className="text-base">{t.broken}</p>}
      <Button aria-label={t?.retry ?? "Hikairn"} onClick={() => location.reload()}>
        <RotateCcw />
        {t?.retry}
      </Button>
    </div>
  );
}
