import plugin from "tailwindcss/plugin";
import { FALL, NAME, STONES } from "./stones.ts";

/** Longest that the logo covers the page, when the map does not come, then how long it takes to leave, in milliseconds. */
const [LONGEST, LEAVES] = [6000, 250];

/** How the stones of the logo come one on the other, then its name. It is in the style sheet, as the site allows no style inside its pages. */
export default plugin(({ addBase, addUtilities }) => {
  addBase({ "@keyframes opening": { "0%, 95%": { opacity: "1" } }, "@keyframes leaving": { from: { opacity: "1" } } });
  addUtilities({
    ".falling": {
      animation: `enter ${FALL.duration}ms cubic-bezier(${FALL.easing}) backwards`,
      "--tw-enter-opacity": "0",
      "--tw-enter-translate-y": `${-FALL.height}px`,
      ...Object.fromEntries(STONES.map(({ delay }, i) => [`&:nth-child(${i + 1})`, { animationDelay: `${delay}ms` }])),
    },
    ".appearing": { animation: `enter ${FALL.duration}ms ${NAME.delay}ms backwards`, "--tw-enter-opacity": "0" },
    /** Covers the page while the app loads behind, until the map is there. Whoever wants no animation never sees it. */
    ".opening": { animation: `opening ${LONGEST}ms linear`, opacity: "0", pointerEvents: "none" },
    ".leaving": { animation: `leaving ${LEAVES}ms linear` },
  });
});
