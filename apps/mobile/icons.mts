import { mkdirSync } from "node:fs";
import { INK, PAPER } from "@hikairn/app/colours";
import { drawLogo, LOGO_SIZE, STONES } from "@hikairn/app/stones";
import sharp from "sharp";

/** Pixels across an icon, as large as the stores ask for. */
const SIZE = 1024;
/** Part of an icon that the cairn takes. Android cuts its own in a circle, and leaves only their middle for sure. */
const [USUAL, IN_CIRCLE] = [0.64, 0.56];

/** Pixels across a stone, for the screens that put the most of them in a point. */
const STONE_SIZE = LOGO_SIZE * 4;

/** Files that `app.json` names. */
const icons = {
  icon: drawLogo({ background: INK, share: USUAL }),
  adaptive: drawLogo({ share: IN_CIRCLE }),
  // Android paints these two itself, and only reads where they are.
  monochrome: drawLogo({ colour: PAPER, share: IN_CIRCLE }),
  notification: drawLogo({ colour: PAPER }),
};
/** One file per stone, so that `Logo.tsx` can move them. */
const stones = Object.fromEntries(STONES.map((stone, i) => [`stone${i}`, drawLogo({ stones: [stone] })]));

const folder = new URL("assets/", import.meta.url);
mkdirSync(folder, { recursive: true });
const write = (files: Record<string, string>, size: number) => Object.entries(files).map(([name, svg]) =>
  sharp(Buffer.from(svg), { density: size }).resize(size, size).png().toFile(new URL(`${name}.png`, folder).pathname));
await Promise.all([...write(icons, SIZE), ...write(stones, STONE_SIZE)]);
