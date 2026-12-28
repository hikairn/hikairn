import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwind from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  site: "https://rando.example",
  devToolbar: { enabled: false },
  // Lets the other devices of a Tailscale network open the preview.
  server: { allowedHosts: [".ts.net"] },
  i18n: { defaultLocale: "en", locales: ["en", "fr"] },
  integrations: [react(), sitemap()],
  prefetch: { prefetchAll: true },
  vite: { plugins: [tailwind()], worker: { format: "es" }, optimizeDeps: { exclude: ["@jsquash/webp"] } },
  fonts: [{
    provider: fontProviders.fontsource(), name: "Figtree", cssVariable: "--font-body", weights: [400, 500, 600], styles: ["normal"],
    fallbacks: ["system-ui", "sans-serif"],
  }],
});
