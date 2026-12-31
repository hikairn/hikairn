import type { APIRoute } from "astro";

/** Everyone may read the site, and finds all its pages in the site map. */
export const GET: APIRoute = ({ site }) =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${new URL("sitemap-index.xml", site)}\n`);
