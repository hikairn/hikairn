# Hikairn: principles and next steps

> Is this hike right for me, today?

Hikairn answers with the difficulty, the exposure to a drop and the conditions of the day, on a map so beautiful that one opens it just to look at the mountains. It is neither a social network, nor a satnav, nor a skin over another app.

## Principles

They come before any feature.

### A fix serves everyone

This is the most important rule. Before a flaw is corrected, one looks for everything that shares its cause, and corrects the mechanism that they have in common. When several parts do the same work each on their own, the fix is to give them one mechanism. This holds for speed as much as for looks.

**A rule is written once.** Before writing any code, look for what already does the same thing and use it. As soon as a second place needs the same filter, number, look or behavior, both must read it from one shared piece, in the same change: two copies end up saying different things.

**Example: the tiles.** Loading, keeping, decoding, waiting for one's turn and asking again after a failure are written once. Each use only says what it needs and what it makes of it:

| Use | Needs | Makes |
|---|---|---|
| Ground | relief, water | heights and light |
| Buildings | base map | walls and roofs |
| Trails | trails, relief | lines and their levels |
| Routes | trails, relief | the best way |
| Hikes | marked hikes | the list and their lines |
| Reception | antennas, relief | the chance to find a network |
| National parks | base map | a color and its limit |
| Satellite | photos | pictures with even tones |
| Forecast | rain, gusts, snow | colors at the altitude of the ground |

A new use is one more line in this table, not one more way to load tiles.

- **A fix removes the cause**, never the symptom. It can be stated in one sentence, and is right for every place, zoom and angle.
- **A fix is measured**, before and after, on a phone too. What gains nothing is not kept, and saving memory never excuses a slower map.

### Simple and unified

- One logic for the map and the photos, 2D and 3D, the phone and the computer, and the whole world. No case per country.
- One source per need, of the best quality.
- One component per role, with the same look and place everywhere.
- Little on the screen, the detail on demand. Nothing that opens pushes something else away.
- Black and white. Color belongs to the data on the map, and to the logo.

### Clean code

- Short and readable without comments, in American English.
- The general rule rather than the exception, and maintained libraries rather than code written again.
- No dead code, no option that nobody uses.

### Honest about safety

- The app never says that a hike is safe.
- What is missing reads "unknown". An estimate is told apart from a surveyed value.
- In doubt, the most severe rating wins. A rating is never an average.

### Free, for everyone

- No account, subscription, advertising or tracking.
- No source whose quota would break the map as more people come.

## Ratings

A hike is rated by its hardest passage. Technique follows the scale of the Swiss Alpine Club, T1 to T6. It comes from OpenStreetMap, where people judged it. Nothing works it out, so a way that nobody graded reads "?". Exposure tells what a fall would do, not how hard the walking is. From each pixel of the relief where the trail can be, a fall goes down the steepest way. It gains the height that it loses, friction takes 0.6 m for each meter crossed, as [for rocks on grass](https://www.rocscience.com/help/rocfall/documentation/slope/materials/reference-tables/dynamic-friction-and-rolling-friction-coefficients-table), and the most that it reaches is told as the height of a free fall:

| Level | Drop | Like a free fall of |
|---|---|---|
| E0 | None | Under 2 m |
| E1 | Low | 2 to 5 m |
| E2 | Marked, it can kill | 5 to 15 m |
| E3 | High, it probably kills: [half of those who fall from 12 to 20 m die](https://journals.sagepub.com/doi/abs/10.1177/1460408616689807) | 15 to 50 m |
| E4 | Very high, it kills | Over 50 m |

The relief shows neither the width of a trail, nor a handrail, nor an overhang, and the app says so.

## Next steps

1. **Ratings:** check them on real hikes, then adjust the thresholds.
2. **Routes:** loops by duration and climb, sharing with a link, a walk through the route in 3D.
3. **Forecast:** the length of a hike that lies under snow, and the gusts on its ridges. The map already shows both for the whole world, with the rain and the slopes from 30° where avalanches start.
4. **Safety:** avalanche bulletins and official warnings, always apart from what we work out, and a warning before an exposed passage. No bulletin never reads as no danger.
5. **Position:** it can be sent with a link. Next, let someone follow the walk, without an account on either side.
6. **Offline:** download a route with its map, relief and ratings.
7. **Phone:** what is left to walk, battery life, the plan compared with the walk.
8. **Winter:** snowshoeing and ski touring, on scales of their own.

## Open problems

- **Trails for many users.** The present server only allows a low volume and no download for offline use. We need our own tiles.
- **Sharp photos.** Open ones are about 10 m per pixel in most countries.
- **Coarse relief** in the Himalaya, the Atlas or the Caucasus, where exposure stays unknown.
- **Cliffs.** The map is laid from above, so it stretches on steep faces.
- **Wind.** Against 150 Swiss stations, the relief brings the error of the gusts on summits from 14 to 8 km/h. Up there, a fifth to a half of those over 60 km/h are still told under it, and nearly all of them in valleys.
- **Snow.** The model sees squares of about 10 km. Against 82 stations of the Swiss Alps, the depth at the altitude of the place is wrong by 24 cm on average. Thin snow on plains is often missed, and nothing is known on large glaciers.
- **Phone reception.** The antennas date from 2021, and some are misplaced by a few hundred meters.
