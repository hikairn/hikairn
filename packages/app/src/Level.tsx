import { colourOf, inkOn } from "./colours.ts";

/** Grade or exposure written on its colour, such as T3 or E2. */
export function Level({ scale, level, prefix = "" }: { scale: "T" | "E"; level: number | null; prefix?: string }) {
  const step = level === null ? -1 : scale === "T" ? level - 1 : level;
  return (
    <span
      className="inline-grid h-6 min-w-8 place-items-center rounded-sm px-2 text-xs font-semibold whitespace-nowrap"
      style={{ background: colourOf(step), color: inkOn(step) }}
    >
      {prefix}{scale}{level ?? "?"}
    </span>
  );
}
