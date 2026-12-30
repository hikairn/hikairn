import { Webcam } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { Notes } from "../panel/Notes.tsx";
import { useStore } from "../store.ts";
import { MapPopover } from "../ui/map-popover.tsx";
import { Switch } from "../ui/switch.tsx";

/** Shows where there is a webcam. */
export function WebcamControl() {
  const { t } = useI18n();
  const webcams = useStore((state) => state.webcams);
  return (
    <MapPopover icon={Webcam} label={t.webcams} on={webcams}>
      <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
        {t.webcams}
        <Switch checked={webcams} onCheckedChange={(value) => useStore.setState({ webcams: value })} />
      </label>
      <p className="caption">{t.webcamsUse}</p>
      <Notes>{[t.webcamsLimits]}</Notes>
    </MapPopover>
  );
}
