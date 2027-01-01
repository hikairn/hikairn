import { Disc } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { useRecord } from "../useOuting.ts";
import { PanelHead } from "./PanelHead.tsx";

export const closeReady = () => useStore.setState({ ready: null });

/** What is read during a walk, told before it starts and before the phone asks to allow it. */
export function ReadyPanel() {
  const { t } = useI18n();
  const { ready } = useParts("ready");
  const record = useRecord();
  return (
    <>
      <PanelHead title={ready?.route?.name ?? t.record} onClose={closeReady} />
      <div className="grid gap-4 p-edge">
        <p>{t.recordUse}</p>
        <Button size="large" onClick={() => record(ready?.route)}>
          <Disc />
          {t.startRecording}
        </Button>
      </div>
    </>
  );
}
