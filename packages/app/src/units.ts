/**
 * Each kind of measure: its unit, and how many of what the app counts in it holds. The app counts
 * lengths in meters, speeds in km/h, rain in mm and weights in kg.
 */
const systems = {
  metric: {
    height: { unit: "m", size: 1 },
    distance: { unit: "km", size: 1000 },
    speed: { unit: "km/h", size: 1 },
    rain: { unit: "mm", size: 1, digits: 1 },
    snow: { unit: "cm", size: 0.01 },
    weight: { unit: "kg", size: 1 },
    /** Lengths under this one are written in the unit of heights, rounded to a step. */
    short: 995,
    step: 10,
    degrees: "°C",
    toDegrees: (celsius: number) => celsius,
  },
  imperial: {
    height: { unit: "ft", size: 0.3048 },
    distance: { unit: "mi", size: 1609.344 },
    speed: { unit: "mph", size: 1.609344 },
    rain: { unit: "in", size: 25.4, digits: 2 },
    snow: { unit: "in", size: 0.0254 },
    weight: { unit: "lb", size: 0.45359237 },
    short: 300,
    step: 50,
    degrees: "°F",
    toDegrees: (celsius: number) => celsius * 1.8 + 32,
  },
};

export type Units = keyof typeof systems;
export const measuresOf = (units: Units) => systems[units];

/**
 * Units of the country that the browser is set for. Among those of its languages, only the United
 * States hike in miles and feet.
 */
export const usualUnits = (): Units => (/-US\b/.test(navigator.language) ? "imperial" : "metric");
