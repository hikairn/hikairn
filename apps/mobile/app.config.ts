import { readFileSync } from "node:fs";
import { join } from "node:path";
import { INK } from "@hikairn/app/colours";
import type { ConfigContext, ExpoConfig } from "expo/config";

/** Adds to `app.json` the colours of the site, which stay written in one place. */
export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
  const css = readFileSync(join(projectRoot, "../../packages/app/src/theme.css"), "utf8");
  const colour = (block: string, name: string) => {
    const found = css.split(`\n${block} {`)[1]?.split("}")[0].match(new RegExp(`--${name}: (#\\w+);`));
    if (!found) throw new Error(`No --${name} in the ${block} block of theme.css`);
    return found[1];
  };
  const theme = (block: string) => ({ background: colour(block, "background"), foreground: colour(block, "foreground") });
  const themes = { light: theme(":root"), dark: theme('[data-theme="dark"]') };
  // Without an image, the system only shows the background. The logo is for `Cover.tsx`.
  const splash = (look: keyof typeof themes) => ({ backgroundColor: themes[look].background });

  return {
    ...(config as ExpoConfig),
    android: { ...config.android, adaptiveIcon: { ...config.android!.adaptiveIcon, backgroundColor: INK } },
    plugins: [...config.plugins!, ["expo-splash-screen", { ...splash("light"), dark: splash("dark") }]],
    extra: { themes },
  };
};
