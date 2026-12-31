import { useEffect, useState } from "react";
import { askPhone, onPhone } from "./data/phone.ts";

/** How long a button tells that something was copied, in milliseconds. */
const TOLD = 3000;

/**
 * Sends a text to someone, with the app that the user picks. Where there is nothing to pick from,
 * it copies it, and tells so for a moment.
 */
export function useSend() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), TOLD);
    return () => clearTimeout(timer);
  }, [copied]);
  const send = async (text: string) => {
    if (onPhone) return askPhone({ type: "send", text });
    // Closing the list of apps counts as an error.
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    await navigator.clipboard.writeText(text);
    setCopied(true);
  };
  return { copied, send };
}
