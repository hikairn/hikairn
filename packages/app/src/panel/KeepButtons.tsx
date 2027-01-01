import { toGpx } from "@hikairn/engine";
import { ClipboardCheck, Download, Send } from "lucide-react";
import { download } from "../data/files.ts";
import { linkToHike } from "../data/link.ts";
import { partsOf } from "../data/trace.ts";
import { useI18n } from "../i18n.ts";
import { type Selection, useStore } from "../store.ts";
import { IconButton } from "../ui/button.tsx";
import { useSend } from "../useSend.ts";
import { HeartButton } from "./HeartButton.tsx";

/** Keeps what is looked at here or in a file, or sends it, once it is rated. */
export function KeepButtons({ name, saved, track, trace, rough }: Selection & { name: string }) {
  const { t } = useI18n();
  const { copied, send } = useSend();
  const ready = track && !rough;
  return (
    // The signs of these buttons start where the text over them does.
    <div className="-ml-3 flex gap-1">
      <HeartButton
        liked={!!saved}
        disabled={!ready}
        onClick={() => useStore.getState().toggleSaved(name)}
      />
      <IconButton
        label={t.sendHike}
        disabled={!ready}
        onClick={() => send(`${name}\n${linkToHike(name, track!.points)}`)}
      >
        {copied ? <ClipboardCheck /> : <Send />}
      </IconButton>
      <IconButton
        label={t.exportGpx}
        disabled={!ready}
        onClick={() => download(name, "gpx", toGpx(name, partsOf(track!, trace)))}
      >
        <Download />
      </IconButton>
      <p role="status" className="self-center caption">
        {copied && t.copied}
      </p>
    </div>
  );
}
