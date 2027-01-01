import { requireNativeModule } from "expo";

/** The module of Clerk, which opens the window of Android that lists the accounts at Google. */
const google = requireNativeModule<{
  configure: (settings: { webClientId: string }) => void;
  presentExplicitSignIn: (settings: { nonce: string }) => Promise<{ data: { idToken: string } }>;
}>("ClerkGoogleSignIn");

/** Proof of who the user is, or why Google gives none. */
export async function askGoogle(webClientId: string, nonce: string) {
  google.configure({ webClientId });
  try {
    return { token: (await google.presentExplicitSignIn({ nonce })).data.idToken };
  } catch (error) {
    // Google also tells its own failures this way, and only their text tells them apart.
    return { problem: String((error as Error).message) };
  }
}
