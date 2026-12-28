# Rando

A worldwide hiking map that answers one question first: is this hike right for me, today?

Every trail is rated for technique and for exposure to a drop. A route adds effort, route finding and the conditions of the day. The relief is always in 3D, on the drawn map and on the photos alike.

[PRODUCT.md](PRODUCT.md) describes what the product must be, with the state of every feature. Read it before adding anything.

## Run it

Node 24 or later.

```sh
npm install
npm run dev      # http://localhost:4321, French under /fr/
npm test         # ratings and sun
npm run check    # types
npm run build    # static site in apps/web/dist
```

To open the site on the other devices of a [Tailscale](https://tailscale.com) network, and nowhere else, while `npm run dev` runs. It then follows every change by itself:

```sh
tailscale serve --bg --http=80 http://localhost:4321
```

Photos need a key of [ArcGIS Location Platform](https://location.arcgis.com), limited to basemaps. Put it in `apps/web/.env` as `PUBLIC_ESRI_KEY=`. It ends up in the page, so limit it to the addresses of the site.

## Layout

| Folder | Content |
|---|---|
| `packages/engine` | Technique, exposure, summaries, routing, GPX. Knows nothing of the map or the screen. |
| [`packages/scene`](packages/scene/README.md) | Lights a MapLibre map as a landscape. Knows nothing of hiking, of the interface or of where the data comes from. |
| `packages/app` | The whole interface, in React. `map` draws, `data` reads the sources, `panel` shows the results, `ui` holds the shared controls. |
| `apps/web` | Astro site that publishes the interface. |
| `tools/trees` | Draws the pictures of the trees, only needed to change them. Has its own packages. |

A phone app will reuse `packages/app` in a thin Expo shell.

## How a trail gets its rating

1. `data/trails.ts` reads the trails of a tile, in a worker, and joins those separated by a short road.
2. `data/relief.ts` gives the heights along and beside each trail.
3. `engine` keeps the mapped technique grade, or estimates one up to T4, then follows the slope on both sides to find how far a fall would go.
4. `map/TrailLayer.ts` paints the result on the ground.

An estimate is always shown as one, and a missing value is shown as unknown.

## How a picture is made

`map/createMap.ts` prepares MapLibre, which draws the ground as photos or as a map. `map/detail.ts` sets how fine the pictures are at each distance and keeps some ready for the next movement, `map/tiles.ts` chooses the tiles to load, `map/projections.ts` prepares the programs of MapLibre before they are needed, `map/contours.ts` which contour lines show, `map/gestures.ts` how the camera moves and stays above the ground, and `map/HikeMap.tsx` ties it all to the interface. `Scene.ts` in `packages/scene` then lights the result for each pixel of the screen, with the same rules for both.

In `packages/scene`, a file named `...Shaders.ts` holds what runs on the graphics card, and the file of the same name what runs it:

| File | Role |
|---|---|
| `Scene.ts`, `sceneShaders.ts` | Puts everything below together, for each frame |
| `Ground.ts`, `groundShaders.ts` | Follows the camera, and tells every shader how to read the ground around it |
| `Pieces.ts` | Relief, cover and photos around the camera, tile by tile, as the source gives them |
| `Lighting.ts`, `shadeShaders.ts` | What mountains and trees hide of the sun and of the sky, the light that slopes send back to each other, and the light that photos already hold, worked out once per place, a little in each picture as the graphics card keeps up |
| `Surface.ts` | Gives MapLibre the same relief as the light, trees and trails |
| `contourShader.ts` | Contour lines, drawn on the relief itself so that slopes never stretch them |
| `air.ts`, `airShaders.ts` | The sky and the air in between, one model from space to the ground |
| `Trees.ts`, `treeShaders.ts` | Trees close to the eye, each standing at a fixed place of the world, where and as high as measured |
| `canopy.ts` | The same trees from further away, looked for by each pixel along its line of sight |
| `Buildings.ts`, `buildingShaders.ts` | Buildings in relief, up to where they are too small to be seen |
| `slopes.ts` | Photos laid on slopes, which they only hold stretched, as they are taken from above |
| `light.ts`, `facets.ts` | Light that a place gets from the sun and from the sky, then the mean of all the slopes that a pixel holds |
| `contact.ts` | Shadows where trees touch the ground and each other, worked out on the screen |
| `exposure.ts`, `tone.ts`, `lens.ts` | The camera: how long it exposes, how it renders bright colours, how its lens spreads light |
| `water.ts`, `clouds.ts` | Lakes and seas, thin clouds |
| `view.ts`, `camera.ts` | From a pixel to a place of the world and back, on the globe as on the flat map |
| `edges.ts`, `sharpen.ts` | Smooth outlines, and the detail of the final picture |
| `programs.ts` | Compiles all the shaders at the same time in the background, so that the page never stops |
| `pictures.ts`, `square.ts`, `random.ts` | Tools shared by the others |

In `data`, a file named `....worker.ts` runs in the background. `photo.ts` draws the photos of the map there, with the same tones at every zoom, and `photoSun.ts` finds where the sun was when they were taken.

Trails come last, on the same relief, in the same light and the same air. They take only a part of the shade and of the haze, so that their colours can still be told apart.

The Earth is a globe up to zoom 11 and flat from zoom 12, because the graphics card places points to about 50 cm on a whole globe, too coarse for trees and trails. In between, what the curve would hide fades into the sky.

The "Realistic" switch turns off trees, the slopes finer than a pixel, haze, contact shadows, clouds, reflections and the exposure that follows the scene. The rest is the same scene, not a second one.

The look of the map and of the photos differs by a few values only, in `LOOKS` of `Ground.ts`. The strength of the air follows from them.

The air follows [Hillaire 2020](https://sebh.github.io/publications/egsr2020.pdf), and bright colours are held back as in [Khronos PBR Neutral](https://github.com/KhronosGroup/ToneMapping). The trees come from [ez-tree](https://github.com/dgreenheck/ez-tree) (MIT).

## Sources

| Need | Source |
|---|---|
| Base map | [OpenFreeMap](https://openfreemap.org) |
| Trails | [OpenStreetMap US](https://openstreetmap.us) |
| Relief | [Mapterhorn](https://mapterhorn.com) |
| Photos | [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) |
| Height of trees | [Canopy Height Maps v2](https://registry.opendata.aws/dataforgood-fb-forestsv2/) of Meta and the World Resources Institute (CC BY 4.0), read from [Source Cooperative](https://source.coop/tge-labs/meta-chm-v2) |
| Marked hikes | [Waymarked Trails](https://hiking.waymarkedtrails.org) |
| Search | [Photon](https://photon.komoot.io) |
| Weather | [Open-Meteo](https://open-meteo.com) |

Addresses are in `packages/app/src/data/sources.ts`. Check the terms of each source before publishing the site.

## Rules for the code

- One logic for the map and the photos, for every country and every zoom. Fix the rule, not the case.
- A fix removes the cause and is right for every input. Never hide a symptom.
- Simple, short code in English. Comments only give reasons the code cannot show.
- Established libraries before custom code.
- Measure or look at the result before calling a change done.
