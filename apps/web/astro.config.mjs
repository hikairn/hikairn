import { existsSync } from "node:fs";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwind from "@tailwindcss/vite";
import { AstroPWAIntegration as offline } from "@vite-pwa/astro";
import { locales } from "@hikairn/app/i18n";
import { SITE } from "@hikairn/app/site";
import { ASKED } from "@hikairn/app/sources";
import { defineConfig, fontProviders } from "astro/config";
import { loadEnv } from "vite";

/** Weight of the largest file of the app that is kept, in bytes. */
const HEAVIEST = 5e6;
/**
 * The two styles that the menus of Radix add to the page when they open. An update of Radix can
 * change them.
 */
const MENU_STYLES = [
  "sha256-441zG27rExd4/il+NvIqyL8zFx5XmyNQtE381kSkUJk=",
  "sha256-nzTgYzXYDNe6BAHiiI7NNlfK8n/auuOAhh2t92YvuXo=",
];
/** The server of the accounts at Clerk, whose name is in the key. Only the built site has rules. */
const { PUBLIC_CLERK_KEY } = loadEnv("production", import.meta.dirname, "PUBLIC_");
const ACCOUNT_SERVER = `https://${atob(PUBLIC_CLERK_KEY.split("_")[2]).slice(0, -1)}`;
/** What Clerk uses to tell people from robots. */
const ROBOTS = ["https://*.protect.clerk.com:*", "https://challenges.cloudflare.com"];
/** Clerk starts from an empty style, then adds its rules by code. */
const EMPTY_STYLE = "sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=";
/**
 * Without the antennas, the forecast or the webcams on this computer, those of the published site
 * stand in while developing.
 */
const proxy = {
  // The server of the accounts, when it runs: `npm run dev -w @hikairn/api`.
  "/api": "http://localhost:8787",
  ...Object.fromEntries(
    ["/antennas", "/forecast", "/webcams.json"].map((folder) => [
      folder,
      {
        target: SITE,
        changeOrigin: true,
        bypass: ({ url }) =>
          existsSync(new URL(`public${url}`, import.meta.url)) ? url : undefined,
      },
    ]),
  ),
};

/**
 * Shaders are text for the tool that makes the code smaller, which leaves them as they are. This
 * takes their comments and their blanks away.
 */
const smallShaders = {
  name: "small-shaders",
  apply: "build",
  enforce: "pre",
  transform: (code, id) =>
    /\/packages\/.*\.ts$/.test(id) && code.includes("uniform ")
      ? {
          code: code
            .replace(/\/\*[^]*?\*\/|(?<=^|\s)\/\/.*$/gm, "")
            .replace(/^[ \t]+|[ \t]+$/gm, "")
            .replace(/\n{2,}/g, "\n"),
          map: null,
        }
      : undefined,
};

export default defineConfig({
  site: SITE,
  devToolbar: { enabled: false },
  // Lets the other devices of a Tailscale network open the site.
  server: { allowedHosts: [".ts.net"] },
  i18n: { defaultLocale: locales[0], locales },
  integrations: [
    react(),
    sitemap(),
    offline({
      registerType: "autoUpdate",
      manifest: false,
      // Pages end with a slash, and are kept under that address.
      experimental: { directoryAndTrailingSlashHandler: true },
      strategies: "buildSW",
      maximumFileSizeToCacheInBytes: HEAVIEST,
      buildSW: {
        swSrc: "src/sw.ts",
        // A page that answers "not found" can never be kept, and the licenses of others are too
        // long to be.
        globPatterns: ["**/*.{html,js,mjs,css,wasm,woff2}"],
        globIgnores: ["404.html", "licenses/**"],
      },
    }),
  ],
  security: {
    csp: {
      directives: [
        "default-src 'none'",
        `connect-src 'self' ${ASKED.join(" ")} ${ACCOUNT_SERVER} ${ROBOTS[0]}`,
        "img-src 'self' data: blob: https://img.clerk.com",
        `frame-src ${ROBOTS.join(" ")}`,
        "worker-src 'self' blob:",
        "base-uri 'none'",
        "form-action 'none'",
      ],
      scriptDirective: { resources: ["'self'", ACCOUNT_SERVER, ...ROBOTS] },
      styleDirective: { hashes: [...MENU_STYLES, EMPTY_STYLE] },
    },
  },
  vite: {
    plugins: [tailwind(), smallShaders],
    server: { proxy },
    worker: { format: "es", plugins: () => [smallShaders] },
  },
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: "Figtree",
      cssVariable: "--font-body",
      weights: [400, 500, 600],
      styles: ["normal"],
      fallbacks: ["system-ui", "sans-serif"],
    },
  ],
});
