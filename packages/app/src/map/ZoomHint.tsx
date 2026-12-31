import { cn } from "cn";
import { ZoomIn } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { FIRST_ZOOM, WEBCAMS_ZOOM } from "../zooms.ts";
import { FADING } from "./fading.ts";

/** Tells that something is on but only shows from closer, and goes there when it is touched. One at a time: what needs the closest view also brings the other. */
export function ZoomHint() {
  const { t } = useI18n();
  const { painted, webcams, zoom } = useParts("painted", "webcams", "zoom");
  const reception = painted === "reception";
  if (!reception && !webcams) return null;
  const [first, text] = reception ? [FIRST_ZOOM, t.zoomForReception] : [WEBCAMS_ZOOM, t.zoomForWebcams];
  const far = zoom < first;
  return (
    <div role="status" className={cn("justify-self-center transition-opacity duration-300", !far && "opacity-0")} inert={!far}>
      <Button variant="floating" size="small" className="text-xs" onClick={() => useStore.setState({ focus: { zoom: first + FADING } })}><ZoomIn />{text}</Button>
    </div>
  );
}
