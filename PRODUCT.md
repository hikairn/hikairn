# Hikairn: what the product must be

This document is the reference for the features, their state and the principles of the project. It is updated in the same commit as the code it describes.

**State**: **Done**, **Partly**, **To do**, **Later** (not before the rest works), **Dropped**.

## 1. The idea

A worldwide hiking map that answers one question before all others:

> Is this hike right for me, today?

It answers with the difficulty, the exposure to a drop and the conditions of the day. It is also so beautiful that one opens it just to look at the mountains. On the phone, it will then follow and record the outing.

**What it is not**: a social network, a satnav for cars or cities, a skin over an existing app.

## 2. Principles

These come before any feature. A feature that breaks them is not added.

### 2.1 Everything is simple and unified

- **One logic for the map and the photos.** Relief, light, shadows, sky, trails, names, gestures and settings are the same. Only the picture laid on the ground changes. A flaw seen in one mode is fixed in the shared rule.
- **One rule for the whole world.** The code does not treat a country, a massif or a zoom level apart.
- **As few sources as possible, of the highest quality.** The ideal is one source per need. Never a chain of a hundred cases with fallbacks.
- **A case per country is the very last resort**, once a single source has been searched for and ruled out. It then goes through the same path as the rest, looks the same, and is removed as soon as a single source can replace it.
- **One component per role.** The same thing has the same shape, place and behaviour everywhere.
- **Nothing moves without a reason.** An options bar keeps its shape, the camera does not jump, a place keeps its look when the view turns or comes closer. Nothing that opens or appears pushes something else away.
- **Little on the screen**, the detail on demand.

### 2.2 Never hide a problem

- **A fix serves everyone. This is the most important rule here.** There are no isolated fixes. Before a flaw is corrected, one looks for everything that shares its cause, and corrects the mechanism that they have in common, so that all of them get better at once. When no such mechanism exists and several parts do the same work each on their own, the fix is to give them one. This holds for speed and memory as much as for looks and behaviour.

  **Example: the tiles.** What is the same for everyone is written once, and does everything that does not depend on the use: it fetches a tile, keeps it, decodes it, waits for its turn, gives up when nobody looks at it any more, and asks again after a failure. Each use then only says two things: which tiles it needs, and what it makes of them.

  | Use | Needs | Makes |
  |---|---|---|
  | Ground | relief, water | heights for the relief and the light |
  | Buildings | base map | walls and roofs |
  | Trails | trails, relief | lines and their levels |
  | Routes | trails, relief | the best way |
  | Satellite | photos | pictures with even tones |

  What is kept follows the same idea. What the map draws is kept as long as it is in view, with half as much around it (`SPARE`), whoever draws it. What only serves to prepare it shares a single memory in each worker, limited in bytes (`once`).

  When moving is slow, nobody makes the trails faster on their side, then the ground on its side. The shared part is corrected, and the ground, the trails, the routes, the photos, the phone and the computer all gain. A new use, such as snow, is one more line in this table, not one more way to load tiles.

- **A fix removes the cause.** It never covers the symptom, in any situation. A patch that makes a flaw less visible is refused, even when it works on screen.
- **A fix makes sense on paper first.** For movement, light, geometry or ratings, the rule is stated in one sentence and is mathematically right for every input, not only for the view where the flaw was seen. No tuned constant that only suits one place.
- **A fix is measured.** The flaw is reproduced, measured, corrected, then measured again, with other places and other angles.
- **When the ideal is not found, the search goes on.** The gap is written down in section 15 with what was tried, and looked at again later. A mediocre answer is never presented as the final one.

### 2.3 The code is excellent

- Clean, short, easy to maintain and to read without comments. Everything is in English: names, files, comments, commits, documents. Only the texts shown to users are translated.
- The general rule rather than the exception. When an exception seems needed, the rule is probably wrong.
- Well-known, maintained libraries rather than code written again.
- The hiking calculations are independent of the screen. The landscape renderer has its own entry point in `engine`.
- No dead code, no option that nobody uses.

### 2.4 Fast

- Everything loads on the fly, with no account and no download.
- Movement stays smooth: 60 images per second on an ordinary computer, without a hitch when crossing a ridge.
- Speed comes from the architecture, not from local tricks.

### 2.5 Free, for everyone

- No subscription, no advertising, no tracking.
- No source with a quota that would break the map as the number of users grows.
- No paid service and no publication without Félix's agreement.

### 2.6 Honest about safety

- The app never says that a hike is safe.
- Missing data shows. It reads "unknown", never "nothing to report".
- When in doubt, the rating is the most severe one.
- An estimate is told apart from a surveyed value.

## 3. Beauty

