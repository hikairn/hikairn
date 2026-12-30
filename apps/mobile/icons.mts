import { mkdirSync } from "node:fs";
import { INK, PAPER } from "@hikairn/app/colours";
import { drawLogo } from "@hikairn/app/stones";
import sharp from "sharp";

/** Pixels across an icon, as large as the stores ask for. */
const SIZE = 1024;
/** Part of an icon that the cairn takes. Android cuts its own in a circle, and leaves only their middle for sure. */
const [USUAL, IN_CIRCLE] = [0.64, 0.56];

/** Files that `app.json` names. */
const icons = {
  icon: drawLogo({ background: INK, share: USUAL }),
  adaptive: drawLogo({ share: IN_CIRCLE }),
  // Android paints these two itself, and only reads where they are.
  monochrome: drawLogo({ colour: PAPER, share: IN_CIRCLE }),
  notification: drawLogo({ colour: PAPER }),
  logo: drawLogo(),
};

const folder = new URL("assets/", import.meta.url);
mkdirSync(folder, { recursive: true });
await Promise.all(Object.entries(icons).map(([name, svg]) =>
  sharp(Buffer.from(svg), { density: SIZE }).resize(SIZE, SIZE).png().toFile(new URL(`${name}.png`, folder).pathname)));
