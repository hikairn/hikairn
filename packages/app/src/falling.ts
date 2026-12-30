import plugin from "tailwindcss/plugin";
import { FALL, NAME, STONES } from "./stones.ts";

/** Once the logo is whole, how long it stands, then how long it takes to leave, in milliseconds. */
const [STANDS, LEAVES] = [500, 250];
const OPENING = NAME.delay + FALL.duration + STANDS + LEAVES;

/** How the stones of the logo come one on the other, then its name. It is in the style sheet, as the site allows no style inside its pages. */
export default plugin(({ addBase, addUtilities }) => {
  addBase({ "@keyframes opening": { [`0%, ${(100 * (OPENING - LEAVES)) / OPENING}%`]: { opacity: "1" } } });
  addUtilities({
    ".falling": {
      animation: `enter ${FALL.duration}ms cubic-bezier(${FALL.easing}) backwards`,
      "--tw-enter-opacity": "0",
      "--tw-enter-translate-y": `${-FALL.height}px`,
      ...Object.fromEntries(STONES.map(({ delay }, i) => [`&:nth-child(${i + 1})`, { animationDelay: `${delay}ms` }])),
    },
    ".appearing": { animation: `enter ${FALL.duration}ms ${NAME.delay}ms backwards`, "--tw-enter-opacity": "0" },
    /** Covers the page for the same time at each opening, while the app loads behind. Whoever wants no animation never sees it. */
    ".opening": { animation: `opening ${OPENING}ms linear`, opacity: "0", pointerEvents: "none" },
  });
});
