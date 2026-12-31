import { float, terrariumShader } from "@hikairn/engine";
import {
  AT_ONE_METER,
  BENT_RADIUS,
  BEST,
  FADING,
  HAND,
  MAST,
  REACH,
  UNSURE,
  WAVE,
  WORST,
} from "./model.ts";
import { COARSE, PAD, SIZE } from "./tiles.ts";

/** Pixels across what is worked out, then across the squares whose weakest signal is known. */
export const WHOLE = SIZE + 2 * PAD;
export const BLOCK = 16;
/** Half a step of what the picture can tell, from the worst signal to the best. */
export const TOLD = 0.002;

const shared = `#version 300 es
precision highp float;
precision highp sampler2D;
/** Meters across a pixel of the relief. */
uniform float u_meters;
/** What the antennas drawn before already give, 0 being the worst signal that counts and 1 the best. */
uniform sampler2D u_known;

/** Signal on flat open ground, in the same way. Close to the antenna, it is over 1. */
float wholeSignal(float away) {
  return (${float(AT_ONE_METER - WORST)} - ${float(FADING)} * log(max(away, 1.0)))
    / ${float(BEST - WORST)};
}
/** Whether a signal is better than the known one, by enough to be told. */
bool better(float signal, float known) { return signal > known + ${float(TOLD)}; }`;

/** A square around each antenna, as far as it reaches. */
export const antennaShader = `${shared}
in vec2 corner;
/** In pixels of the relief from the corner of the picture. */
in vec2 antenna;
flat out vec2 v_antenna;

void main() {
  v_antenna = antenna + ${float(PAD * COARSE)};
  gl_Position = vec4(
    (v_antenna + corner * ${float(REACH)} / u_meters) / ${float(WHOLE * COARSE)} * 2.0 - 1.0,
    0.0, 1.0);
}`;

/**
 * Signal from an antenna, through what stands on the way: ITU-R P.526, where two crests count as
 * the single one that would hide as much (Bullington's method). Flat ground already takes its part
 * in the formula of the open country, so only what the relief adds is taken away. How far a crest
 * stands into the way is its height over the straight line, divided by the root of both parts of
 * the way.
 */
export const signalShader = `${shared}
/** Relief as Mapterhorn writes it, and where the picture starts in it. */
uniform sampler2D u_relief;
uniform vec2 u_corner;
flat in vec2 v_antenna;
out vec4 signal;

${terrariumShader}
float heightAt(vec2 pixel) {
  return heightOf(texelFetch(u_relief, ivec2(floor(pixel + u_corner + 0.5)), 0));
}

/**
 * Decibels lost over a crest, by how far it stands into the way. The numbers are those of the
 * recommendation.
 */
float crestLoss(float into) {
  float over = max(into, -0.78) - 0.1;
  float loss = max(6.9 + 8.686 * asinh(over), 0.0);
  return loss + (1.0 - exp(-loss / 6.0)) * 10.0;
}
/** How far a crest may stand into the way before more than this is lost, or a little further. */
float intoFor(float loss) {
  float least = loss - (1.0 - exp(-loss / 6.0)) * 10.0;
  return 0.1 + sinh((loss - (1.0 - exp(-least / 6.0)) * 10.0 - 6.9) / 8.686);
}
/**
 * How far flat ground stands into the way, by how much the Earth bulges: where it does the most,
 * found step by step from the place without a bulge.
 */
float flatInto(float bulge) {
  float ratio = ${float(MAST / HAND)};
  for (int i = 0; i < 3; i++)
    ratio = (${float(MAST)} + bulge * ratio * (1.0 - ratio) / ((1.0 + ratio) * (1.0 + ratio)))
      / ${float(HAND)};
  return (bulge * ratio / (1.0 + ratio) - ${float(MAST)} - ${float(HAND)} * ratio) / sqrt(ratio);
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec2 here = vec2(pixel * ${COARSE});
  vec2 way = here - v_antenna;
  float away = length(way) * u_meters;
  float whole = wholeSignal(away);
  float known = texelFetch(u_known, pixel, 0).r;
  if (whole <= 0.0 || !better(min(whole, 1.0), known)) discard;

  float ground = heightAt(v_antenna);
  float hand = heightAt(here) - ground + ${float(HAND)};
  // Four times how much the Earth rises over the straight line at its middle, as it falls away.
  float bulge = away * away / ${float(2 * BENT_RADIUS)};
  float wave = sqrt(${float(2 / WAVE)} / away);
  float flatLoss = crestLoss(flatInto(bulge) * wave);
  // Past this, the signal is not better than the known one.
  float most = intoFor((whole - known) * ${float(BEST - WORST)} + flatLoss) / wave;

  // Steepest ways up to a crest from both ends, over the straight line, then how far the worst one
  // stands into the way.
  vec2 steepest = vec2(-1e9);
  float into = -1e9;
  // From the phone on, as slopes close to it hide the most, so that the way is often left early.
  int steps = int(max(abs(way.x), abs(way.y)));
  for (int i = steps - 1; i > 0; i--) {
    float part = float(i) / float(steps);
    float both = part * (1.0 - part);
    float over = heightAt(v_antenna + way * part) - ground + bulge * both
      - mix(${float(MAST)}, hand, part);
    float share = inversesqrt(both);
    into = max(into, over * share);
    steepest = max(steepest, over * share * share * vec2(1.0 - part, part));
    if (into > most) discard;
  }
  // Out of sight: the crest is where the two steepest ways meet.
  if (steepest.x > 0.0) into = sqrt(steepest.x * steepest.y);
  // The best signal is cut there, so what is lost is taken from the whole one.
  signal = vec4(whole - max(crestLoss(into * wave) - flatLoss, 0.0) / ${float(BEST - WORST)});
}`;

export const screenShader = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

/** The weakest signal of each square. */
export const weakestShader = `${shared}
out vec4 weakest;
void main() {
  ivec2 start = ivec2(gl_FragCoord.xy) * ${BLOCK};
  float level = 1.0;
  for (int i = 0; i < ${BLOCK * BLOCK}; i++)
    level = min(level, texelFetch(u_known, start + ivec2(i % ${BLOCK}, i / ${BLOCK}), 0).r);
  weakest = vec4(level);
}`;

/** How much the color shows, more as the chance grows, around where antennas may really be. */
export const colorShader = `${shared}
out vec4 color;
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy) + ${PAD};
  float unsure = ${float(UNSURE / COARSE)} / u_meters;
  int around = min(int(ceil(2.0 * unsure)), ${PAD});
  vec2 sum = vec2(0.0);
  for (int row = -around; row <= around; row++) {
    for (int column = -around; column <= around; column++) {
      // The signal of each one is that of its first pixel of relief.
      vec2 way = vec2(column, row) - ${float((1 - 1 / COARSE) / 2)};
      float weight = exp(-dot(way, way) / (2.0 * unsure * unsure));
      sum += weight * vec2(texelFetch(u_known, here + ivec2(column, row), 0).r, 1.0);
    }
  }
  color = vec4(sum.x / sum.y);
}`;
