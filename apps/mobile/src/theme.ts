/** Colours of the site, for what shows around it or in its place. */
export const themes = {
  light: { background: "#ffffff", foreground: "#141414" },
  dark: { background: "#1b1b1b", foreground: "#f5f5f5" },
};
export type Theme = (typeof themes)[keyof typeof themes];
