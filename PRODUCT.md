# Rando: what the product must be

This document is the reference for the features, their state and the principles of the project. It brings together the first specification (`cahier-des-charges-appli-rando (1).md`), the plan (`plan-appli-rando.md`) and everything decided since. When they disagree, this document wins. It is updated in the same commit as the code it describes.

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

- **A fix removes the cause.** It never covers the symptom, in any situation. A patch that makes a flaw less visible is refused, even when it works on screen.
- **A fix makes sense on paper first.** For movement, light, geometry or ratings, the rule is stated in one sentence and is mathematically right for every input, not only for the view where the flaw was seen. No tuned constant that only suits one place.
- **A fix is measured.** The flaw is reproduced, measured, corrected, then measured again, with other places and other angles.
- **When the ideal is not found, the search goes on.** The gap is written down in section 15 with what was tried, and looked at again later. A mediocre answer is never presented as the final one.

### 2.3 The code is excellent

- Clean, short, easy to maintain and to read without comments. Everything is in English: names, files, comments, commits, documents. Only the texts shown to users are translated.
- The general rule rather than the exception. When an exception seems needed, the rule is probably wrong.
- Well-known, maintained libraries rather than code written again.
- The calculations (`engine`) know nothing of the map or the screen, and the rendering (`scene`) knows nothing of hiking.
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

The goal is to come close to what an engine like Unreal Engine shows, in a browser: mountains so beautiful that one wants to go there. Strava is the minimum acceptable level.

| No. | The map must | State |
|---|---|---|
| LOOK-1 | Show the relief in 3D at all times, without a button, from the globe down to the trail | Done |
| LOOK-2 | Show a round Earth from afar | Done |
| LOOK-3 | Have a sky and a horizon that follow the time | Done |
| LOOK-4 | Cast the real shadows of the mountains for a chosen date and time | Done |
| LOOK-5 | Have a default light that gives volume: sun, soft shadows, darker hollows | Done |
| LOOK-6 | Give the depth of real air, tied to true distance and stable when the view moves | Done |
| LOOK-7 | Keep the ground detailed and natural up close, even where the photo is coarse | Partly: fine relief, trees and contact shadows, but coarse photos and cliffs stay soft |
| LOOK-8 | Keep the same photo colours from one country, flight or zoom level to the next, without seams | Partly: one rule for all zoom levels and flights, but the edge of a flight can still show inside a photo |
| LOOK-9 | Draw trails that belong to the ground instead of lying on it | Done |
| LOOK-10 | Make water alive: reflected sky, glint of the sun | Done |
| LOOK-11 | Show the clouds of the day without hiding what one is looking for | Partly: thin clouds of fair weather, always the same, not those of the day |
| LOOK-12 | Show the seasons | Dropped, no suitable source |
| LOOK-13 | Let one turn off the costly effects, next to the choice of background, without a second look to maintain | Done |
| LOOK-14 | Look like a real photo: bright sunlight, deep shadows, an exposure that follows the scene as a camera does | Partly: close to real photos of the Matterhorn, but some flights of Esri are brighter than others, so the same rock can look paler from one region to the next |

Limits: nothing excessive, trails always readable, the same effects on the map and on the photos, and no effect that changes how data reads. A detail added for beauty must never pass for information, and no rating depends on it.

The ground sends back as much light as the real one, about 10 % for grass, 20 % for rock and most of it for snow. Photos and maps are published brighter than that, with rock almost as pale as ice, which looked like painted plaster whatever the light. The map takes this back first, then lights the ground, and only the exposure adapts, as in a camera.

Shade is not even. Each place looks once around it, from its own slope up to the sky, and gets the light that the ground in view sends back: a lot under a glacier in the sun, little at the bottom of a dark valley. This is worked out once per place and per time, not at each frame, so it stays light without ray tracing.

The light comes from a real place in the sky. Unless a time is chosen, the sun is where it stands two hours before noon in summer at that latitude, so mountains are lit from the south east in Europe and from the north east in New Zealand.

Photos already hold the light they were taken in. The map finds where the sun was from the relief: the right place is the one that explains best which slopes are bright and which are dark. It then divides the photo by that light, and lights the ground again as it does on the drawn map. Where the relief explains nothing, as in a plain, the photo stays as it is. This only reads the photos that the map shows, so it uses no more of the quota than a few tiles to find the sun.

The ground, its light, the trees and the trails share one relief. Finer relief replaces the coarser one everywhere at the same time, without any fade, so nothing floats and nothing opens.

