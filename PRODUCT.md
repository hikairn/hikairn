# Hikairn: principles and next steps

Hikairn helps people decide whether a hike suits them on a given day. It shows the difficulty, the exposure to a drop and the conditions of the day on its own map of the mountains, in 3D or flat. Social features and car navigation are out of scope.

## Principles

These principles take priority over any feature.

### Shared mechanisms

This is the principle that matters most. Before correcting a flaw, look for everything that shares its cause and correct the mechanism that they have in common. If several parts each do the same work on their own, give them one mechanism. The same goes for speed.

Before writing any code, look for what already does the job and use it. As soon as a second place needs the same filter, number, look or behavior, move it to a shared piece that both read, in the same change, because two copies end up different.

Tiles are a good example. Loading, keeping and decoding them, waiting for one's turn and asking again after a failure are written in one place. Each use declares what it needs and what it makes of it:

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
| Forecast | rain, storms, temperature, clouds, gusts, snow | colors at the altitude of the ground |

A new use should only have to add a line to this table.

- A fix removes the cause of the flaw, which can be stated in one sentence. It works at every place, zoom and angle.
- Every fix is measured before and after, on a phone too, and is dropped if it gains nothing. Saving memory must not make the map slower.

### Simplicity

- The same logic serves the map and the photos, 2D and 3D, phones and computers, and the whole world, without special cases per country.
- Each need has a single source, the best one available.
- Each role has a single component, with the same look and place everywhere.
- The screen shows little and opens details on demand, without moving the rest.
- The interface is black and white, and only the logo and the data on the map have colors.

### Code

- The code is in American English, short, and readable without comments.
- It handles the general case, and uses a maintained library when there is one.
- Dead code and unused options are removed.

### Safety

- The app never says that a hike is safe.
- Missing data reads "unknown", and estimates are told apart from surveyed values.
- When in doubt, the app keeps the most severe rating. It does not average ratings.

### Free of charge

- The app works without an account, a subscription, advertising or tracking.
- A source is only used if its quota still holds as more people come.

## Ratings

A hike is rated by its hardest passage.

Technique follows the scale of the Swiss Alpine Club, from T1 to T6. It comes from OpenStreetMap, where people judged it. The app does not compute it, so a way that nobody graded reads "?".

Exposure tells what a fall would do. From each pixel of the relief where the trail can be, a fall goes down the steepest way. It gains the height that it loses, and friction takes 0.6 m for each meter crossed, as [for rocks on grass](https://www.rocscience.com/help/rocfall/documentation/slope/materials/reference-tables/dynamic-friction-and-rolling-friction-coefficients-table). The most that it reaches is given as the height of a free fall:

| Level | Drop | Like a free fall of |
|---|---|---|
| E0 | None | Under 2 m |
| E1 | Low | 2 to 5 m |
| E2 | Marked, it can kill | 5 to 15 m |
| E3 | High, it probably kills: [half of those who fall from 12 to 20 m die](https://journals.sagepub.com/doi/abs/10.1177/1460408616689807) | 15 to 50 m |
| E4 | Very high, it kills | Over 50 m |

The relief does not show the width of a trail, handrails or overhangs.

## Next steps

1. Check the ratings on real hikes, then adjust the thresholds.
2. Suggest loops by duration and climb, share a route with a link, and walk through it in 3D.
3. Tell how much of a hike lies under snow, and how strong the gusts are on its ridges. The map already shows both for the whole world, with the rain and the slopes from 30° where avalanches start.
4. Show avalanche bulletins and official warnings, clearly separated from what the app computes, and warn before an exposed passage. Where there is no bulletin, the app must say that there can still be danger.
5. Let someone follow a walk from a link, without an account on either side. A position can already be sent this way.
6. Download a route for offline use, with its map, relief and ratings.
7. Show on the phone what is left to walk and how the walk compares with the plan, and use less battery.
8. Cover snowshoeing and ski touring, on scales of their own.

## Open problems

- The present server of the trails only allows a low volume and no download for offline use. More users will require our own tiles.
- Open photos are about 10 m per pixel in most countries.
- The relief is coarse in the Himalaya, the Atlas and the Caucasus, where exposure stays unknown.
- The map is laid from above, so it stretches on cliffs.
- Against 150 Swiss stations, the relief brings the error of the gusts on summits from 14 to 8 km/h. On summits, a fifth to a half of the gusts over 60 km/h are still given below that speed. In valleys, nearly all of them are.
- The snow model sees squares of about 10 km. Against 82 stations of the Swiss Alps, the depth at the altitude of the place is wrong by 24 cm on average. Thin snow on plains is often missed, and nothing is known on large glaciers.
- The antennas date from 2021, and some are misplaced by a few hundred meters.
