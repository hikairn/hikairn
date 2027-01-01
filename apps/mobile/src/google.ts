import { requireNativeModule } from "expo";

/** The module of Clerk, which opens the window of Android that lists the accounts at Google. */
const google = requireNativeModule<{
  configure: (settings: { webClientId: string }) => void;
  presentExplicitSignIn: (settings: null) => Promise<{ data: { idToken: string } }>;
}>("ClerkGoogleSignIn");

/** Proof of who the user is, or nothing when they gave up. */
export async function askGoogle(webClientId: string) {
  google.configure({ webClientId });
  try {
    return (await google.presentExplicitSignIn(null)).data.idToken;
  } catch {
    return null;
  }
}
