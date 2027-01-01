import { askPhone } from "../data/phone.ts";
import type { FromPhone } from "../messages.ts";
import { openSignIn } from "./clerk.ts";

/** The button of Google in the window of Clerk. */
const BUTTON = "[class*=cl-socialButtons][class*=__google]";

/** What Google gives to the phone, which asks for an account with its own window. */
const askAccount = () =>
  new Promise<string | null>((resolve) => {
    const receive = ({ detail }: CustomEvent<FromPhone>) => {
      if (detail.type !== "google") return;
      window.removeEventListener("phone", receive);
      resolve(detail.token);
    };
    window.addEventListener("phone", receive);
    askPhone({ type: "google", client: import.meta.env.PUBLIC_GOOGLE_CLIENT });
  });

async function signIn() {
  const token = await askAccount();
  const clerk = window.Clerk;
  if (!token || !clerk) return;
  clerk.closeSignIn();
  const found = await clerk.authenticateWithGoogleOneTap({ token });
  // The map stays where it is.
  await clerk.handleGoogleOneTapCallback(found, {}, async () => {});
  // Something may be missing, such as a name.
  if (!clerk.session) openSignIn();
}

/** Google refuses to open in a page that an app shows, so the phone takes its place. */
export function signInByPhone(event: MouseEvent) {
  if (!(event.target as Element).closest(BUTTON)) return;
  event.preventDefault();
  event.stopPropagation();
  void signIn();
}
