import { toGpx } from "@hikairn/engine";
import { Check, Download, Send } from "lucide-react";
import { download } from "../data/files.ts";
import { linkToHike } from "../data/link.ts";
import { linesOf, unpack } from "../data/trace.ts";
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
  const link = () => linkToHike(name, trace ? linesOf(unpack(trace)) : [track!.points]);
  return (
    <>
      <HeartButton
        liked={!!saved}
        disabled={!ready}
        onClick={() => useStore.getState().toggleSaved(name)}
      />
      <IconButton
        label={copied ? t.copied : t.sendHike}
        disabled={!ready}
        onClick={() => send(`${name}\n${link()}`)}
      >
        {copied ? <Check /> : <Send />}
      </IconButton>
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
