import { Upload } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { FileButton } from "../ui/file-button.tsx";

export function GpxImport() {
  const { t } = useI18n();
  return (
    <FileButton
      title={t.importGpx}
      variant="ghost"
      size="icon"
      accept=".gpx"
      onFile={(file) => useStore.getState().openGpx(file)}
    >
      <Upload />
      <span className="sr-only">{t.importGpx}</span>
    </FileButton>
  );
}
