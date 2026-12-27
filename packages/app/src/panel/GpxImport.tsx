import { Upload } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { buttonVariants } from "../ui/button.tsx";

export function GpxImport() {
  const { t } = useI18n();
  const openGpx = useStore((state) => state.openGpx);
  return (
    <label title={t.importGpx} className={buttonVariants({ variant: "floating", className: "cursor-pointer focus-within:ring-[3px]" })}>
      <Upload /><span className="max-sm:sr-only">{t.importGpx}</span>
      <input
        type="file" accept=".gpx" className="sr-only"
        onChange={({ target }) => {
          if (target.files?.[0]) openGpx(target.files[0]);
          target.value = "";
        }}
      />
    </label>
  );
}
