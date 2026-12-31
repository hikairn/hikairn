import { cn } from "cn";
import { ZoomIn } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { ALL_SHOWN, isShown } from "./fading.ts";

/** Tells that the reception is on but only shows from closer, and goes there when it is touched. */
export function ZoomHint() {
  const { t } = useI18n();
  const { painted, zoom } = useParts("painted", "zoom");
  if (painted !== "reception") return null;
  const far = !isShown(zoom);
  return (
    <div
      role="status"
      className={cn("justify-self-center transition-opacity duration-300", !far && "opacity-0")}
      inert={!far}
    >
      <Button
        variant="floating"
        size="small"
        onClick={() => useStore.setState({ focus: { zoom: ALL_SHOWN } })}
      >
        <ZoomIn />
        {t.zoomForReception}
      </Button>
    </div>
  );
}
