/**
 * Which accounts of Clerk the app uses. Clerk calls it a publishable key, as it is not a secret.
 * The published site has none yet, and shows no account.
 */
export const ACCOUNTS = import.meta.env.DEV
  ? "pk_test_bmVlZGVkLWhhd2stODMyNS5jbGVyay5hY2NvdW50cy5kZXYk"
  : "";
