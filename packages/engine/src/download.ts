import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** Runs a program to its end, and fails as it does. */
export const run = promisify(execFile);

/** It fails on any error, and asks again for a file that no longer comes for a minute. */
const USUAL =
  "--fail --silent --show-error --location --retry 5 --retry-all-errors --speed-time 60".split(" ");
/**
 * Loads an address into a file, for the scripts that make our data. As a program of its own, it
 * goes on while they work something out.
 */
export const download = (address: string, file: string, ...options: string[]) =>
  run("curl", [...USUAL, "--output", file, ...options, address]);
