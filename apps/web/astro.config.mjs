import { existsSync } from "node:fs";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwind from "@tailwindcss/vite";
import { AstroPWAIntegration as offline } from "@vite-pwa/astro";
import { locales } from "@hikairn/app/i18n";
import { SITE } from "@hikairn/app/site";
import { SERVERS } from "@hikairn/app/sources";
import { defineConfig, fontProviders } from "astro/config";

/** Answers kept of each server, at most. */
const KEPT = { map: 3000, trails: 3000, relief: 5000, hikes: 2000 };
/** Weight of the largest file of the app that is kept, in bytes. */
const HEAVIEST = 5e6;
/** Without the antennas on this computer, those of the published site stand in while developing. */
const ANTENNAS = "/antennas";
const proxy = {
  [ANTENNAS]: { target: SITE, changeOrigin: true, bypass: ({ url }) => (existsSync(new URL(`public${url}`, import.meta.url)) ? url : undefined) },
};

/** Shows at once what was seen before, then asks for it again, within the time that each service lets it be kept. Without a network, the rest of the map stays. */
const seen = ([name, server]) => ({
  urlPattern: new RegExp(`^${server.replaceAll(".", "\\.")}/`), handler: "StaleWhileRevalidate",
  options: {
    cacheName: name, expiration: { maxEntries: KEPT[name], purgeOnQuotaError: true },
    // A tile that does not exist is an answer too.
    cacheableResponse: { statuses: [200, 404] },
    // Each edition of the map has its own address, but the same places.
    plugins: [{ cacheKeyWillBeUsed: async ({ request }) => request.url.replace(/(openfreemap\.org\/planet\/)[^/]+\//, "$1") }],
  },
});

export default defineConfig({
  site: SITE,
  devToolbar: { enabled: false },
  // Lets the other devices of a Tailscale network open the site.
  server: { allowedHosts: [".ts.net"] },
  i18n: { defaultLocale: locales[0], locales },
  integrations: [react(), sitemap(), offline({
    registerType: "autoUpdate", manifest: false,
    // Pages end with a slash, and are kept under that address.
    experimental: { directoryAndTrailingSlashHandler: true },
    generateSW: {
      // A page that answers "not found" can never be kept.
      globPatterns: ["**/*.{html,js,mjs,css,wasm,woff2}"], globIgnores: ["404.html"], navigateFallback: null, maximumFileSizeToCacheInBytes: HEAVIEST,
      runtimeCaching: Object.entries(SERVERS).map(seen),
    },
  })],
  prefetch: { prefetchAll: true },
  vite: { plugins: [tailwind()], server: { proxy }, worker: { format: "es" }, optimizeDeps: { exclude: ["@jsquash/webp"] } },
  fonts: [{
    provider: fontProviders.fontsource(), name: "Figtree", cssVariable: "--font-body", weights: [400, 500, 600], styles: ["normal"],
    fallbacks: ["system-ui", "sans-serif"],
  }],
});
