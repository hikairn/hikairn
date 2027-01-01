import { Download, Upload } from "lucide-react";
import { download } from "../data/files.ts";
import { addMissing, saved } from "../data/database.ts";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Buttons } from "../ui/buttons.tsx";
import { Button } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";
import { FileButton } from "../ui/file-button.tsx";

/** What reads and writes the file is only loaded when it is used. */
const loadBackup = () => import("../data/backup.ts");

/** Puts all the hikes in one file, or takes back those of a file. */
export function Backup() {
  const { t } = useI18n();
  const keep = async () => {
    const [{ writeBackup }, hikes] = await Promise.all([loadBackup(), saved.toArray()]);
    download(`Hikairn ${new Date().toLocaleDateString("sv")}`, "json", writeBackup(hikes));
  };
  const restore = async (file: File) => {
    try {
      const { readBackup } = await loadBackup();
      const count = await addMissing(readBackup(await file.text()));
      useStore.setState({ notice: () => t.restored(count) });
    } catch {
      useStore.setState({ notice: () => t.backupFailed });
    }
  };
  return (
    <Field label={t.saved} note={t.backupUse}>
      <Buttons>
        <Button lively variant="outline" size="small" onClick={keep}>
          <Download />
          {t.exportAll}
        </Button>
        <FileButton variant="outline" size="small" accept=".json" onFile={restore}>
          <Upload />
          {t.importAll}
        </FileButton>
      </Buttons>
    </Field>
  );
}
