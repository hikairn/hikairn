import { globSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * What the build of Android tells of the libraries that it put in the app, then where Gradle keeps
 * the description of each one.
 */
const LIST =
  process.argv[2] ?? "android/app/build/outputs/sdk-dependencies/release/sdkDependencies.txt";
const KEPT = join(
  process.env.GRADLE_USER_HOME ?? join(homedir(), ".gradle"),
  "caches/modules-2/files-2.1",
);
/** Where the site finds them, for its page of licenses. */
const WRITTEN = "../web/public/android-licenses.txt";

const LIBRARY = /groupId: "(.+?)"\s+artifactId: "(.+?)"\s+version: "(.+?)"/g;
const inside = (text: string, tag: string) =>
  [...text.matchAll(new RegExp(`<${tag}>(.*?)</${tag}>`, "gs"))].map(([, content]) =>
    content.trim(),
  );

/**
 * Names of the libraries under each license. Gradle does not keep those of Expo, which are among
 * the packages.
 */
const byLicense = new Map<string, string[]>();
for (const [, group, name, version] of readFileSync(LIST, "utf8").matchAll(LIBRARY)) {
  const [file] = globSync(`${KEPT}/${group}/${name}/${version}/*/*.pom`);
  if (!file) continue;
  const [first] = inside(readFileSync(file, "utf8"), "license");
  const license = first
    ? [...inside(first, "name"), ...inside(first, "url")].join("\n")
    : "License given on the page of each library, at mvnrepository.com";
  byLicense.set(license, [...(byLicense.get(license) ?? []), `${group}:${name} ${version}`]);
}
if (!byLicense.size) throw new Error("No library found.");
writeFileSync(
  WRITTEN,
  [...byLicense]
    .map(([license, names]) => `${names.sort().join("\n")}\n\n${license}`)
    .sort()
    .join(`\n\n${"-".repeat(40)}\n\n`),
);
