import { existsSync } from "node:fs";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwind from "@tailwindcss/vite";
import { AstroPWAIntegration as offline } from "@vite-pwa/astro";
import { locales } from "@hikairn/app/i18n";
import { SITE } from "@hikairn/app/site";
import { defineConfig, fontProviders } from "astro/config";

/** Weight of the largest file of the app that is kept, in bytes. */
const HEAVIEST = 5e6;
/** Without the antennas on this computer, those of the published site stand in while developing. */
const ANTENNAS = "/antennas";
const proxy = {
  [ANTENNAS]: { target: SITE, changeOrigin: true, bypass: ({ url }) => (existsSync(new URL(`public${url}`, import.meta.url)) ? url : undefined) },
};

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
    strategies: "buildSW", maximumFileSizeToCacheInBytes: HEAVIEST,
    buildSW: {
      swSrc: "src/sw.ts",
      // A page that answers "not found" can never be kept.
      globPatterns: ["**/*.{html,js,mjs,css,wasm,woff2}"], globIgnores: ["404.html"],
    },
  })],
  prefetch: { prefetchAll: true },
  vite: { plugins: [tailwind()], server: { proxy }, worker: { format: "es" }, optimizeDeps: { exclude: ["@jsquash/webp"] } },
  fonts: [{
    provider: fontProviders.fontsource(), name: "Figtree", cssVariable: "--font-body", weights: [400, 500, 600], styles: ["normal"],
    fallbacks: ["system-ui", "sans-serif"],
  }],
});
