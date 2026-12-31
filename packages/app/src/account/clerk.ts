import type { useClerk } from "@clerk/react";

declare global {
  interface Window {
    /** There once the user wants an account. */
    Clerk?: ReturnType<typeof useClerk>;
  }
}

/** Google opens beside the map, which would be lost if it took its place. */
export const openSignIn = () => window.Clerk?.openSignIn({ withSignUp: true, oauthFlow: "popup" });
