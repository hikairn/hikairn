import { AT_ONE_METRE, BENT_RADIUS, BEST, FADING, HAND, MAST, REACH, UNSURE, WAVE, WORST } from "./model.ts";
import { COLOUR, PAD, SHOWN, SIZE } from "./tiles.ts";

/** Pixels across what is worked out, then across the squares whose weakest signal is known. */
export const WHOLE = SIZE + 2 * PAD;
export const BLOCK = 32;

const number = (value: number) => value.toFixed(6);

const shared = `#version 300 es
precision highp float;
precision highp sampler2D;
/** Metres across a pixel. */
uniform float u_metres;
/** What the antennas drawn before already give, 0 being the worst signal that counts and 1 the best. */
uniform sampler2D u_known;

/** Signal on flat open ground, in the same way. */
float inTheOpen(float away) {
  return min((${number(AT_ONE_METRE - WORST)} - ${number(FADING)} * log(max(away, 1.0))) / ${number(BEST - WORST)}, 1.0);
}
/** Whether a signal is better than the known one, by more than what the picture can tell. */
bool better(float signal, float known) { return signal > known + 0.002; }`;

/** A square around each antenna, as far as it reaches. It is left out when nothing in it could be better: in towns, most of them. */
export const antennaShader = `${shared}
/** The weakest known signal of each square. */
uniform sampler2D u_squares;
in vec2 corner;
in vec2 antenna;
flat out vec2 v_antenna;

void main() {
  float reach = ${number(REACH)} / u_metres;
  vec2 place = antenna + ${PAD}.0;
  v_antenna = place;
  ivec2 first = ivec2(max(floor((place - reach) / ${BLOCK}.0), 0.0));
  ivec2 last = min(ivec2(floor((place + reach) / ${BLOCK}.0)), textureSize(u_squares, 0) - 1);
  bool useful = false;
  for (int row = first.y; row <= last.y && !useful; row++) {
    for (int column = first.x; column <= last.x && !useful; column++) {
      vec2 start = vec2(column, row) * ${BLOCK}.0;
      vec2 gap = max(max(start - place, place - start - ${BLOCK}.0), 0.0);
      useful = better(inTheOpen(length(gap) * u_metres), texelFetch(u_squares, ivec2(column, row), 0).r);
    }
  }
  gl_Position = useful ? vec4((place + corner * reach) / ${WHOLE}.0 * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
}`;

/**
 * Signal from an antenna, through what stands on the way: ITU-R P.526, where two crests count as the single one that would hide as much
 * (Bullington's method). Flat ground already takes its part in the formula of the open country, so only what the relief adds is taken away.
 */
export const signalShader = `${shared}
/** Relief as Mapterhorn writes it, with more pixels on each side. */
uniform sampler2D u_relief;
uniform int u_margin;
flat in vec2 v_antenna;
out vec4 signal;

float heightAt(vec2 pixel) { return dot(texelFetch(u_relief, ivec2(pixel) + u_margin, 0).rgb, vec3(65280.0, 255.0, 255.0 / 256.0)) - 32768.0; }

/** Decibels lost over a crest, by how far it stands into the way. */
float crestLoss(float into) {
  float over = max(into, -0.78) - 0.1;
  float loss = max(6.9 + 8.686 * log(sqrt(over * over + 1.0) + over), 0.0);
  return loss + (1.0 - exp(-loss / 6.0)) * 10.0;
}

void main() {
  vec2 here = floor(gl_FragCoord.xy);
  vec2 way = here - v_antenna;
  float away = length(way) * u_metres;
  float open = inTheOpen(away);
  if (open <= 0.0 || !better(open, texelFetch(u_known, ivec2(here), 0).r)) discard;

  // Heights are counted from the ground under the antenna, on an Earth that falls away from it.
  float ground = heightAt(v_antenna);
  float hand = heightAt(here) - ground + ${number(HAND)} - away * away / ${number(2 * BENT_RADIUS)};
  float flatHand = ${number(HAND)} - away * away / ${number(2 * BENT_RADIUS)};
  // Steepest ways up to a crest from both ends, then how far the worst one stands into the way, with the relief and without it.
  vec2 steepest = vec2(-1e9);
  vec2 into = vec2(-1e9);
  int steps = int(max(abs(way.x), abs(way.y)));
  for (int i = 1; i < steps; i++) {
    float part = float(i) / float(steps);
    vec2 ends = away * vec2(part, 1.0 - part);
    float fall = ends.x * ends.x / ${number(2 * BENT_RADIUS)};
    float height = heightAt(floor(v_antenna + way * part + 0.5)) - ground - fall;
    steepest = max(steepest, (height - vec2(${number(MAST)}, hand)) / ends);
    into = max(into, (vec2(height, -fall) - mix(vec2(${number(MAST)}), vec2(hand, flatHand), part)) * sqrt(2.0 * away / (${number(WAVE)} * ends.x * ends.y)));
  }
  if (${number(MAST)} + steepest.x * away > hand) {
    // Out of sight: the crest is where the two steepest ways meet.
    float at = (hand - ${number(MAST)} + steepest.y * away) / (steepest.x + steepest.y);
    into.x = (${number(MAST)} + steepest.x * at - mix(${number(MAST)}, hand, at / away)) * sqrt(2.0 * away / (${number(WAVE)} * at * (away - at)));
  }
  // The best signal is cut there, so what is lost is taken from the whole one.
  float whole = (${number(AT_ONE_METRE - WORST)} - ${number(FADING)} * log(max(away, 1.0))) / ${number(BEST - WORST)};
  signal = vec4(whole - max(crestLoss(into.x) - crestLoss(into.y), 0.0) / ${number(BEST - WORST)});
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
  for (int i = 0; i < ${BLOCK * BLOCK}; i++) level = min(level, texelFetch(u_known, start + ivec2(i % ${BLOCK}, i / ${BLOCK}), 0).r);
  weakest = vec4(level);
}`;

/** How much the colour shows, more as the chance grows, around where antennas may really be. Pictures start from the top, and screens from the bottom. */
export const colourShader = `${shared}
out vec4 colour;
void main() {
  ivec2 here = ivec2(int(gl_FragCoord.x), ${SIZE - 1} - int(gl_FragCoord.y)) + ${PAD};
  float unsure = ${number(UNSURE)} / u_metres;
  int around = min(int(ceil(2.0 * unsure)), ${PAD});
  vec2 sum = vec2(0.0);
  for (int row = -around; row <= around; row++) {
    for (int column = -around; column <= around; column++) {
      float weight = exp(-float(row * row + column * column) / (2.0 * unsure * unsure));
      sum += weight * vec2(texelFetch(u_known, here + ivec2(column, row), 0).r, 1.0);
    }
  }
  colour = ${number(SHOWN)} * sum.x / sum.y * vec4(${COLOUR.map((value) => number(value / 255))}, 1.0);
}`;
