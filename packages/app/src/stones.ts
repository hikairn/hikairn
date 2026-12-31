import { ramp } from "./colors.ts";

/**
 * How each stone comes on the one under it: it shows while it falls, from a height in the square of
 * the drawing. Times are in milliseconds.
 */
export const FALL = { every: 100, duration: 250, height: 8, easing: [0.25, 0.1, 0.25, 1] } as const;

/**
 * Longest that the logo hides the app when the map does not come, in milliseconds: from the first
 * picture on the site, and once the page has loaded in the phone app. Then how long it takes to
 * leave.
 */
export const OPENING = { longest: 6000, leaves: 250 } as const;

/** Side of the logo when it stands alone, in pixels of the page or of the phone. */
export const LOGO_SIZE = 96;

/**
 * A cairn of three stones in the first colors of the ramp, from the top one to the one on the
 * ground, in a square of 100. The ground comes first.
 */
export const STONES = [
  "M36 24C36 13 45 9 55 10C66 11 71 18 70 25C69 32 61 34 52 33C43 32 36 31 36 24Z",
  "M19 48C19 39 31 37 45 37C61 37 75 40 75 49C75 58 63 61 47 61C31 61 19 58 19 48Z",
  "M8 77C8 66 26 65 50 65C76 65 92 68 92 78C92 89 75 91 50 91C26 91 8 89 8 77Z",
].map((path, i, { length }) => ({ path, color: ramp[i], delay: (length - 1 - i) * FALL.every }));

/** Width of the name under the cairn, then the space between both, in the same pixels. */
export const [NAME_WIDTH, NAME_GAP] = [120, 16];

/**
 * The name in the letters of Figtree SemiBold, with stones of the cairn for the dots of its i. It
 * shows once the cairn stands.
 */
export const NAME = {
  box: { x: 0, y: -730, width: 3070, height: 745 },
  letters:
    "M0 0V-700H116V-412H468V-700H584V0H468V-306H116V0ZM736 0V-500H847V0ZM979 0V-700H1091V-298L1278 -500H1413L1225 -293L1430 0H1297L1153 -213L1091 -145V0ZM1637 12Q1547 12 1497.5 -28.0Q1448 -68 1448 -141Q1448 -219 1500.5 -260.0Q1553 -301 1647 -301H1774Q1768 -356 1743.0 -385.0Q1718 -414 1669 -414Q1633 -414 1606.0 -399.0Q1579 -384 1560 -352L1462 -388Q1478 -421 1504.5 -449.5Q1531 -478 1571.5 -495.0Q1612 -512 1669 -512Q1742 -512 1791.0 -483.5Q1840 -455 1863.5 -402.0Q1887 -349 1887 -274L1884 0H1781L1778 -61Q1758 -26 1722.5 -7.0Q1687 12 1637 12ZM1651 -82Q1688 -82 1716.5 -98.5Q1745 -115 1760.5 -143.0Q1776 -171 1776 -205V-215H1683Q1616 -215 1589.0 -196.5Q1562 -178 1562 -144Q1562 -115 1585.5 -98.5Q1609 -82 1651 -82ZM2007 0V-500H2118V0ZM2250 0V-500H2362V-409Q2392 -456 2440.0 -479.0Q2488 -502 2539 -502V-395Q2493 -395 2452.5 -382.5Q2412 -370 2387.0 -342.0Q2362 -314 2362 -268V0ZM2613 0V-500H2718L2723 -429Q2747 -469 2785.5 -490.5Q2824 -512 2874 -512Q2934 -512 2976.5 -488.0Q3019 -464 3041.5 -413.5Q3064 -363 3064 -282V0H2952V-256Q2952 -316 2938.5 -348.5Q2925 -381 2900.5 -394.0Q2876 -407 2843 -407Q2787 -408 2756.0 -370.0Q2725 -332 2725 -261V0Z",
  dots: [
    "M720.7 -651.9C718 -698.5 757.3 -725.8 801.6 -720C844.7 -714.8 868.2 -681.7 862.7 -647.7C857.3 -615.1 823.8 -598.9 786.4 -602.8C750.7 -606.6 722.5 -620.7 720.7 -651.9Z",
    "M1991.7 -651.9C1989 -698.5 2028.3 -725.8 2072.6 -720C2115.7 -714.8 2139.2 -681.7 2133.7 -647.7C2128.3 -615.1 2094.8 -598.9 2057.4 -602.8C2021.7 -606.6 1993.5 -620.7 1991.7 -651.9Z",
  ].map((path, i) => ({ path, color: ramp[i + 1] })),
  delay: STONES.length * FALL.every,
};
/** When the logo is whole, in milliseconds. */
export const STACKED = NAME.delay + FALL.duration;
export const NAME_HEIGHT = (NAME_WIDTH * NAME.box.height) / NAME.box.width;
export const NAME_BOX = Object.values(NAME.box).join(" ");

interface Options {
  stones?: typeof STONES;
  /** One color for all the stones. */
  color?: string;
  background?: string;
  /** Part of the width that the cairn takes. */
  share?: number;
}

/** The logo as a file. */
export function drawLogo({ stones = STONES, color, background, share = 1 }: Options = {}) {
  const size = 100 / share;
  const start = 50 - size / 2;
  const ground = background
    ? `<rect x="${start}" y="${start}" width="${size}" height="${size}" fill="${background}"/>`
    : "";
  const paths = stones
    .map((stone) => `<path fill="${color ?? stone.color}" d="${stone.path}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${start} ${start} ${size} ${size}">${ground}${paths}</svg>`;
}

/** A part of the name as a file, as phones color the letters by themselves. */
export const drawName = (part: "letters" | "dots") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${NAME_BOX}">${part === "letters" ? `<path d="${NAME.letters}"/>` : NAME.dots.map(({ path, color }) => `<path fill="${color}" d="${path}"/>`).join("")}</svg>`;
