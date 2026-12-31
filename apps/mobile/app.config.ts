import { readFileSync } from "node:fs";
import { join } from "node:path";
import { INK } from "@hikairn/app/colors";
import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * The tag that is published gives the version, and its number of publication goes up, as Android
 * only accepts a later one.
 */
const { GITHUB_REF_NAME: tag, GITHUB_RUN_NUMBER: build = 1 } = process.env;

/** Adds to `app.json` the colors of the site, which stay written in one place. */
export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
  const css = readFileSync(join(projectRoot, "../../packages/app/src/theme.css"), "utf8");
  const color = (block: string, name: string) => {
    const found = css
      .split(`\n${block} {`)[1]
      ?.split("}")[0]
      .match(new RegExp(`--${name}: (#\\w+);`));
    if (!found) throw new Error(`No --${name} in the ${block} block of theme.css`);
    return found[1];
  };
  const theme = (block: string) => ({
    background: color(block, "background"),
    foreground: color(block, "foreground"),
  });
  const themes = { light: theme(":root"), dark: theme('[data-theme="dark"]') };
  // Without an image, the system only shows the background. The logo is for `Cover.tsx`.
  const splash = (look: keyof typeof themes) => ({ backgroundColor: themes[look].background });

  return {
    ...(config as ExpoConfig),
    version: tag?.slice(1) ?? config.version,
    android: {
      ...config.android,
      versionCode: Number(build),
      adaptiveIcon: { ...config.android!.adaptiveIcon, backgroundColor: INK },
    },
    plugins: [
      ...config.plugins!,
      ["expo-splash-screen", { ...splash("light"), dark: splash("dark") }],
    ],
    extra: { themes },
  };
};
