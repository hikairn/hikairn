/** From each zoom, the heights between two contour lines, then between two of the stronger ones, in metres. */
export const CONTOURS: Record<number, [every: number, strong: number]> = { 11: [200, 1000], 12: [100, 500], 13: [50, 250], 14: [20, 100], 15: [10, 50] };

const zooms = Object.keys(CONTOURS).map(Number);

/** Heights between the lines of a view, or nothing when it is too far for them. */
export const contoursAt = (zoom: number) => CONTOURS[Math.min(Math.floor(zoom), Math.max(...zooms))];
