import { askPhone, onPhone } from "./data/phone.ts";
import { useBriefly } from "./useBriefly.ts";

/**
 * Sends a text to someone, with the app that the user picks. Where there is nothing to pick from,
 * it copies it, and tells so for a moment.
 */
export function useSend() {
  const [copied, tell] = useBriefly();
  const send = async (text: string) => {
    if (onPhone) return askPhone({ type: "send", text });
    // Closing the list of apps counts as an error.
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    await navigator.clipboard.writeText(text);
    tell();
  };
  return { copied, send };
}
