/// <reference lib="webworker" />
import { ANTENNAS } from "@hikairn/coverage";
import { FORECAST } from "@hikairn/forecast";
import { SERVERS, WEBCAMS } from "@hikairn/app/sources";
import { clientsClaim, registerQuotaErrorCallback } from "@vite-pwa/workbox-swkit/core";
import { CacheExpiration } from "@vite-pwa/workbox-swkit/expiration";
import { cleanupOutdatedCaches, precacheAndRoute } from "@vite-pwa/workbox-swkit/precaching";
import { registerRoute } from "@vite-pwa/workbox-swkit/routing";
import { Strategy, type StrategyHandler } from "@vite-pwa/workbox-swkit/strategies";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Parameters<typeof precacheAndRoute>[0];
};

/** Answers kept of each server, at most. Those of the relief are the heaviest, about 260 MB. */
const KEPT = 2000;
/** New answers between two cleanings, as each one goes through all that is kept. */
const CLEAN_EVERY = 100;
/** How long a kept forecast gives way to a newer one before it shows, in milliseconds. */
const PATIENCE = 3000;
/** How long an answer is good when its service does not say, in seconds. */
const USUAL = 24 * 3600;
/** What is written on each kept answer: where it comes from, and until when it is good. */
const [FROM, UNTIL] = ["x-kept-from", "x-kept-until"];

/**
 * The only way in which the map keeps what it asked for. As long as its service says that it is
 * good, a kept answer is used as it is. After that, it still shows at once, or once a newer one has
 * had some time to come, and is asked for again behind. Without a network, all that was kept
 * stays.
 */
class Kept extends Strategy {
  private entries: CacheExpiration;
  /** Those used since the worker started, so that each one is only noted once. */
  private used = new Set<string>();
  private added = 0;
  private patience: number;

  /** A tile that is empty or does not exist is an answer too, unless it can come later. */
  constructor(name: string, statuses: readonly number[] = [200, 204, 404], patience = 0) {
    super({
      cacheName: name,
      plugins: [
        {
          // Each edition of the map has its own address, but the same places.
          cacheKeyWillBeUsed: async ({ request }) =>
            request.url.replace(/(openfreemap\.org\/planet\/)[^/]+\//, "$1"),
          cacheWillUpdate: async ({ response }) => {
            if (!statuses.includes(response.status)) return null;
            const headers = new Headers(response.headers);
            const seconds = /max-age=(\d+)/.exec(headers.get("cache-control") ?? "")?.[1] ?? USUAL;
            headers.set(FROM, response.url);
            headers.set(UNTIL, `${Date.now() + +seconds * 1000}`);
            return new Response(response.body, { status: response.status, headers });
          },
        },
      ],
    });
    this.patience = patience;
    this.entries = new CacheExpiration(name, { maxEntries: KEPT });
    registerQuotaErrorCallback(async () => {
      await self.caches.delete(name);
      await this.entries.delete();
    });
  }

  protected async _handle(request: Request, handler: StrategyHandler) {
    const key = await handler.getCacheKey(request, "read");
    const kept = await handler.cacheMatch(request);
    if (!this.used.has(key.url)) {
      this.used.add(key.url);
      handler.waitUntil(this.entries.updateTimestamp(key.url));
    }
    if (kept?.headers.get(FROM) === request.url && Date.now() < Number(kept.headers.get(UNTIL)))
      return kept;
    if (this.added++ % CLEAN_EVERY === 0) handler.waitUntil(this.entries.expireEntries());
    const asked = handler.fetchAndCachePut(request);
    if (!kept) return asked;
    const best = asked.then(
      (answer) => (answer.ok || answer.status === 404 ? answer : kept),
      () => kept,
    );
    handler.waitUntil(best);
    return Promise.race([
      best,
      new Promise<Response>((resolve) => {
        setTimeout(resolve, this.patience, kept);
      }),
    ]);
  }
}

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
for (const [name, server] of Object.entries(SERVERS))
  registerRoute(({ url }) => url.origin === server, new Kept(name));
// What the site itself gives, besides the app. Only antennas can be missing for good, where there
// are none.
for (const [path, kept] of [
  [ANTENNAS, new Kept("antennas")],
  [WEBCAMS, new Kept("webcams", [200])],
  [FORECAST, new Kept("forecast", [200], PATIENCE)],
] as const) {
  const [folder] = path.split("{");
  registerRoute(({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith(folder), kept);
}
