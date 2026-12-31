import { Download, Upload } from "lucide-react";
import { useState } from "react";
import { download } from "../data/files.ts";
import { addMissing, saved } from "../data/database.ts";
import { useI18n } from "../i18n.ts";
import { Button } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";
import { FileButton } from "../ui/file-button.tsx";

/** What reads and writes the file is only loaded when it is used. */
const loadBackup = () => import("../data/backup.ts");

/** Puts all the hikes in one file, or takes back those of a file, as they are only on this device. */
export function Backup() {
  const { t } = useI18n();
  const [result, setResult] = useState("");
  const keep = async () => {
    const [{ writeBackup }, hikes] = await Promise.all([loadBackup(), saved.toArray()]);
    download(`Hikairn ${new Date().toLocaleDateString("sv")}`, "json", writeBackup(hikes));
  };
  const restore = async (file: File) => {
    try {
      const { readBackup } = await loadBackup();
      setResult(t.restored(await addMissing(readBackup(await file.text()))));
    } catch {
      setResult(t.backupFailed);
    }
  };
  return (
    <Field label={t.saved} note={t.backupUse}>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="small" onClick={keep}>
          <Download />
          {t.exportAll}
        </Button>
        <FileButton variant="outline" size="small" accept=".json" onFile={restore}>
          <Upload />
          {t.importAll}
        </FileButton>
      </div>
      <p role="status" className="caption empty:hidden">
        {result}
      </p>
    </Field>
  );
}
