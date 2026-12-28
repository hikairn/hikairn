# Scene

Turns a [MapLibre](https://maplibre.org) map into a lit landscape: sun, sky, air, shadows, light sent back by the slopes, buildings, water, clouds and an exposure that follows the view. MapLibre draws flat colours as usual, and the scene lights the result for each pixel of the screen.

It knows nothing of hiking, of the interface or of where the data comes from. It asks for two things:

- A **source** (`GroundSource` in `source.ts`): heights, water, buildings, and one picture of the biomes of the Earth.
- A **look** (`Look` in `look.ts`): the colours of the ground where the map paints nothing, and its contour lines.

```ts
import { Ground, Scene } from "@rando/scene";

const ground = new Ground(source);
const scene = new Scene(ground);
map.addLayer(scene);

ground.set(null, look);         // The usual light, or a time in milliseconds
```

A layer of its own can draw on the same ground, with the same light: `Ground.uniforms`, `Ground.camera` and the shaders that `index.ts` exports give it all it needs. The trails of the app do so.
