// Takes the pictures of the trees: npm install && npm run bake
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import sharp from "sharp";

const OUT = new URL("../../packages/app/src/map/scene/", import.meta.url);
const TYPES = { html: "text/html", js: "text/javascript" };

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? "chrome" });
const page = await browser.newPage();
page.on("console", (message) => console.log(message.text()));
page.on("pageerror", (error) => console.error(error.message));
// The address leads nowhere: every file comes from this folder.
await page.route("http://trees.localhost/**", async (route) => {
  const path = new URL(route.request().url()).pathname.slice(1) || "page.html";
  const body = await readFile(new URL(path, import.meta.url)).catch(() => null);
  await route.fulfill(body ? { body, contentType: TYPES[path.split(".").pop()] } : { status: 404 });
});
await page.goto("http://trees.localhost/");
await page.waitForFunction("window.baked || window.failed", null, { timeout: 170_000 });
const { width, height, shapes, pixels } = await page.evaluate("window.baked");
await browser.close();

const picture = sharp(Buffer.from(pixels, "base64"), { raw: { width, height, channels: 4 } });
await picture.clone().webp({ quality: 70, alphaQuality: 75, exact: true, effort: 6 }).toFile(fileURLToPath(new URL("trees.webp", OUT)));
await writeFile(new URL("trees.json", OUT), `${JSON.stringify(shapes)}\n`);
console.log("Baked", width, height, shapes);
