// AssemblyScript, four pixels or colours at a time. Run `npm run build -w @hikairn/pixels` after any change.

/** Lowest and highest of the heights that were read last. */
export let low: f32 = 0;
export let high: f32 = 0;

/** First byte that is free for pictures. */
export function start(): usize {
  return (__heap_base + 15) & ~15;
}

/** Red, from 0 to 255, of four pixels. */
// @ts-ignore: decorator
@inline
function reds(pixels: usize): v128 {
  return v128.and(v128.load(pixels), i32x4.splat(0xff));
}

/** Reads Terrarium pixels as metres. The redder `sea` is, the closer to 0 they get. It is 0 when there is none. */
export function heights(pixels: usize, sea: usize, to: usize, count: i32): void {
  let least = f32x4.splat(Infinity);
  let most = f32x4.splat(-Infinity);
  for (let i = 0; i < count; i += 4) {
    const at = (<usize>i) << 2;
    const colours = v128.load(pixels + at);
    // Red counts for 256 m, green for 1 m and blue for 1/256 m. Together they fit in the 24 bits of a float.
    const green = v128.and(colours, i32x4.splat(0xff00));
    const blue = v128.and(i32x4.shr_u(colours, 16), i32x4.splat(0xff));
    const steps = v128.or(v128.or(i32x4.shl(reds(pixels + at), 16), green), blue);
    let metres = f32x4.sub(f32x4.mul(f32x4.convert_i32x4_s(steps), f32x4.splat(1.0 / 256.0)), f32x4.splat(32768));
    if (sea) metres = f32x4.mul(metres, f32x4.sub(f32x4.splat(1), f32x4.div(f32x4.convert_i32x4_s(reds(sea + at)), f32x4.splat(255))));
    v128.store(to + at, metres);
    least = f32x4.min(least, metres);
    most = f32x4.max(most, metres);
  }
  low = min(min(f32x4.extract_lane(least, 0), f32x4.extract_lane(least, 1)), min(f32x4.extract_lane(least, 2), f32x4.extract_lane(least, 3)));
  high = max(max(f32x4.extract_lane(most, 0), f32x4.extract_lane(most, 1)), max(f32x4.extract_lane(most, 2), f32x4.extract_lane(most, 3)));
}

/** Keeps only the red of pixels, 16 at a time. */
export function red(pixels: usize, to: usize, count: i32): void {
  for (let i = 0; i < count; i += 16) {
    const at = pixels + ((<usize>i) << 2);
    const first = i16x8.narrow_i32x4_u(reds(at), reds(at + 16));
    const last = i16x8.narrow_i32x4_u(reds(at + 32), reds(at + 48));
    v128.store(to + i, i8x16.narrow_i16x8_u(first, last));
  }
}

/**
 * Makes each colour of a square picture lighter or darker, by multiplying its distance to black over its distance to white. The gains, four
 * for each cell of a grid, belong to the middle of their cell, and are even in between. `faint` is what haze adds to any colour. `row` has
 * room for the gains of a row of pixels.
 */
export function tones(pixels: usize, gains: usize, row: usize, size: i32, across: i32, faint: f32): void {
  const cells = <f32>across / <f32>size;
  const wide = (<usize>across) << 4;
  for (let y = 0; y < size; y++) {
    const down = place(y, cells, across);
    const above = gains + <usize>min(<i32>down, across - 2) * wide;
    const low = f32x4.splat(down - <f32>min(<i32>down, across - 2));
    for (let x = 0; x < size; x++) {
      const aside = place(x, cells, across);
      const column = min(<i32>aside, across - 2);
      const left = above + ((<usize>column) << 4);
      const share = f32x4.splat(aside - <f32>column);
      const high = mix(v128.load(left), v128.load(left, 16), share);
      const under = mix(v128.load(left + wide), v128.load(left + wide, 16), share);
      v128.store(row + ((<usize>x) << 4), mix(high, under, low));
    }
    const line = pixels + ((<usize>(y * size)) << 2);
    for (let x = 0; x < size; x += 4) {
      const at = line + ((<usize>x) << 2);
      const by = row + ((<usize>x) << 4);
      const before = v128.load(at);
      const first = i16x8.extend_low_i8x16_u(before);
      const last = i16x8.extend_high_i8x16_u(before);
      const after = i8x16.narrow_i16x8_u(
        i16x8.narrow_i32x4_s(tone(i32x4.extend_low_i16x8_u(first), v128.load(by), faint), tone(i32x4.extend_high_i16x8_u(first), v128.load(by, 16), faint)),
        i16x8.narrow_i32x4_s(tone(i32x4.extend_low_i16x8_u(last), v128.load(by, 32), faint), tone(i32x4.extend_high_i16x8_u(last), v128.load(by, 48), faint)),
      );
      v128.store(at, v128.bitselect(before, after, i32x4.splat(0xff000000)));
    }
  }
}

/** Where a pixel is among the middles of the cells, from the first to the last. */
function place(pixel: i32, cells: f32, across: i32): f32 {
  return min(max((<f32>pixel + 0.5) * cells - 0.5, 0), <f32>(across - 1));
}

// @ts-ignore: decorator
@inline
function tone(colours: v128, gain: v128, faint: f32): v128 {
  const own = f32x4.convert_i32x4_s(colours);
  const black = f32x4.mul(gain, f32x4.add(own, f32x4.splat(faint)));
  const white = f32x4.sub(f32x4.splat(255 + faint), own);
  const after = f32x4.div(f32x4.sub(f32x4.mul(black, f32x4.splat(255 + faint)), f32x4.mul(white, f32x4.splat(faint))), f32x4.add(black, white));
  return i32x4.trunc_sat_f32x4_s(f32x4.nearest(after));
}

// @ts-ignore: decorator
@inline
function mix(from: v128, to: v128, share: v128): v128 {
  return f32x4.add(from, f32x4.mul(f32x4.sub(to, from), share));
}
