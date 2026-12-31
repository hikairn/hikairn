import { Webcam } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { Notes } from "../ui/notes.tsx";
import { useStore } from "../store.ts";
import { WEBCAMS_ZOOM } from "../zooms.ts";
import { LayerPopover } from "./LayerPopover.tsx";

/** Shows where there is a webcam. */
export function WebcamControl() {
  const { t } = useI18n();
  const on = useStore((state) => state.webcams);
  return (
    <LayerPopover icon={Webcam} label={t.webcams} on={on} from={[WEBCAMS_ZOOM, t.zoomForWebcams]} onChange={(webcams) => useStore.setState({ webcams })}>
      <p className="caption">{t.webcamsUse}</p>
      <Notes>{[t.webcamsLimits]}</Notes>
    </LayerPopover>
  );
}
