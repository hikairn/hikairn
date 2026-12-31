import { mkdirSync } from "node:fs";
import { INK, PAPER } from "@hikairn/app/colors";
import { drawLogo, drawName, LOGO_SIZE, NAME, NAME_WIDTH, STONES } from "@hikairn/app/stones";
import sharp from "sharp";

/** Pixels across an icon, as large as the stores ask for. */
const SIZE = 1024;
/**
 * Part of an icon that the cairn takes. Android cuts its own in a circle, and leaves only their
 * middle for sure.
 */
const [USUAL, IN_CIRCLE] = [0.64, 0.56];

/** Pixels in a point, for the screens that put the most of them there. */
const SHARPEST = 4;

/** Files that `app.json` names. */
const icons = {
  icon: drawLogo({ background: INK, share: USUAL }),
  adaptive: drawLogo({ share: IN_CIRCLE }),
  // Android paints these two itself, and only reads where they are.
  monochrome: drawLogo({ color: PAPER, share: IN_CIRCLE }),
  notification: drawLogo({ color: PAPER }),
};
/** One file for each part that `Logo.tsx` moves or colors. */
const name = { letters: drawName("letters"), dots: drawName("dots") };
const stones = Object.fromEntries(
  STONES.map((stone, i) => [`stone${i}`, drawLogo({ stones: [stone] })]),
);

const folder = new URL("assets/", import.meta.url);
mkdirSync(folder, { recursive: true });
/** Writes drawings that are so many units wide in so many pixels. */
const write = (files: Record<string, string>, size: number, width = 100) =>
  Object.entries(files).map(([name, svg]) =>
    sharp(Buffer.from(svg), { density: (72 * size) / width })
      .resize(size)
      .png()
      .toFile(new URL(`${name}.png`, folder).pathname),
  );
await Promise.all([
  ...write(icons, SIZE),
  ...write(stones, LOGO_SIZE * SHARPEST),
  ...write(name, NAME_WIDTH * SHARPEST, NAME.box.width),
]);
