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
| `packages/coverage` | Antennas and phone reception. `cut.ts` prepares the antennas, the rest works out the reception in the browser. |
| `packages/app` | The whole interface, in React. `map` draws, `data` reads the sources, `panel` shows the results, `ui` holds the shared controls. |
| `apps/web` | Astro site that publishes the interface. |

A phone app will reuse `packages/app` in a thin Expo shell.

## How a trail gets its rating

1. `data/trails.ts` reads the trails of a tile, in a worker, and joins those separated by a short road.
2. `data/relief.ts` gives the heights along and beside each trail.
3. `engine` keeps the mapped technique grade, or estimates one up to T4, then follows the slope on both sides to find how far a fall would go.
4. `data/trailTile.ts` writes the result as a vector tile, which the map draws like any other.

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

[MapLibre](https://maplibre.org) draws everything: the relief, the map, the photos, the sky, the haze, the contour lines, the trails and the buildings. The app only gives it a style and some tiles, so there is no rendering code to maintain. Before writing any, look for what MapLibre already does.

| File in `packages/app/src` | Role |
|---|---|
| `map/style.ts` | Every layer and every colour |
| `map/protocols.ts` | Tiles worked out in the browser, in the background: light, rated trails, reception, photos with even tones |
| `data/light.ts` | The light on a tile of relief at a given time, with the shadows of the mountains |
| `map/light.ts` | The sky, and the change from an hour to the next |
| `map/overlay.ts` | What the user looks at: hikes, route, stops, cursor |
| `map/createMap.ts` | The map with its controls |
| `map/gestures.ts`, `map/names.ts` | How the camera moves and stays above the ground, names without a fade |
| `map/HikeMap.tsx` | Ties it all to the interface |

Shadows are found in one pass over a tile, from the side of the sun on: the shadow of a pixel is that of the one before, or of its ground when that is higher, brought down by the slope of the light. What comes in from outside is read in the tile two zooms wider, worked out in the same way.

In `data`, a file named `....worker.ts` runs in the background.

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
