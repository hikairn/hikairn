import type { ReactNode } from "react";
import { PAPER } from "../colors.ts";
import { type Strings, useI18n } from "../i18n.ts";
import { LegendRow } from "./LegendRow.tsx";
import { palettes } from "./style/index.ts";
import { BANDS, nameOfLine } from "./style/lines.ts";
import { CORNER, EDGE, PLACES, placing, SIZE } from "./style/places.ts";

/**
 * Side of the drawings, then the width of a line and how much shorter its dashes are than on the
 * map, to show several of them.
 */
const [SIDE, WIDTH, SHORTER] = [SIZE + 2 * EDGE, 4, 0.4];
/**
 * All have the white edge that they have on the map. It shows on a dark panel, and a thin shadow
 * makes it show on a light one.
 */
const Sign = ({ children }: { children: ReactNode }) => (
  <svg
    viewBox={`${-EDGE} ${-EDGE} ${SIDE} ${SIDE}`}
    className="size-6 shrink-0 overflow-visible drop-shadow-[0_0_0.75px_rgb(0_0_0/0.8)]"
    strokeLinejoin="round"
    aria-hidden
  >
    {children}
  </svg>
);

function PlaceSign({ kind }: { kind: string }) {
  const { sign, color, plate } = PLACES[kind];
  const { inset, scale } = placing(PLACES[kind]);
  const drawing = { d: sign, transform: `translate(${inset} ${inset}) scale(${scale})` };
  return (
    <Sign>
      {plate ? (
        <rect
          width={SIZE}
          height={SIZE}
          rx={CORNER}
          fill={color}
          stroke={PAPER}
          strokeWidth={2 * EDGE}
          paintOrder="stroke"
        />
      ) : (
        <path {...drawing} stroke={PAPER} strokeWidth={(2 * EDGE) / scale} />
      )}
      <path {...drawing} fill={plate ? PAPER : color} />
    </Sign>
  );
}

function LineSign({ kind }: { kind: keyof typeof BANDS }) {
  const { base, edge, mark, dashes, line, marks } = BANDS[kind];
  const [on, off] = dashes.map((dash) => Math.max(dash * WIDTH * marks * SHORTER, 1.2));
  const strokes = [
    { stroke: PAPER, strokeWidth: WIDTH * line + 4 },
    // The marks may go further than the line, and have the same white edge.
    {
      stroke: PAPER,
      strokeWidth: WIDTH * marks + 2,
      strokeDasharray: `${on + 2} ${off - 2}`,
      strokeDashoffset: 1,
    },
    { stroke: edge, strokeWidth: WIDTH * line + 2 },
    { stroke: base, strokeWidth: WIDTH * line },
    { stroke: mark, strokeWidth: WIDTH * marks, strokeDasharray: `${on} ${off}` },
  ];
  return (
    <Sign>
      {strokes.map((stroke, i) => (
        <path key={i} d={`M${1 - EDGE} ${SIZE / 2}h${SIDE - 2}`} {...stroke} />
      ))}
    </Sign>
  );
}

/** What the signs of the map mean, read from what draws them. Those that share a name look the same. */
export function MapLegend() {
  const { t } = useI18n();
  const { park } = palettes.light;
  const signs = [
    ...Object.keys(PLACES).map((kind) => ({
      name: t.places[kind as keyof Strings["places"]],
      kind,
      sign: <PlaceSign kind={kind} />,
    })),
    ...(Object.keys(BANDS) as (keyof typeof BANDS)[]).map((kind) => ({
      name: t.lines[kind],
      kind: nameOfLine(kind),
      sign: <LineSign kind={kind} />,
    })),
    {
      name: t.nationalPark,
      kind: "park",
      sign: (
        <Sign>
          <rect
            width={SIZE}
            height={SIZE}
            rx={CORNER}
            fill={PAPER}
            stroke={PAPER}
            strokeWidth={2 * EDGE}
          />
          <rect
            x="1"
            y="1"
            width={SIZE - 2}
            height={SIZE - 2}
            rx={CORNER - 1}
            fill={park}
            fillOpacity={0.3}
            stroke={park}
            strokeWidth="2"
          />
        </Sign>
      ),
    },
  ];
  const rows = Map.groupBy(signs, ({ name }) => name);
  // Every row has room for two lines, as some names take them in most languages.
  return (
    <ul className="-mx-2 grid grid-cols-2 text-xs/4">
      {[...rows].map(([name, same]) => (
        <LegendRow key={name} names={same.map(({ kind }) => kind)} className="h-9">
          {same[0].sign}
          {name}
        </LegendRow>
      ))}
    </ul>
  );
}
