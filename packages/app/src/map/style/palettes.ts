import { INK, PAPER } from "../../colors.ts";

/**
 * Flat colors, shaded by the light on the relief. `air` is the light of the sky and of the haze, 1
 * being that of the day.
 */
export const palettes = {
  light: {
    air: 1,
    bare: "#d6d0bf",
    snow: "#fbfcfe",
    sand: "#dccfae",
    ice: "#e9eef2",
    wood: "#8c9f7b",
    grass: "#b7c29f",
    rock: "#b9b3a8",
    town: "#c1b7a8",
    water: "#6a93ad",
    building: "#a3998b",
    road: "#f4f1ea",
    roadEdge: "#9d9587",
    contour: "#7a5f42",
    ink: "#20262e",
    halo: "#fbfaf5",
    waterInk: "#1d5a78",
    park: "#00803a",
    parkInk: "#00662e",
  },
  dark: {
    air: 0.15,
    bare: "#3b3b37",
    snow: "#a9b1b8",
    sand: "#4a4336",
    ice: "#727b80",
    wood: "#2e3a32",
    grass: "#3b4338",
    rock: "#454540",
    town: "#4a4944",
    water: "#2c4b58",
    building: "#5e5c57",
    road: "#7d7b75",
    roadEdge: "#262724",
    contour: "#9a8867",
    ink: "#f2f2ee",
    halo: "#141513",
    waterInk: "#a9d3e2",
    park: "#1f6b34",
    parkInk: "#8fcf9b",
  },
  /**
   * Photos cover the ground, so `bare` is only their usual tone, which sets how long they are
   * exposed and shows until they come.
   */
  satellite: {
    air: 1,
    bare: "#7d7a68",
    snow: "#f4f7fa",
    building: "#8d867b",
    contour: "#f4f1ea",
    ink: PAPER,
    halo: INK,
    waterInk: "#cfe6f0",
    park: "#4fd068",
    parkInk: "#c6efb9",
  },
};
export type Palette = keyof typeof palettes;