The goal is a sober map, so beautiful that one wants to go there, and as smooth on a phone as on a computer. Strava is the minimum acceptable level. Speed comes first: an effect that slows the map down on a phone is not worth having.

| No. | The map must | State |
|---|---|---|
| LOOK-1 | Show the relief in 3D from the globe down to the trail, or a real flat map that asks less of a phone, with one button | Done |
| LOOK-2 | Show a round Earth from afar | Done |
| LOOK-3 | Have a sky and a horizon that follow the time | Done |
| LOOK-4 | Cast the real shadows of the mountains for a chosen date and time | Done |
| LOOK-5 | Have a default light that gives volume: sun, deep and slightly blue shadows, darker hollows | Done |
| LOOK-6 | Give depth with a haze far away, tied to true distance | Done, from the camera to each visible slope |
| LOOK-7 | Keep the ground detailed and natural up close, even where the photo is coarse | Partly: fine relief, but coarse photos and cliffs stay soft |
| LOOK-8 | Keep the same photo colours from one country, flight or zoom level to the next, without seams | Partly: one rule for all zoom levels and flights, but the edge of a flight can still show inside a photo |
| LOOK-9 | Draw trails that belong to the ground instead of lying on it | Done |
| LOOK-10 | Make water alive: reflected sky, glint of the sun | Partial, water reflects the sky |
| LOOK-11 | Show the clouds of the day without hiding what one is looking for | To do |
| LOOK-12 | Show the seasons | Dropped, no suitable source |
| LOOK-13 | Need no setting to be fast | Done |
| LOOK-14 | Look like a real photo | Dropped, too heavy for phones |

Limits: nothing excessive, trails always readable, the same effects on the map and on the photos, and no effect that changes how data reads. A detail added for beauty must never pass for information, and no rating depends on it.

The landscape, contour lines and paths share the same relief. The sky and the air in front of each slope share the same sun direction and exposure.

The light comes from a real place in the sky. Unless a time is chosen, the sun is where it stands two hours before noon in summer at that latitude, so mountains are lit from the south east in Europe and from the north east in New Zealand.

The camera follows one rule: the ground is solid. When the camera would come too close, the ground pushes it straight up, and it never turns it nor changes the zoom.

Each zoom of the photos only adds the details that the one before could not show, and its broad tones stay those of the zoom before. Nothing in this rule knows who gives the photos.

## 4. Difficulty and exposure, the heart of the product

### 4.1 Five axes, never an average

| Axis | Question | Scale |
|---|---|---|
| Technique | Do I need my hands, or a sure foot? | T1 to T6 (Swiss Alpine Club) |
| Exposure | What happens if I fall? | E0 to E4 |
| Effort | Can I keep going? | Distance, climb, duration |
| Route finding | Will I find the way? | Obvious, needs attention, hard to find |
| Conditions of the day | Does today change anything? | Nothing to report, caution, not advised, unknown |

| No. | The app must | State |
|---|---|---|
| DIF-1 | Give a technique grade to every stretch: the one in OpenStreetMap, or else an estimate capped at T4 | Done |
| DIF-2 | Rate a hike by its hardest passage, with its length | Done |
| DIF-3 | Explain the rating in sentences: where, how many metres, why | Done |
| DIF-4 | Show the hardest passage in one gesture | Done |
| DIF-5 | Tell a surveyed grade from an estimated one (≥ sign) | Done |
| DIF-6 | Point out a grade that the relief strongly contradicts | Done |
| DIF-7 | Filter trails and hikes by maximum technique and exposure | Done |
| DIF-8 | Find a route that stays within these limits | Done |
| DIF-9 | When nothing fits, say which limit would be needed and show the route | Done |
| DIF-10 | Offer a personal profile: pace, technique, exposure | Partly: limits are kept, not the pace |
| DIF-11 | Correct a rating after an outing and recalibrate the estimates | To do |
| DIF-12 | Validate the ratings on 10 hikes done by Félix | To do, high priority |

### 4.2 Exposure to a drop

Exposure measures the consequences of a fall, not how hard the walking is.

| Level | In plain words | Likely height of the fall or slide |
|---|---|---|
| E0 | No drop | Under 2 m |
| E1 | Low | 2 to 5 m |
| E2 | Marked, unpleasant with a fear of heights | 5 to 15 m |
| E3 | High, a fall is serious | 15 to 50 m |
| E4 | Very high, a fall is probably fatal | Over 50 m |

These thresholds are a starting point to calibrate.

| No. | The app must | State |
|---|---|---|
| EXP-1 | Colour every trail and route by exposure | Done |
| EXP-2 | Say on which side the drop is | Done |
| EXP-3 | Give the total length and the longest passage | Done |
| EXP-4 | State the precision of the relief used | Done |
| EXP-5 | On coarse relief, give only a proved minimum (≥) and leave the rest unknown | Done |
| EXP-6 | Report known cables, ladders and equipped passages | Done |
| EXP-7 | Offer a way to avoid E2 and above | Done, through the exposure limit |
| EXP-8 | Show exposure as a layer, even away from trails | To do |
| EXP-9 | Warn during the walk before an exposed passage | To do, phone |

