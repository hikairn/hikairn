import { toGpx } from "@hikairn/engine";
import { Download } from "lucide-react";
import { download } from "../data/files.ts";
import { useI18n } from "../i18n.ts";
import { type Selection, useStore } from "../store.ts";
import { IconButton } from "../ui/button.tsx";
import { HeartButton } from "./HeartButton.tsx";

/** Keeps what is looked at here, or in a file, once it is rated. */
export function KeepButtons({ name, saved, track, rough }: Selection & { name: string }) {
  const { t } = useI18n();
  const ready = track && !rough;
  return (
    <>
      <HeartButton
        liked={!!saved}
        disabled={!ready}
        onClick={() => useStore.getState().toggleSaved(name)}
      />
      <IconButton
        label={t.exportGpx}
        disabled={!ready}
        onClick={() => download(name, "gpx", toGpx(name, track!.points))}
      >
        <Download />
      </IconButton>
    </>
  );
}
