import { createElement, type ReactNode } from "react";
import { PAPER } from "../colors.ts";
import { type Strings, useI18n } from "../i18n.ts";
import { palettes } from "./style/index.ts";
import { BANDS } from "./style/lines.ts";
import { PLACES } from "./style/places.ts";

/** Width of a line in the legend, in pixels. */
const WIDTH = 4;

const PlaceSign = ({ kind }: { kind: string }) => (
  <svg viewBox="-9 -9 42 42" className="size-7 shrink-0" aria-hidden>
    <circle cx="12" cy="12" r="20" fill={PLACES[kind].color} />
    <g fill="none" stroke={PAPER} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      {PLACES[kind].drawing.map(([shape, about], i) => createElement(shape, { ...about, key: i }))}
    </g>
  </svg>
);

function LineSign({ kind }: { kind: keyof typeof BANDS }) {
  const { base, edge, mark, cap, dashes, wide } = BANDS[kind];
  const line = { x1: 3, x2: 25, y1: 14, y2: 14 };
  return (
    <svg viewBox="0 0 28 28" className="size-7 shrink-0" aria-hidden>
      {([[edge, WIDTH + 3], [base, WIDTH]] as const).map(([color, width]) => <line key={width} {...line} stroke={color} strokeWidth={width} strokeLinecap="round" />)}
      <line {...line} stroke={mark} strokeWidth={WIDTH * wide} strokeLinecap={cap} strokeDasharray={dashes.map((dash) => dash * WIDTH * wide).join(" ")} />
    </svg>
  );
}

/** What the signs of the map mean, read from what draws them. */
export function MapLegend() {
  const { t } = useI18n();
  const signs: Record<string, ReactNode> = Object.fromEntries([
    ...Object.keys(PLACES).map((kind) => [t.places[kind as keyof Strings["places"]], <PlaceSign key={kind} kind={kind} />]),
    ...(Object.keys(BANDS) as (keyof typeof BANDS)[]).map((kind) => [t.lines[kind], <LineSign key={kind} kind={kind} />]),
    [t.nationalPark, <span key="park" className="m-0.5 size-6 shrink-0 rounded-sm border-2" style={{ borderColor: palettes.light.park, background: `${palettes.light.park}40` }} />],
  ]);
  return <ul className="grid grid-cols-2 gap-x-4 gap-y-2">{Object.entries(signs).map(([name, sign]) => <li key={name} className="flex items-center gap-2 leading-tight">{sign}{name}</li>)}</ul>;
}
