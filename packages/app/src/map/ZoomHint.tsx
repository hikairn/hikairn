import { cn } from "cn";
import { ZoomIn } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { FIRST_ZOOM } from "../zooms.ts";
import { FADING } from "./fading.ts";

/** Tells that the reception is on but only shows from closer, and goes there when it is touched. */
export function ZoomHint() {
  const { t } = useI18n();
  const { painted, zoom } = useParts("painted", "zoom");
  if (painted !== "reception") return null;
  const far = zoom < FIRST_ZOOM;
  return (
    <div role="status" className={cn("justify-self-center transition-opacity duration-300", !far && "opacity-0")} inert={!far}>
      <Button variant="floating" size="small" className="text-xs" onClick={() => useStore.setState({ focus: { zoom: FIRST_ZOOM + FADING } })}><ZoomIn />{t.zoomForReception}</Button>
    </div>
  );
}