The camera follows one rule: the ground is solid. When the camera would come too close, the ground pushes it straight up, and it never turns it nor changes the zoom.

A photo of water often shows clouds, ice or the glint of the sun. What sends back much light in every colour says nothing of the water, so the water then takes its usual colour, and the scene adds its own reflections.

The map times its own pictures while it moves. When a device is too slow to keep the movement smooth, it draws fewer pixels until it is, down to one for each point of the screen. No list of devices has to be kept.

The sea is at altitude 0 wherever the map says that there is sea. The measures of its surface have errors as high as hills, which showed near some coasts.

What is far away has less detail, but it is not blurred. A pixel there holds many slopes, some in the sun and some in the shade, and shows the mean of the light they send back. The map lights each of them first and takes the mean after, in that order.

The first haze was removed because it depended on the view: the same place got hazier as one came closer. The air now follows one rule: it only depends on the way that light travels through it, never on the zoom or on the angle of the camera. On photos, it has the strength of real air. A drawn map is paler or darker than any real ground, so there it follows a part of that difference, to stay as visible.

The exposure is the one thing that follows the view, as in a camera: snow and pale rock lower it, while woods and shade hardly raise it, so that shade stays shade. It makes up for half of the difference, in about a second, so that nothing flashes. It never changes the colours of trails, which only take a part of the shade and of the haze, so that they can always be told apart.

Light and sky are tuned beside real photos taken from the same place at the same time, not by eye alone.

Trees stand where the worldwide map of tree heights of Meta and the World Resources Institute sees one, about 1 m per pixel, so hedges, groves and single trees are in their place, on the map as on the photos. The map sees trees too low: on six woods of the French mountains, laser measures were 1.2 to 2 times higher, and one correction for the world brings both close. Where nobody measured them, trees of about 15 m stand in the woods of OpenStreetMap. There is at most one tree for each square of about 7 m in the Alps, and its kind is a guess from the altitude. They stand whatever the side they are seen from, also from straight above. Further than about 2 km, too many would have to be drawn, so each pixel looks for the tree that its line of sight meets, among the same trees at the same places. A tree is either drawn or looked for, never half of each. Once a pixel holds many trees, it shows their mean.

Buildings stand up to 4 km from the eye, with the outline and the height that OpenStreetMap gives, or 5 m where it gives none. Their roofs are flat and take the colours that the map shows from above. Nothing tells the colour of walls, so they all have the same.

Everything that stands on the relief is placed with the same radius of the Earth as the map itself. A difference of 0.1 % would already bury trails by 5 m at the top of Mont Blanc.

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
| DIF-5 | Tell a surveyed grade from an estimated one (dashes, ≥ sign) | Done |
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
| REC-1 | Record with the screen off and without a network | To do |
| REC-2 | Lose nothing if the app closes or the battery dies | To do |
| REC-3 | Pause, resume, finish | To do |
| REC-4 | Show position, distance, climb, time and what is left | To do |
| REC-5 | Export the track as GPX | To do |
| REC-6 | Keep a history with statistics and a map | To do |
| REC-7 | Warn when leaving the route | To do |
| REC-8 | Choose between precision and battery life | To do |
| REC-9 | Compare the plan with what happened | To do |
| REC-10 | Pin photos where they were taken | Later |
| REC-11 | Send an outing to Strava | Later |

A website cannot record with the screen off, so this part only exists in the app. The site will show the history.

## 10. Offline, account and privacy

| No. | The app must | State |
|---|---|---|
| OFF-1 | Work at once, without a download or an account | Done |
| OFF-2 | Keep what has already been seen | Partly: browser cache |
| OFF-3 | Download a route and its surroundings in one gesture | To do, in the app rather than on the site |
| OFF-4 | Download a region, with its size shown first | To do, in the app |
| OFF-5 | Include the map, relief, difficulty and exposure | To do |
| OFF-6 | Show the age of the last forecast received | To do |
| OFF-7 | Manage and delete downloads | To do |
| OFF-8 | Give the local emergency number and the exact position offline | To do |
| PRI-1 | Work without an account | Done |
| PRI-2 | Keep data on the device by default | Done |
| PRI-3 | Sync phone and site, only when turned on | To decide with the question of accounts |
| PRI-4 | Export and delete everything easily | To do, with the history |
| PRI-5 | Contain neither advertising nor tracking | Done |

## 11. Sources

