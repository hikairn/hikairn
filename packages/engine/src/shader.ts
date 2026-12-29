/** A number as shaders write it. */
export const float = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));
