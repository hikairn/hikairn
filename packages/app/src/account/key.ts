/**
 * Which accounts of Clerk the app uses, while developing and once published. Clerk calls it a
 * publishable key, as it is not a secret.
 */
export const ACCOUNTS =
  // Only there in what Vite serves, which the settings of the site are not.
  import.meta.env?.DEV
    ? "pk_test_bmVlZGVkLWhhd2stODMyNS5jbGVyay5hY2NvdW50cy5kZXYk"
    : "pk_live_Y2xlcmsuaGlrYWlybi5jb20k";
/** The server that the key is for, whose name it holds. */
export const ACCOUNT_SERVER = `https://${atob(ACCOUNTS.split("_")[2]).slice(0, -1)}`;
