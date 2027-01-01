import { toGpx } from "@hikairn/engine";
import { Check, ClipboardCheck, Download, Send } from "lucide-react";
import { download } from "../data/files.ts";
import { linkToHike } from "../data/link.ts";
import { onPhone } from "../data/phone.ts";
import { partsOf } from "../data/trace.ts";
import { useI18n } from "../i18n.ts";
import { type Selection, useStore } from "../store.ts";
import { IconButton } from "../ui/button.tsx";
import { useBriefly } from "../useBriefly.ts";
import { useSend } from "../useSend.ts";
import { HeartButton } from "./HeartButton.tsx";

/** Keeps what is looked at here or in a file, or sends it, once it is rated. */
export function KeepButtons({ name, saved, track, trace, rough }: Selection & { name: string }) {
  const { t } = useI18n();
  const { copied, send } = useSend();
  const [downloaded, tell] = useBriefly();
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
        done={copied}
        disabled={!ready}
        onClick={() => send(`${name}\n${linkToHike(name, track!.points)}`)}
      >
        {copied ? <ClipboardCheck /> : <Send />}
      </IconButton>
      <IconButton
        label={t.exportGpx}
        done={downloaded}
        disabled={!ready}
        onClick={() => {
          download(name, "gpx", toGpx(name, partsOf(track!, trace)));
          // The phone asks where to send it instead.
          if (!onPhone) tell();
        }}
      >
        {downloaded ? <Check /> : <Download />}
      </IconButton>
      <p role="status" className="self-center caption">
        {copied && (
          <span className="block animate-in fade-in slide-in-from-left-3">{t.copied}</span>
        )}
      </p>
    </div>
  );
}
