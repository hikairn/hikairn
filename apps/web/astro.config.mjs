import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwind from "@tailwindcss/vite";
import { AstroPWAIntegration as offline } from "@vite-pwa/astro";
import { locales } from "@hikairn/app/i18n";
import { defineConfig, fontProviders } from "astro/config";

/** Shows at once what was seen before, then asks for it again, within the time that each service lets it be kept. Without a network, the rest of the map stays. */
const seen = (name, urlPattern, maxEntries) => ({
  urlPattern, handler: "StaleWhileRevalidate",
  options: {
    cacheName: name, expiration: { maxEntries, purgeOnQuotaError: true },
    // A tile that does not exist is an answer too.
    cacheableResponse: { statuses: [200, 404] },
    // Each edition of the map has its own address, but the same places.
    plugins: [{ cacheKeyWillBeUsed: async ({ request }) => request.url.replace(/(openfreemap\.org\/planet\/)[^/]+\//, "$1") }],
  },
});

export default defineConfig({
  site: "https://hikairn.pages.dev",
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
      globPatterns: ["**/*.{html,js,mjs,css,wasm,woff2}"], globIgnores: ["404.html"], navigateFallback: null, maximumFileSizeToCacheInBytes: 5e6,
      runtimeCaching: [
        seen("map", /^https:\/\/tiles\.openfreemap\.org\//, 3000),
        seen("trails", /^https:\/\/tiles\.openstreetmap\.us\//, 3000),
        seen("relief", /^https:\/\/tiles\.mapterhorn\.com\//, 5000),
        seen("hikes", /^https:\/\/hiking\.waymarkedtrails\.org\//, 2000),
      ],
    },
  })],
  prefetch: { prefetchAll: true },
  vite: { plugins: [tailwind()], worker: { format: "es" }, optimizeDeps: { exclude: ["@jsquash/webp"] } },
  fonts: [{
    provider: fontProviders.fontsource(), name: "Figtree", cssVariable: "--font-body", weights: [400, 500, 600], styles: ["normal"],
    fallbacks: ["system-ui", "sans-serif"],
  }],
});
