import type { FromPhone, ToPhone } from "../messages.ts";

declare global {
  interface Window {
    /** Only there when the phone app shows the site. */
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
  interface WindowEventMap {
    phone: CustomEvent<FromPhone>;
  }
}

/** Whether the phone app shows the site, which can then record and warn with the screen off. */
export const onPhone = typeof window !== "undefined" && !!window.ReactNativeWebView;

export const askPhone = (message: ToPhone) =>
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
