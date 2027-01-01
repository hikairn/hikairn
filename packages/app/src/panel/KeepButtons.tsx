import { toGpx } from "@hikairn/engine";
import { Check, ClipboardCheck, Download, Send, Trash2 } from "lucide-react";
import { download } from "../data/files.ts";
import { linkToHike } from "../data/link.ts";
import { onPhone } from "../data/phone.ts";
import { partsOf } from "../data/trace.ts";
import { useI18n } from "../i18n.ts";
import { type Selection, useStore } from "../store.ts";
import { Button, IconButton } from "../ui/button.tsx";
import { useBriefly } from "../useBriefly.ts";
import { useSend } from "../useSend.ts";
import { Confirm } from "./Confirm.tsx";
import { HeartButton } from "./HeartButton.tsx";

/** Keeps what is looked at here or in a file, or sends it, once it is rated. */
export function KeepButtons({
  name,
  saved,
  again,
  track,
  trace,
  rough,
}: Selection & { name: string }) {
  const { t } = useI18n();
  const { copied, send } = useSend();
  const [downloaded, tell] = useBriefly();
  const ready = track && !rough;
  return (
    // The first sign starts where the text over it does, and the last one is under the cross.
    <div className="flex flex-wrap gap-1">
      <HeartButton
        className="-ml-3"
        liked={again ?? !!saved}
        disabled={!ready}
        onClick={() => useStore.getState().toggleSaved(name)}
      />
      <IconButton
        label={copied ? t.copied : t.sendHike}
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
      {again !== undefined && (
        <Confirm
          key={saved}
          label={t.discard}
          question={t.discardOuting}
          button={
            <Button variant="ghost" size="icon" className="-mr-2 ml-auto">
              <Trash2 />
            </Button>
          }
          onConfirm={useStore.getState().eraseWalk}
        />
      )}
    </div>
  );
}