Always stated in the app: the relief shows neither the width of the trail, nor a handrail, nor an overhang. Trees hide the drop without making it less dangerous.

## 5. Map

| No. | The app must | State |
|---|---|---|
| MAP-1 | Work everywhere in the world, on the fly | Done |
| MAP-2 | Show trails, shaded relief, contour lines, summits, huts and water | Done |
| MAP-3 | Colour trails by technique, exposure or slope, one at a time | Done |
| MAP-4 | Offer a sharp photo view everywhere, without a quota that gets in the way | Partly, see section 11 |
| MAP-5 | Let one choose the date and time to see the sun and the shadows | Done |
| MAP-6 | Search for a place, a summit, a hut | Done |
| MAP-7 | Give the altitude, slope and rating of a touched point | Done |
| MAP-8 | Show the short roads that connect two trails, so that loops are visible | Done |
| MAP-9 | "Walk" a route in 3D | To do |
| MAP-10 | Keep a steady camera: when dragging, the ground follows the hand on one level plane, whatever the relief under the pointer | Done |
| MAP-11 | Use icons for the settings, with a legend of fixed size | Done |
| MAP-12 | Colour marked hikes along their whole length, on tracks and roads too | Done |
| MAP-13 | Show a chosen hike as a whole, with its start, its finish and its direction, the other trails being faint | Done |
| MAP-14 | Show where the user is and where the phone points to, and turn the map with the phone | Written, to be tried on a phone |

## 6. Routes and hikes

| No. | The app must | State |
|---|---|---|
| ROU-1 | Create a route by touching the start, stops and end | Done |
| ROU-2 | Suggest loops by duration, climb and limits | To do |
| ROU-3 | Show a coloured elevation profile tied to the map | Done |
| ROU-4 | Import and export GPX | Done |
| ROU-5 | Rate an imported GPX like a route made in the app | Done |
| ROU-6 | Find the marked hikes of an area and sort them by difficulty, duration, distance | Done |
| ROU-7 | Compare two variants | To do |
| ROU-8 | Share a route with a plain link | To do |
| ROU-9 | Let a route use the roads between two trails | To check: they are drawn, their use in routing has not been verified |
| ROU-10 | Move, insert and remove the stops of a route, go back to the start or the same way back | Done |
| ROU-11 | Join stops that are far apart, whatever the map shows | Done |
| ROU-12 | Keep hikes and routes on the device, without an account | Done |

## 7. Conditions of the day

| No. | The app must | State |
|---|---|---|
| WEA-1 | Give the hourly weather at the start and at the highest point | Done |
| WEA-2 | Separate low, middle and high cloud, and say if the summit may be in cloud | Done |
| WEA-3 | Show the estimated snow depth and the freezing level | Done |
| WEA-4 | Show official warnings with their source and time | Partly: links only |
| WEA-5 | Show the avalanche bulletin of the massif | Partly: links only |
| WEA-6 | Keep official warnings apart from computed ones | Done |
| WEA-7 | Say that the grade no longer applies on snow | Done |
| WEA-8 | Match the weather to the expected time at each place | To do |
| WEA-9 | Show clouds and snow on the map with a time slider | To do |
| WEA-10 | Notify of a good window or a warning for a saved hike | Later |

## 8. Mobile coverage

| No. | The app must | State |
|---|---|---|
| NET-1 | Show the estimated reception, per operator | Partly: all operators together, from the antennas of OpenCelliD and the relief |
| NET-2 | Use official maps where they exist | To do |
| NET-3 | Elsewhere, estimate from the known masts and the relief | To do |
| NET-4 | Show on the profile where the signal is lost | To do |
| NET-5 | State the level of confidence | To do |
| NET-6 | Measure the real reception, with consent | Later |

Permanent warning: a covered area does not guarantee that the rescue services can be reached.

## 9. Tracking and recording (phone)

| No. | The app must | State |
|---|---|---|
| REC-1 | Record with the screen off and without a network | Written, to be tried on a real walk |
| REC-2 | Lose nothing if the app closes or the battery dies | Written, to be tried: each position is saved at once |
| REC-3 | Pause, resume, finish | Done |
| REC-4 | Show the track, position, distance, climb, descent, time, energy and what is left | Partly: not what is left |
| REC-5 | Export the track as GPX | Done |
| REC-6 | Keep a history with statistics and a map | Done, on the device |
| REC-7 | Warn when leaving the route | Written, to be tried on a real walk |
| REC-8 | Choose between precision and battery life | To do |
| REC-9 | Compare the plan with what happened | To do |
| REC-10 | Pin photos where they were taken | Later |
| REC-11 | Send an outing to Strava | Later |

