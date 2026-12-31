import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

/**
 * Who a session is for, or `null` when it is not a good one. The keys of Clerk are public, so this
 * server holds no secret.
 */
export async function clerkOf(token: string, keys: JWTVerifyGetKey, issuer: string, sites: string) {
  try {
    const { payload } = await jwtVerify(token, keys, { issuer, algorithms: ["RS256"] });
    const { sub, azp, sts } = payload;
    // A session of another site, or of someone who still has something to do to sign in.
    if (!sub || sts === "pending" || !sites.split(" ").includes(String(azp))) return null;
    return sub;
  } catch {
    return null;
  }
}

/** Kept from one request to the next, as the keys rarely change. */
let keys: JWTVerifyGetKey | undefined;
export const keysOf = (issuer: string) =>
  (keys ??= createRemoteJWKSet(new URL("/.well-known/jwks.json", issuer)));
