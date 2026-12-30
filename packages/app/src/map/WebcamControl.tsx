import { Webcam } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { Notes } from "../panel/Notes.tsx";
import { useStore } from "../store.ts";
import { LayerPopover } from "../ui/layer-popover.tsx";

/** Shows where there is a webcam. */
export function WebcamControl() {
  const { t } = useI18n();
  const webcams = useStore((state) => state.webcams);
  return (
    <LayerPopover icon={Webcam} label={t.webcams} on={webcams} onChange={(value) => useStore.setState({ webcams: value })}>
      <p className="caption">{t.webcamsUse}</p>
      <Notes>{[t.webcamsLimits]}</Notes>
    </LayerPopover>
  );
}