A website cannot record with the screen off, so this part only exists in the app. The site will show the history.

## 10. Offline, account and privacy

| No. | The app must | State |
|---|---|---|
| OFF-1 | Work at once, without a download or an account | Done |
| OFF-2 | Keep what has already been seen, and open without a network | Done: the site keeps its own files and the last tiles seen |
| OFF-3 | Download a route and its surroundings in one gesture | To do, in the app rather than on the site |
| OFF-4 | Download a region, with its size shown first | To do, in the app |
| OFF-5 | Include the map, relief, difficulty and exposure | To do |
| OFF-6 | Show the age of the last forecast received | To do |
| OFF-7 | Manage and delete downloads | To do |
| OFF-8 | Give the local emergency number and the exact position offline | To do |
| PRI-1 | Work without an account | Done |
| PRI-2 | Keep data on the device by default | Done |
| PRI-3 | Sync phone and site | Dropped: everything stays on the device, and hikes move from one to the other as GPX files |
| PRI-4 | Export and delete everything easily | To do, with the history |
| PRI-5 | Contain neither advertising nor tracking | Done |

## 11. Sources

| Need | Source | Access |
|---|---|---|
| Base map | OpenStreetMap through OpenFreeMap | No key |
| Trails | OpenStreetMap through OpenStreetMap US | No key, low-volume non-commercial use: to replace with our own tiles before a real launch |
| Relief | Mapterhorn | No key, hosting offered by Cloudflare |
| Photos | Mapterhorn, about 10 m per pixel everywhere | No key |
| Antennas | OpenCelliD, February 2021 | No key, CC BY-SA 4.0, kept with the site |
| Marked hikes | Waymarked Trails | No key, terms to check before publication |
| Search | Nominatim | No key, one search a second for all users, none while typing |
| Weather | Open-Meteo | No key, 10,000 calls a day, non-commercial |

Photos of Esri are sharper, but every visit would use a shared quota. They are kept in the branch `esri-photos`.

## 12. Interface

- Black and white, neutral. Colour is reserved for the data on the map.
- shadcn/ui components, icons for the settings, French and English, light and dark themes.
- No middle dot or long dash, no small text above titles, no decorative gradient, no glass effect, no cards in cards, no emoji as icons, no duplicate information or button.
- A button says what it does. No technical jargon in the app.
- A safety warning is short, but is never removed.

## 13. Architecture

- `packages/engine`: difficulty, exposure, routes and a separate landscape renderer.
- `packages/pixels`: work on whole pictures, in WebAssembly.
- `packages/coverage`: antennas and phone reception.
- `packages/app`: the whole interface, written once in React.
- `apps/web`: Astro, which publishes the interface on the web.
- `apps/mobile`: a thin Expo app that shows the published site, which keeps itself on the phone, and records walks with the screen off. The site asks and the app answers, with the messages of `engine/src/outing.ts`.

## 14. Order of work

1. Photos: even colours, no quota.
2. Beauty: light, depth, detailed ground, water.
3. Validation of the ratings on 10 of Félix's hikes.
4. Routes: loops, sharing by link, "Walk".
5. Official warnings and avalanche bulletins.
6. Publication, after checking the terms of every source.
7. Phone: recording, history, offline.
8. Mobile coverage, then the rest.

## 15. Open problems

What is not good enough yet, and what is known about it. Each entry stays until the real answer is found.

- **Sharp photos for many users.** Open photos of the whole world are 10 m per pixel in most countries.
- **Relief of far mountains.** In Nepal, the Atlas, the Elbrus and on Mount Kenya, Mapterhorn is about 14 m per pixel, so faces look soft and exposure stays unknown there.
- **Cliffs.** Everything is painted on the ground from above, so lines and photos stretch on a steep face.
- **Trails for a large audience.** The current server only allows low-volume use, and forbids downloading areas for offline use. We need our own tiles, also for OFF-3 and OFF-4.

## 16. Decided

- **The app is for the public.** Every source must therefore allow many users, or be replaced before the launch.
- **Winter matters.** Snowshoeing and ski touring come after the summer ratings are validated, because a winter rating is a different question.

| No. | In winter, the app must | State |
|---|---|---|
| WIN-1 | Show marked snowshoe and ski touring routes | To do |
| WIN-2 | Rate them on their own scales, never with the summer grades | To do |
| WIN-3 | Show the slopes where avalanches start, from 30°, and the ground below them | To do |
| WIN-4 | Put the official avalanche bulletin first, and never replace it by a computed value | To do |
