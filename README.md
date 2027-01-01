<p align="center">
  <img src="https://hikairn.com/favicon.svg" alt="Hikairn logo" width="128">
</p>

<h1 align="center">Hikairn</h1>

<p align="center">A worldwide hiking map, on the web and as an Android app.<br>
It shows how hard and how exposed the trails are, with the conditions of the day.</p>

<p align="center">
  <a href="https://hikairn.com">Open the map</a> |
  <a href="https://hikairn.com/hikairn.apk">Android app</a> |
  <a href="PRODUCT.md">Principles</a>
</p>

<p align="center">
  <a href="https://hikairn.com"><img src="https://img.shields.io/badge/Visits-155_in_30_days-dd7012?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IndoaXRlIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI%2BPHBhdGggZD0iTTIuMDYyIDEyLjM0OGExIDEgMCAwIDEgMC0uNjk2IDEwLjc1IDEwLjc1IDAgMCAxIDE5Ljg3NiAwIDEgMSAwIDAgMSAwIC42OTYgMTAuNzUgMTAuNzUgMCAwIDEtMTkuODc2IDAiPjwvcGF0aD48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSIzIj48L2NpcmNsZT48L3N2Zz4%3D" alt="Visits in the last 30 days"></a>
  <a href="https://github.com/hikairn/hikairn/actions/workflows/publish.yml"><img src="https://img.shields.io/github/actions/workflow/status/hikairn/hikairn/publish.yml?label=Publish&logo=githubactions&logoColor=white" alt="Publish status"></a>
  <a href="https://github.com/hikairn/hikairn/actions/workflows/forecast.yml"><img src="https://img.shields.io/github/actions/workflow/status/hikairn/hikairn/forecast.yml?label=Forecast&logo=githubactions&logoColor=white" alt="Forecast status"></a>
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/License-PolyForm_Noncommercial-blue?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IndoaXRlIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI%2BPHBhdGggZD0iTTEyIDN2MTgiPjwvcGF0aD48cGF0aCBkPSJtMTkgOCAzIDhhNSA1IDAgMCAxLTYgMHpWNyI%2BPC9wYXRoPjxwYXRoIGQ9Ik0zIDdoMWExNyAxNyAwIDAgMCA4LTIgMTcgMTcgMCAwIDAgOCAyaDEiPjwvcGF0aD48cGF0aCBkPSJtNSA4IDMgOGE1IDUgMCAwIDEtNiAwelY3Ij48L3BhdGg%2BPHBhdGggZD0iTTcgMjFoMTAiPjwvcGF0aD48L3N2Zz4%3D" alt="License: PolyForm Noncommercial 1.0.0"></a>
</p>

---

## Features

- Trails rated for technique (T1 to T6), as mapped in OpenStreetMap, and for exposure to a drop (E0 to E4), which is computed from the relief. Missing data is shown as unknown.
- A 3D view of the mountains with the light and shadows of any date and time, and a flat map
- Routes and marked hikes within the limits that you choose, with their profile, duration, weather and GPX files
- Rain, clouds, gusts and snow at the altitude of each place, and the slopes where avalanches can start
- A map of where phones find a network, computed from the antennas and the relief
- Webcams around the world, with a link to the site of each one
- Recording of your walks with the screen off, in the Android app

Hikairn is free and works without an account, advertising or tracking. Your hikes and settings then stay on your device.

The computed exposure has not been checked on the ground yet, so a good rating does not mean that a hike is safe.

---

## Run it

You need Node 24 or later.

```sh
npm install
npm run dev      # http://localhost:4321
npm test
npm run check    # types
npm run lint     # rules, and lines of 100 characters at most
npm run format   # puts the files in shape
npm run build    # static site in apps/web/dist
```

A tag such as `v0.8.0` publishes the site, and the Android app when it changed. The forecast, the antennas and the webcams each have a site of their own, which their workflow sends when they change. The workflows need these secrets of the repository: `CLOUDFLARE_API_TOKEN`, which can edit Cloudflare Pages, and the server of the accounts with its database, `CLOUDFLARE_ANALYTICS_TOKEN`, which can only read the visits, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_ZONE_ID`, then `APP_KEY` and `APP_KEY_PASSWORD`, which sign the Android app. If this key is lost, everyone has to install the app again.

A push that changes the code of the antennas, the forecast or the webcams computes them again. When their result stays the same, write `[same data]` in the message of the last commit to skip this.

---

## Layout

| Folder | Content |
|---|---|
| `packages/engine` | Ratings, routes and GPX, and the landscape renderer |
| `packages/coverage` | Phone reception |
| `packages/forecast` | Rain, storms, temperature, clouds, gusts and snow, from the forecast of the German weather service |
| `packages/wasm` | The heaviest work, in WebAssembly: pictures, relief and falls from the trails |
| `packages/app` | The interface, in React and [MapLibre](https://maplibre.org) |
| `apps/web` | The site, in Astro |
| `apps/api` | The server of the accounts, a Cloudflare Worker with its database and its store of traces |
| `apps/mobile` | The phone app, in Expo, which shows the site and records walks |

The principles of the project and its next steps are in [PRODUCT.md](PRODUCT.md), which is worth reading before you change the code.

---

## Sources

[OpenStreetMap](https://www.openstreetmap.org/copyright) through [OpenFreeMap](https://openfreemap.org), [OpenStreetMap US](https://openstreetmap.us) and [Photon](https://photon.komoot.io), [Mapterhorn](https://mapterhorn.com) for the relief and the photos, [Waymarked Trails](https://hiking.waymarkedtrails.org) for the marked hikes, [Open-Meteo](https://open-meteo.com) for the weather, [Deutscher Wetterdienst](https://www.dwd.de/EN/ourservices/opendata/opendata.html) (CC BY 4.0, changed to fit the relief) for the rain, the storms, the temperature, the clouds, the gusts and the snow on the map, and [OpenCelliD](https://opencellid.org) (CC BY-SA 4.0) for the antennas. The signs of the map come from [Pinhead](https://pinhead.ink), in the public domain.

---

## License

You may use, change and share this code for noncommercial purposes, under the [PolyForm Noncommercial 1.0.0](LICENSE.md) license. The data of the map keeps the licenses of its sources.
