# Experience log

## [2026-12-23] three-new-games - bots ran off the floor, so the bomb hardly mattered

- Class: bot-ignores-momentum
- Source: fix-loop
- Scope: project
- Area: packages/party-sim/src/bots
- Cause: a straight line over solid tiles was called safe, but at full speed a bean cannot stop or turn inside one tile
- Attempts used: 3/5
- Outcome: Fixed
- Fix applied: `brake` in `bots/floor.ts` runs the real motion ahead and brakes when it would end over an edge. Only shortening the fuse or keeping away from edges was NOT enough.

## [2026-12-23] three-new-games - the ball jumped out of the net when touched

- Class: collision-resolved-by-branch-not-depth
- Source: fix-loop
- Scope: project
- Area: packages/party-sim/src/ball.ts
- Cause: the goal wall was chosen from where the ball was before the tick, and a touch could move it past a post in between
- Attempts used: 1/5
- Outcome: Fixed
- Fix applied: `confine` pushes the ball out along the side it went through least, after rolling and after every touch.

## [2026-12-23] three-new-games - launcher props recoloured the floor of the other games

- Class: shared-color-mutated
- Source: fix-loop
- Scope: project
- Area: apps/web/src/diorama.ts, stage3d.ts
- Cause: Babylon `Color3.copyFrom` on a tile's `base` wrote into the palette all scenes share
- Attempts used: 1/5
- Outcome: Fixed
- Fix applied: assign a new Color3 to `base`; copy only into material colours.

## [2026-12-23] three-new-games - games could not be chosen in the 3D home screens

- Class: focus-on-hidden-element
- Source: fix-loop
- Scope: project
- Area: apps/web/src/ui/launcher, ui/bigpicture.css
- Cause: choosing a game meant focusing its tile, and `display: none` elements cannot take the focus. Tests passed because they fire the focus event by hand.
- Attempts used: 1/5
- Outcome: Fixed
- Fix applied: portals send a `pick` event, and the deck handles left/right itself while the tiles are hidden.
