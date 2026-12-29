import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwind from "@tailwindcss/vite";
import { locales } from "@rando/app/i18n";
import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  site: "https://rando-4fn.pages.dev",
  devToolbar: { enabled: false },
  // Lets the other devices of a Tailscale network open the site.
  server: { allowedHosts: [".ts.net"] },
  i18n: { defaultLocale: locales[0], locales },
  integrations: [react(), sitemap()],
  prefetch: { prefetchAll: true },
  vite: { plugins: [tailwind()], worker: { format: "es" }, optimizeDeps: { exclude: ["@jsquash/webp"] } },
  fonts: [{
    provider: fontProviders.fontsource(), name: "Figtree", cssVariable: "--font-body", weights: [400, 500, 600], styles: ["normal"],
    fallbacks: ["system-ui", "sans-serif"],
  }],
});
