# Hikairn

![Visits](https://img.shields.io/badge/visits-0_in_30_days-dd7012)

A worldwide hiking map that answers one question first: is this hike right for me, today?

**[hikairn.com](https://hikairn.com)**, on the web and as an Android app.

- **Every trail is rated** for technique (T1 to T6) and for exposure to a drop (E0 to E4). An estimate is shown as one, and what is not known as unknown.
- **The mountains in 3D**, with their real light and shadows at any date and time, or a flat map.
- **Routes and marked hikes** within the limits that you choose, with their profile, duration, weather and GPX files.
- **Rain, gusts and snow** at the altitude of each place, with the slopes where avalanches can start.
- **Where phones find a network**, worked out from the antennas and the relief.
- **Webcams** of the whole world, each with a link to the site that shows it.
- **Walks recorded** with the screen off, in the app.
- **Free, without an account, advertising or tracking.** What you save stays on your device.

The ratings are computed. They never say that a hike is safe.

## Run it

Node 24 or later.

```sh
npm install
npm run dev      # http://localhost:4321
npm test
npm run check    # types
npm run lint
npm run build    # static site in apps/web/dist
```

A tag such as `v0.8.0` publishes the site, and the Android app when it changed. The workflows send the site to Cloudflare Pages with two secrets of the repository, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

## Layout

| Folder | Content |
|---|---|
| `packages/engine` | Ratings, routes and GPX, and the landscape renderer |
| `packages/coverage` | Phone reception |
| `packages/forecast` | Rain, gusts and snow, from the forecast of ECMWF |
| `packages/pixels` | Work on whole pictures, in WebAssembly |
| `packages/app` | The interface, in React and [MapLibre](https://maplibre.org) |
| `apps/web` | The site, in Astro |
| `apps/mobile` | The phone app, in Expo, which shows the site and records walks |

[PRODUCT.md](PRODUCT.md) holds the principles of the project and what comes next. Read it before changing anything.

## Sources

[OpenStreetMap](https://www.openstreetmap.org/copyright) through [OpenFreeMap](https://openfreemap.org), [OpenStreetMap US](https://openstreetmap.us) and [Photon](https://photon.komoot.io), [Mapterhorn](https://mapterhorn.com) for the relief and the photos, [Waymarked Trails](https://hiking.waymarkedtrails.org) for the marked hikes, [Open-Meteo](https://open-meteo.com) for the weather, [ECMWF](https://www.ecmwf.int/en/forecasts/datasets/open-data) (CC BY 4.0, changed to fit the relief) for the rain, the gusts and the snow on the map, and [OpenCelliD](https://opencellid.org) (CC BY-SA 4.0) for the antennas.

## License

Anyone may use, change and share this code, as long as it is not to make money: [PolyForm Noncommercial 1.0.0](LICENSE.md). The data of the map keeps the licenses of its sources.
