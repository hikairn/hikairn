/**
 * Makes each colour of a square picture lighter or darker, and leaves black and white as they are. There are gains for the three colours in
 * each cell of a grid. They belong to the middle of their cell, and are even in between. This is done away from the graphics card: the
 * pixels are read again for the light of the scene, and getting them back from there stops everything that it draws.
 */
export function changeTones(pixels: Uint8ClampedArray, gains: Float32Array) {
  const size = Math.sqrt(pixels.length / 4);
  const across = Math.sqrt(gains.length / 3);
  const places = Array.from({ length: size }, (_, i) => {
    const place = Math.min(Math.max(((i + 0.5) / size) * across - 0.5, 0), across - 1);
    const cell = Math.min(Math.floor(place), across - 2);
    return { cell, part: place - cell };
  });
  const row = new Float32Array(across * 3);
  places.forEach(({ cell, part }, y) => {
    for (let i = 0; i < row.length; i++) {
      const [above, below] = [gains[cell * row.length + i], gains[(cell + 1) * row.length + i]];
      row[i] = above + (below - above) * part;
    }
    for (let x = 0; x < size; x++) {
      const { cell: left, part: aside } = places[x];
      const at = (y * size + x) * 4;
      for (let colour = 0; colour < 3; colour++) {
        const first = row[left * 3 + colour];
        const gain = first + (row[left * 3 + 3 + colour] - first) * aside;
        const own = pixels[at + colour];
        pixels[at + colour] = (gain * own * 255) / (255 + (gain - 1) * own);
      }
    }
  });
}