| Need | Source | Access |
|---|---|---|
| Base map | OpenStreetMap through OpenFreeMap | No key |
| Trails | OpenStreetMap through OpenStreetMap US | No key, low-volume non-commercial use: to replace with our own tiles before a real launch |
| Relief | Mapterhorn | No key, hosting offered by Cloudflare |
| Photos | Esri World Imagery | One key for the app, 2,000,000 free tiles a month, never saved offline |
| Height of trees | Canopy Height Maps v2 by Meta and the World Resources Institute, on Source Cooperative | No key, CC BY 4.0. A free host with no promise of service: copy the files needed before a real launch |
| Marked hikes | Waymarked Trails | No key, terms to check before publication |
| Search | Photon | No key, reasonable use |
| Weather | Open-Meteo | No key, 10,000 calls a day, non-commercial |

Photos come from Esri, chosen after seeing the alternatives side by side: it is the only source found that is sharp nearly everywhere. Its relief was tried too and dropped: it is coarser in the French mountains, has steps that look like cliffs in Banff and Scotland, and its use outside Esri's own tools is not clearly granted. One rule keeps the same colours from the whole Earth down to a valley, whoever gives the photos: each zoom only adds the details that the one before could not show, and its broad tones stay those of the zoom before. Nothing in it knows Esri, its zooms or its flights. A colour darker than woods says little, so it counts less, and a step can remain where one zoom is much darker than the next, as between zooms 10 and 11 in the Alps.

## 12. Interface

- Black and white, neutral. Colour is reserved for the data on the map.
- shadcn/ui components, icons for the settings, French and English, light and dark themes.
- No middle dot or long dash, no small text above titles, no decorative gradient, no glass effect, no cards in cards, no emoji as icons, no duplicate information or button.
- A button says what it does. No technical jargon in the app.
- A safety warning is short, but is never removed.

## 13. Architecture

- `packages/engine`: difficulty, exposure, routes. No link with the screen.
- `packages/scene`: the rendering of the landscape, which any MapLibre map can use.
- `packages/app`: the whole interface, written once in React.
- `apps/web`: Astro, which publishes the interface on the web.
- `apps/mobile`: later, a thin Expo shell that adds GPS with the screen off, recording and offline use.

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

- **Sharp photos for many users.** The free tiles of Esri are shared by all users, and a very active visit took about 1,800 of them when it was measured, or about 1,100 such visits a month. Keeping the same colours at every zoom has since added about 30 %. Each visit must take fewer, or another source must be found. Open photos of the whole world are still 10 m per pixel in most countries.
- **Relief of far mountains.** In Nepal, the Atlas, the Elbrus and on Mount Kenya, Mapterhorn is about 14 m per pixel, so faces look soft and exposure stays unknown there.
- **Shadows in the photos.** Most of the light that a photo holds is now taken out. The relief and the photo do not match to the metre, so a thin line can remain at the edge of a shadow, and what a photo shows as black has no colour to give back.
- **Clouds in the photos.** Some photos of Esri hold clouds, such as by the Danube near Donaustauf. Nothing under them can be shown.
- **Limits between photos of the sea.** Two photos of Esri side by side can still show a line on the water.
- **Cliffs.** A photo is taken from above, so it holds almost nothing of a steep face and stretches over it. The streaks are replaced by the mean of what the photo knows, which is true but soft. How steep a face must be before this starts is a chosen limit. Measuring the streaks in the photo itself was tried twice to do without it, and a rule that grows with the slope once. All three left more of them. Rock made up by the computer was tried and removed: it looked like cloth and hid the real one.
- **Phones.** The scene has only been measured on a desktop graphics card. It keeps about 225 MB of relief and light there, which is probably too much for a phone.
- **Trails for a large audience.** The current server only allows low-volume use. We need our own tiles.

## 16. Decided

- **The app is for the public.** Every source must therefore allow many users, or be replaced before the launch.
- **Winter matters.** Snowshoeing and ski touring come after the summer ratings are validated, because a winter rating is a different question.

| No. | In winter, the app must | State |
|---|---|---|
| WIN-1 | Show marked snowshoe and ski touring routes | To do |
| WIN-2 | Rate them on their own scales, never with the summer grades | To do |
| WIN-3 | Show the slopes where avalanches start, from 30°, and the ground below them | To do |
| WIN-4 | Put the official avalanche bulletin first, and never replace it by a computed value | To do |

## 17. To decide

- Accounts, or everything on the device?
