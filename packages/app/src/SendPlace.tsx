import { ClipboardCheck, Send } from "lucide-react";
import type { ComponentProps } from "react";
import { linkTo, type Sent, writePlace } from "./data/link.ts";
import { useI18n } from "./i18n.ts";
import { Button } from "./ui/button.tsx";
import { useSend } from "./useSend.ts";

type Props = ComponentProps<typeof Button> & { place: Sent; name?: string; altitude?: number };

/** Sends a place to someone. */
export function SendPlace({ place, name, altitude, children, ...props }: Props) {
  const { t, format } = useI18n();
  const { copied, send } = useSend();
  const write = () => {
    const title = place.time ? t.positionAt(format.when(place.time)) : name;
    const where = [
      writePlace(place.at),
      ...(altitude === undefined ? [] : [format.height(altitude)]),
    ].join(", ");
    return [title, where, linkTo(place)].filter(Boolean).join("\n");
  };
  return (
    <Button variant="outline" onClick={() => send(write())} {...props}>
      {copied ? (
        <>
          <ClipboardCheck className="animate-pop" />
          {t.copied}
        </>
      ) : (
        <>
          <Send />
          {children}
        </>
      )}
    </Button>
  );
}
