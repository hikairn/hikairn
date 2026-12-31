/**
 * Which accounts of Clerk the app uses, while developing and once published. Clerk calls it a
 * publishable key, as it is not a secret. Without one, the site shows no account and never speaks
 * of them.
 */
const [TEST, LIVE] = ["pk_test_bmVlZGVkLWhhd2stODMyNS5jbGVyay5hY2NvdW50cy5kZXYk", ""];
// Only there in what Vite serves, which the settings of the site are not.
export const ACCOUNTS = import.meta.env?.DEV ? TEST : LIVE;
/** The server that the key is for, whose name it holds. */
export const ACCOUNT_SERVER = ACCOUNTS && `https://${atob(ACCOUNTS.split("_")[2]).slice(0, -1)}`;
