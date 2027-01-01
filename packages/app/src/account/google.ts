import { askPhone } from "../data/phone.ts";
import { during } from "../loading.ts";
import type { FromPhone } from "../messages.ts";
import { useStore } from "../store.ts";
import { openSignIn } from "./clerk.ts";

/** The button of Google in the window of Clerk. */
const BUTTON = "[class*=cl-socialButtons][class*=__google]";

/** What Google gives to the phone, which asks for an account with its own window. */
const askAccount = () =>
  new Promise<string>((resolve, reject) => {
    const receive = ({ detail }: CustomEvent<FromPhone>) => {
      if (detail.type !== "google") return;
      window.removeEventListener("phone", receive);
      if (detail.token) resolve(detail.token);
      else reject(new Error(detail.problem));
    };
    window.addEventListener("phone", receive);
    // Clerk refuses a second proof without one, as if the first came back.
    const nonce = crypto.randomUUID();
    askPhone({ type: "google", client: import.meta.env.PUBLIC_GOOGLE_CLIENT, nonce });
  });

async function signIn() {
  const token = await askAccount();
  const clerk = window.Clerk!;
  const found = await clerk.authenticateWithGoogleOneTap({ token });
  await clerk.handleGoogleOneTapCallback(found, {});
  clerk.closeSignIn();
  // Something may be missing, such as a name.
  if (!clerk.session) openSignIn();
}

function fail(error: Error & { errors?: { code: string }[] }) {
  // The user closed the window of Google, of which an older app says nothing.
  if (!error.message || /cancel/i.test(error.message)) return;
  // The message shows over the map.
  window.Clerk?.closeSignIn();
  // What Google or Clerk said of it, for the user to tell us.
  const reason = error.errors?.[0].code ?? error.message;
  useStore.setState({ notice: (t) => `${t.accountFailed} (${reason})` });
}

/** Google refuses to open in a page that an app shows, so the phone takes its place. */
export function signInByPhone(event: MouseEvent) {
  if (!(event.target as Element).closest(BUTTON)) return;
  event.preventDefault();
  event.stopPropagation();
  during(signIn()).catch(fail);
}
