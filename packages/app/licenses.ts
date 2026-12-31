import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

interface Package {
  name: string;
  version: string;
  license?: string;
  dependencies?: Record<string, string>;
}

/**
 * Folder of an installed package, as Node finds it from another folder, or `null` when it is not
 * installed here.
 */
function folderOf(name: string, from: string): string | null {
  const folder = join(from, "node_modules", name);
  if (existsSync(join(folder, "package.json"))) return realpathSync(folder);
  return from === dirname(from) ? null : folderOf(name, dirname(from));
}

/** License files of a package, as its authors wrote them. */
const textOf = (folder: string) =>
  readdirSync(folder, { withFileTypes: true })
    .filter((file) => file.isFile() && /^(licen[cs]e|copying|notice)/i.test(file.name))
    .map(({ name }) => readFileSync(join(folder, name), "utf8").trim())
    .join("\n\n");

/**
 * Names, versions and licenses of some packages and of all that they need, then those of `alone`
 * without what they need. Packages with the same text share it. Our own have none.
 */
export function noticesOf(names: string[], alone: string[] = [], from = process.cwd()) {
  const seen = new Set<string>();
  const byText = new Map<string, Set<string>>();
  const add = (name: string, near: string, all: boolean) => {
    const folder = folderOf(name, near);
    if (!folder || seen.has(folder)) return;
    seen.add(folder);
    const {
      version,
      license,
      dependencies = {},
    } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as Package;
    if (!name.startsWith("@hikairn/")) {
      const text = textOf(folder);
      byText.set(
        text,
        (byText.get(text) ?? new Set()).add(`${name} ${version}${license ? ` (${license})` : ""}`),
      );
    }
    if (all) for (const other of Object.keys(dependencies)) add(other, folder, true);
  };
  for (const name of names) add(name, from, true);
  for (const name of alone) add(name, from, false);
  return [...byText]
    .map(([text, packages]) => [[...packages].sort().join("\n"), text].filter(Boolean).join("\n\n"))
    .sort()
    .join(`\n\n${"-".repeat(40)}\n\n`);
}
