# Hikairn

A worldwide hiking map that answers one question first: is this hike right for me, today?

Every trail is rated for technique and for exposure to a drop. A route adds effort, route finding and the conditions of the day. The map is drawn in a few flat colors, over a relief that is always in 3D.

[PRODUCT.md](PRODUCT.md) describes what the product must be, with the state of every feature. Read it before adding anything.

## Run it

Node 24 or later.

```sh
npm install
npm run dev      # http://localhost:4321, French under /fr/
npm test         # ratings and sun
npm run lint     # likely mistakes
npm run check    # types
npm run antennas # phone antennas, to publish the site. Needs the GitHub command line
npm run build    # static site in apps/web/dist
```

To open the site on the other devices of a [Tailscale](https://tailscale.com) network, and nowhere else, while `npm run dev` runs. It then follows every change by itself:

```sh
tailscale serve --bg --http=80 http://localhost:4321
```

## Layout

| Folder | Content |
|---|---|
| `packages/engine` | Technique, exposure, summaries, routing and GPX. The separate `@hikairn/engine/scene` entry point draws the landscape. |
| `packages/pixels` | Work on whole pictures, with the SIMD of WebAssembly. Written in AssemblyScript. `npm install` builds it, and `npm run build -w @hikairn/pixels` does it again after a change. |
| `packages/coverage` | Antennas and phone reception. `cut.ts` prepares the antennas, the rest works out the reception in the browser. |
| `packages/app` | The whole interface, in React. `map` draws, `data` reads the sources, `panel` shows the results, `ui` holds the shared controls. |
| `apps/web` | Astro site that publishes the interface. |

A phone app will reuse `packages/app` in a thin Expo shell.

## How a trail gets its rating

1. `data/trails.ts` reads the trails of a tile, in a worker, and joins those separated by a short road.
2. `data/relief.ts` gives the heights along and beside each trail.
3. `engine` keeps the mapped technique grade, or estimates one up to T4, then follows the slope on both sides to find how far a fall would go.
4. `data/lines.ts` lays the result out for the graphics card, and `map/trails/TrailLayer.ts` draws it on the ground.

An estimate is always shown as one, and a missing value is shown as unknown.

## Where the hikes come from

`useHikes.ts` asks for the hikes of the place that is looked at, with their outlines, one tile at a time. `data/hikes.ts` reads the tiles of Waymarked Trails. The list, the names under the pointer and the choice in a touched point all read this one answer, so a hike in the list can always be seen on the map. `map/area.ts` tells which ground is looked at, as a tilted view goes on up to the horizon.

## How the phone reception is worked out

1. `.github/workflows/antennas.yml` cuts the antennas of the whole world into small files, once, and keeps them in a release of the repository. `npm run antennas` puts them in the site. While developing, those of the published site stand in for them.
2. `data/reception.worker.ts` loads the antennas and the relief around a place once the map is close enough.
3. `packages/coverage` works out the signal on the graphics card: how it fades with distance (Hata, open country, 800 MHz), then what crests take away (Bullington's method, ITU-R P.526). It does so in small pictures, those around the center of the view first, one place out of two along each side, as antennas are only known within 430 m. The worker keeps the pictures, so that coming back to a choice of networks works nothing out again.

It is an estimate, and the app says so. The antennas are those of [OpenCelliD](https://opencellid.org) in February 2021, all of them since its beginning, as [ClickHouse](https://clickhouse.com/docs/getting-started/example-datasets/cell-towers) publishes them. The site of OpenCelliD itself only gives the last 18 months, which leaves many valleys empty. In the Alps, the older copy covers 99 % of what the recent one does, and much more. A mast can have been taken down or put up since. OpenCelliD places an antenna at the mean of where phones heard it, so one that few phones heard is often misplaced. All of them are kept, with their operator and their technology, and the user chooses those that count: 4G and later at first.

## Publish it

The site is at https://hikairn.com. A tag publishes it: `git tag v0.8.1 && git push origin v0.8.1`. `.github/workflows/publish.yml` then tests and builds it, and puts it in the `site` branch, which Cloudflare Pages shows as it is. No key is needed: Cloudflare is linked to the repository. A push without a tag publishes nothing.

## The phone app

The same workflow builds and signs the app when what it holds itself has changed, and keeps it in a release. The site gives it as `/hikairn.apk`, and offers it to those who come with an Android phone. The key is in two secrets of the repository, `APP_KEY` (the key file in base64) and `APP_KEY_PASSWORD`. Android only accepts an update signed with the same key, so a lost key means that everyone has to install the app again. An app built on a computer with `npm run apk` is signed for tests only.

## How a picture is made

[MapLibre](https://maplibre.org) handles the camera, map tiles, labels and controls. The app supplies heights, water and buildings through `packages/app/src/data/workshop.ts`. The landscape renderer lives in `packages/engine/src/scene`.

| Renderer files | Role |
|---|---|
| `Tiles.ts` | Loads the tiles in view and forgets the others, for the relief, the buildings, the trails and the reception |
| `Ground.ts`, `Windows.ts`, `Pieces.ts` | Keep the relief around the camera and load what casts shadows into the view |
| `view.ts` | Places everything on the globe, at any zoom, in meters from the center of the view |
| `Pace.ts` | Shares out the work between the pictures, as much in each as the graphics card can do in time |
| `Lighting.ts`, `shadeShaders.ts` | Trace rays toward the sun and gather light from the sky and neighboring slopes |
| `air.ts`, `airShaders.ts` | Compute sky color and the light scattered between the camera and the ground |
| `Surface.ts`, `contourShader.ts` | Draw the relief and its contour lines |
| `Scene.ts`, `sceneShaders.ts`, `tone.ts` | Combine the light, surface colors and atmosphere before applying exposure |

The app chooses the trails with `map/trails/TrailTiles.ts`, puts them on the graphics card with `map/trails/TrailShapes.ts` and draws them with `map/trails/TrailLayer.ts` and `map/trails/trailShaders.ts`. They use the same terrain and camera as the landscape. Their width is measured on the screen.

## Sources

| Need | Source |
|---|---|
| Base map | [OpenFreeMap](https://openfreemap.org) |
| Trails | [OpenStreetMap US](https://openstreetmap.us) |
| Relief | [Mapterhorn](https://mapterhorn.com) |
| Photos | [Mapterhorn](https://mapterhorn.com), about 10 m per pixel everywhere |
| Marked hikes | [Waymarked Trails](https://hiking.waymarkedtrails.org) |
| Antennas | [OpenCelliD](https://opencellid.org), CC BY-SA 4.0, copied by [ClickHouse](https://clickhouse.com) |
| Names of operators | [mcc-mnc-list](https://www.npmjs.com/package/mcc-mnc-list), MIT |
| Search | [Nominatim](https://nominatim.org) |
| Weather | [Open-Meteo](https://open-meteo.com) |

Addresses are in `packages/app/src/data/sources.ts`. Check the terms of each source before publishing the site.

## Rules for the code

- One logic for every country and every zoom. Fix the rule, not the case.
- A fix removes the cause and is right for every input. Never hide a symptom.
- Simple, short code in English. Comments only give reasons the code cannot show.
- Established libraries before custom code.
- Measure or look at the result before calling a change done.
