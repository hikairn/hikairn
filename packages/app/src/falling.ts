import plugin from "tailwindcss/plugin";
import { FALL, NAME, STONES } from "./stones.ts";

/** How the stones of the logo come one on the other, then its name. It is in the style sheet, as the site allows no style inside its pages. */
export default plugin(({ addUtilities }) => addUtilities({
  ".falling": {
    animation: `enter ${FALL.duration}ms cubic-bezier(${FALL.easing}) backwards`,
    "--tw-enter-opacity": "0",
    "--tw-enter-translate-y": `${-FALL.height}px`,
    ...Object.fromEntries(STONES.map(({ delay }, i) => [`&:nth-child(${i + 1})`, { animationDelay: `${delay}ms` }])),
  },
  ".appearing": { animation: `enter ${FALL.duration}ms ${NAME.delay}ms backwards`, "--tw-enter-opacity": "0" },
}));
