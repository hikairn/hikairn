import { Check, Send } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { linkTo, type Sent, writePlace } from "./data/link.ts";
import { askPhone, onPhone } from "./data/phone.ts";
import { useI18n } from "./i18n.ts";
import { Button } from "./ui/button.tsx";

type Props = ComponentProps<typeof Button> & { place: Sent; name?: string; altitude?: number };

/**
 * Sends a place to someone, with the app that the user picks. Where there is nothing to pick from,
 * it copies the text.
 */
export function SendPlace({ place, name, altitude, children, ...props }: Props) {
  const { t, format } = useI18n();
  const [copied, setCopied] = useState(false);
  const send = async () => {
    const title = place.time ? t.positionAt(format.when(place.time)) : name;
    const where = [
      writePlace(place.at),
      ...(altitude === undefined ? [] : [format.height(altitude)]),
    ].join(", ");
    const text = [title, where, linkTo(place)].filter(Boolean).join("\n");
    if (onPhone) return askPhone({ type: "send", text });
    // Closing the list of apps counts as an error.
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    await navigator.clipboard.writeText(text);
    setCopied(true);
  };
  return (
    <Button variant="outline" onClick={send} {...props}>
      {copied ? (
        <>
          <Check />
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
