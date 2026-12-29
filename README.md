# Rando

A worldwide hiking map that answers one question first: is this hike right for me, today?

Every trail is rated for technique and for exposure to a drop. A route adds effort, route finding and the conditions of the day. The map is drawn in a few flat colours, over a relief that is always in 3D.

[PRODUCT.md](PRODUCT.md) describes what the product must be, with the state of every feature. Read it before adding anything.

## Run it

Node 24 or later.

```sh
npm install
npm run antennas # phone antennas, see below. Needs the GitHub command line
npm run dev      # http://localhost:4321, French under /fr/
npm test         # ratings and sun
npm run check    # types
npm run build    # static site in apps/web/dist
```

To open the site on the other devices of a [Tailscale](https://tailscale.com) network, and nowhere else, while `npm run dev` runs. It then follows every change by itself:

```sh
tailscale serve --bg --http=80 http://localhost:4321
```

## Layout

| Folder | Content |
|---|---|
| `packages/engine` | Technique, exposure, summaries, routing, GPX. Knows nothing of the map or the screen. |
| [`packages/scene`](packages/scene/README.md) | Lights a MapLibre map as a landscape. Knows nothing of hiking, of the interface or of where the data comes from. |
| `packages/coverage` | Antennas and phone reception. `cut.ts` prepares the antennas, the rest works out the reception in the browser. |
| `packages/app` | The whole interface, in React. `map` draws, `data` reads the sources, `panel` shows the results, `ui` holds the shared controls. |
| `apps/web` | Astro site that publishes the interface. |

A phone app will reuse `packages/app` in a thin Expo shell.

## How a trail gets its rating

1. `data/trails.ts` reads the trails of a tile, in a worker, and joins those separated by a short road.
2. `data/relief.ts` gives the heights along and beside each trail.
3. `engine` keeps the mapped technique grade, or estimates one up to T4, then follows the slope on both sides to find how far a fall would go.
4. `map/TrailLayer.ts` paints the result on the ground.

An estimate is always shown as one, and a missing value is shown as unknown.

## Where the hikes come from

`useHikes.ts` asks Waymarked Trails for the hikes of the place that is looked at, with their outlines. The list, the names under the pointer and the choice in a touched point all read this one answer, so a hike in the list can always be seen on the map. `map/area.ts` tells which ground is looked at, as a tilted view goes on up to the horizon.

## How the phone reception is worked out

1. `.github/workflows/antennas.yml` cuts the antennas of the whole world into small files, once, and keeps them in a release of the repository. `npm run antennas` puts them in the site.
2. `data/reception.worker.ts` loads the antennas and the relief around a place once the map is close enough.
3. `packages/coverage` works out the signal on the graphics card: how it fades with distance (Hata, open country, 800 MHz), then what crests take away (Bullington's method, ITU-R P.526).

It is an estimate, and the app says so. The antennas are those of [OpenCelliD](https://opencellid.org) in February 2021, all of them since its beginning, as [ClickHouse](https://clickhouse.com/docs/getting-started/example-datasets/cell-towers) publishes them. The site of OpenCelliD itself only gives the last 18 months, which leaves many valleys empty. In the Alps, the older copy covers 99 % of what the recent one does, and much more. A mast can have been taken down or put up since. OpenCelliD places an antenna at the mean of where phones heard it, so one that stands alone, with no other within 500 m, is left out: it is often misplaced.

## Publish it

The site is at https://rando-4fn.pages.dev. `.github/workflows/publish.yml` publishes it on Cloudflare Pages at each change of `main`. It needs two secrets in the repository: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. By hand, after `npm run build`:

```sh
npx wrangler pages deploy apps/web/dist --project-name=rando --branch=main
```

## How a picture is made

`map/createMap.ts` prepares MapLibre, `map/style.ts` holds every colour, `map/detail.ts` sets how fine the pictures are at each distance and keeps some ready for the next movement, `map/tiles.ts` chooses the tiles to load, `map/projections.ts` prepares the programs of MapLibre before they are needed, `map/contours.ts` which contour lines show, `map/gestures.ts` how the camera moves and stays above the ground, `map/names.ts` shows names without a fade, `map/opaque.ts` keeps what is behind a slope from showing through, and `map/HikeMap.tsx` ties it all to the interface. `Scene.ts` in `packages/scene` then lights the result for each pixel of the screen.

In `packages/scene`, a file named `...Shaders.ts` holds what runs on the graphics card, and the file of the same name what runs it:

| File | Role |
|---|---|
| `Scene.ts`, `sceneShaders.ts` | Puts everything below together, for each frame |
| `Ground.ts`, `groundShaders.ts` | Follows the camera, and tells every shader how to read the ground around it |
| `Pieces.ts` | Relief and water around the camera, tile by tile, as the source gives them |
| `Lighting.ts`, `shadeShaders.ts` | What mountains hide of the sun and of the sky, and the light that slopes send back to each other, worked out once per place, a little in each picture as the graphics card keeps up |
| `Surface.ts` | Gives MapLibre the same relief as the light and the trails |
| `contourShader.ts` | Contour lines, drawn on the relief itself so that slopes never stretch them |
| `air.ts`, `airShaders.ts` | The sky and the air in between, one model from space to the ground |
| `Buildings.ts`, `buildingShaders.ts` | Buildings in relief, up to where they are too small to be seen |
| `light.ts`, `facets.ts` | Light that a place gets from the sun and from the sky, then the mean of all the slopes that a pixel holds |
| `contact.ts` | Shadows where buildings touch the ground and each other, worked out on the screen |
| `exposure.ts`, `tone.ts`, `lens.ts` | The camera: how long it exposes, how it renders bright colours, how its lens spreads light |
| `water.ts`, `clouds.ts` | Lakes and seas, thin clouds |
| `view.ts`, `camera.ts` | From a pixel to a place of the world and back, on the globe as on the flat map |
| `edges.ts`, `sharpen.ts` | Smooth outlines, and the detail of the final picture |
| `programs.ts` | Compiles all the shaders at the same time in the background, so that the page never stops |
| `pictures.ts`, `square.ts`, `random.ts` | Tools shared by the others |

In `data`, a file named `....worker.ts` runs in the background.

Trails come last, on the same relief, in the same light and the same air. They take only a part of the shade and of the haze, so that their colours can still be told apart.

The Earth is a globe up to zoom 11 and flat from zoom 12, because the graphics card places points to about 50 cm on a whole globe, too coarse for trails. In between, what the curve would hide fades into the sky.

Both themes and the photos are the same scene with another palette. Everything else follows from them: in the usual light, bare ground is exposed so that it shows in the colour that was chosen for it.

The air follows [Hillaire 2020](https://sebh.github.io/publications/egsr2020.pdf), and bright colours are held back as in [Khronos PBR Neutral](https://github.com/KhronosGroup/ToneMapping).

## Sources

| Need | Source |
|---|---|
| Base map | [OpenFreeMap](https://openfreemap.org) |
| Trails | [OpenStreetMap US](https://openstreetmap.us) |
| Relief | [Mapterhorn](https://mapterhorn.com) |
| Photos | [Mapterhorn](https://mapterhorn.com), about 10 m per pixel everywhere |
| Marked hikes | [Waymarked Trails](https://hiking.waymarkedtrails.org) |
| Antennas | [OpenCelliD](https://opencellid.org), CC BY-SA 4.0, copied by [ClickHouse](https://clickhouse.com) |
| Search | [Photon](https://photon.komoot.io) |
| Weather | [Open-Meteo](https://open-meteo.com) |

Addresses are in `packages/app/src/data/sources.ts`. Check the terms of each source before publishing the site.

## Rules for the code

- One logic for every country and every zoom. Fix the rule, not the case.
- A fix removes the cause and is right for every input. Never hide a symptom.
- Simple, short code in English. Comments only give reasons the code cannot show.
- Established libraries before custom code.
- Measure or look at the result before calling a change done.
