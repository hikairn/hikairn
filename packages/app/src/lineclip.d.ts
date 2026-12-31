declare module "lineclip" {
  export function clipPolyline(
    points: number[][],
    bbox: [number, number, number, number],
  ): number[][][];
}
