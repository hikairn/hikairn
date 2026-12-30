/** Whether the user asked for less movement on the screen. */
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
