import type { Map as MapLibre } from "maplibre-gl";

/** How the pixels of a drawing meet those that are there: they take their place. */
const REPLACE = [1, 0] as const;

/**
 * MapLibre draws its relief like glass. Where nothing is painted on the ground, a road on a slope behind it would show through.
 * Here only the nearest ground is kept, painted or not.
 */
export function makeReliefOpaque({ painter: { programCache } }: MapLibre) {
  const own = programCache.getProgram.bind(programCache);
  const opaque = new WeakSet<ReturnType<typeof own>>();
  programCache.getProgram = (variant) => {
    const program = own(variant);
    if (variant.name === "terrain" && !opaque.has(program)) {
      opaque.add(program);
      const draw = program.draw.bind(program);
      program.draw = (context, mode, depth, stencil, blending, ...rest) =>
        draw(context, mode, depth, stencil, { ...blending, blendFunction: [...REPLACE] }, ...rest);
    }
    return program;
  };
}
