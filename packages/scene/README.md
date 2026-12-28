# Scene

Turns a [MapLibre](https://maplibre.org) map into a lit landscape: sun, sky, air, shadows, light sent back by the slopes, trees, water, clouds and an exposure that follows the view. MapLibre draws the ground as usual, whether photos or a drawn map, and the scene lights the result for each pixel of the screen.

It knows nothing of hiking, of the interface or of where the data comes from. It asks for two things:

- A **source** (`GroundSource` in `source.ts`): heights, what covers the ground, and the photos that the map shows.
- A **look** (`Look` in `look.ts`): the usual colours of the map, how pale it is, and its contour lines.

```ts
import { Ground, Scene } from "@rando/scene";

const ground = new Ground(source);
const scene = new Scene(ground);
map.addLayer(scene);

ground.set(null, look);         // The usual light, or a time in milliseconds
scene.setRealistic(false);      // Without trees, haze, clouds and reflections
```

A layer of its own can draw on the same ground, with the same light: `Ground.uniforms`, `Ground.camera` and the shaders that `index.ts` exports give it all it needs. The trails of the app do so.
