import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

/**
 * Gets the decoder that `webp.yml` compiled from the present source. With `name`, only says how its
 * file is called.
 */
const hash = createHash("sha256");
for (const file of ["build.sh", "heights.c"])
  hash.update(readFileSync(new URL(`webp/${file}`, import.meta.url)));
const name = `webp-${hash.digest("hex").slice(0, 12)}.wasm`;
const [folder, kept] = [
  new URL("dist/", import.meta.url),
  new URL(`dist/${name}`, import.meta.url),
];

if (process.argv[2] === "name") console.log(name);
else {
  if (!existsSync(kept)) {
    const response = await fetch(
      `https://github.com/hikairn/hikairn/releases/download/webp/${name}`,
    );
    if (!response.ok)
      throw new Error(`${name} is not in the release "webp" yet: ${response.status}.`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(kept, new Uint8Array(await response.arrayBuffer()));
  }
  writeFileSync(new URL("webp.wasm", folder), readFileSync(kept));
}
