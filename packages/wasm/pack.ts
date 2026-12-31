import { readFileSync, writeFileSync } from "node:fs";

/**
 * Puts the compiled code in a module, as it only weighs a few kilobytes. Nobody then has to load
 * it, nor to wait for it.
 */
const code = readFileSync(new URL("dist/code.wasm", import.meta.url));
writeFileSync(
  new URL("src/code.ts", import.meta.url),
  `export default "${code.toString("base64")}";\n`,
);
console.log(`${(code.length / 1024).toFixed(1)} KB`);
