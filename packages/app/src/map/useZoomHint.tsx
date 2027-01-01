import { ZoomIn } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { MESSAGE } from "../ui/message.tsx";
import { ALL_SHOWN, isShown } from "./fading.ts";

/** Tells that the reception is on but only shows from closer, and goes there when it is touched. */
export function useZoomHint() {
  const { t } = useI18n();
  const { painted, zoom } = useParts("painted", "zoom");
  if (painted !== "reception" || isShown(zoom)) return null;
  return (
    <Button
      variant="floating"
      size="small"
      className={MESSAGE}
      onClick={() => useStore.setState({ focus: { zoom: ALL_SHOWN } })}
    >
      <ZoomIn />
      {t.zoomForReception}
    </Button>
  );
}
