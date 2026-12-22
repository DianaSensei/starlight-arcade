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

## [2026-12-23] ui-overhaul - the fairness test failed after a message was added

- Class: small-sample-test
- Source: fix-loop
- Scope: project
- Area: packages/party-net/src/fairness.test.ts
- Cause: 5 matches per ping is too few: the measured share moves by about 0.05 when the order of messages changes
- Attempts used: 2/5
- Outcome: Fixed
- Fix applied: compared old and new code over 40 matches each (same distribution), then 16 matches per ping with a margin of 0.05 at 400 ms. Loosening the margin before measuring would have hidden a real change.

## [2026-12-23] ui-overhaul - Enter in the name field started a game

- Class: key-press-lands-on-new-focus
- Source: fix-loop
- Scope: project
- Area: apps/web/src/ui/launcher/profile.ts
- Cause: the keydown handler moved the focus to a button, and the same key press then clicked it. Tests fire the event by hand, so only a real key press shows it.
- Attempts used: 1/5
- Outcome: Fixed
- Fix applied: `preventDefault` when a key handler moves the focus.

## [2026-12-23] ui-overhaul - arrow keys did nothing on the menus

- Class: focus-on-hidden-element
- Source: fix-loop
- Scope: project
- Area: apps/web/src/ui/nav.ts
- Cause: "is it visible" walked up the parents, and `#ui` has `pointer-events: none`
- Attempts used: 1/5
- Outcome: Fixed
- Fix applied: read the computed style of the element itself: both properties are inherited.

## [2026-12-23] ui-overhaul - buttons ignored their size class

- Class: css-specificity
- Source: fix-loop
- Scope: project
- Area: apps/web/src/ui/css
- Cause: `#ui button { font: inherit }` beats any class
- Attempts used: 1/5
- Outcome: Fixed
- Fix applied: resets sit in `:where(#ui)`, so every class wins over them.

## [2026-12-23] ui-overhaul - labels over the beans made frames slow

- Class: layout-read-per-frame
- Source: fix-loop
- Scope: project
- Area: apps/web/src/scene/project.ts, ui/nameplates.ts
- Cause: reading `canvas.clientWidth` for every label forced a layout after every style write
- Attempts used: 1/5
- Outcome: Fixed
- Fix applied: take the size from the engine, not the page, and write only `transform`.

## [2026-12-23] ui-overhaul - portraits came out empty

- Class: babylon-render-list
- Source: fix-loop
- Scope: project
- Area: apps/web/src/portraits.ts
- Cause: a `RenderTargetTexture` draws nothing of its own accord: it needs its `renderList`
- Attempts used: 1/5
- Outcome: Fixed
- Fix applied: set `renderList` to the meshes of the bean before rendering it.

## [2026-12-23] ui-overhaul - a preview clip showed the podium

- Class: recorder-outlives-round
- Source: fix-loop
- Scope: project
- Area: apps/web/src/record.ts
- Cause: the recorder ran for a fixed time and the round ended before it
- Attempts used: 1/5
- Outcome: Fixed
- Fix applied: the clip ends with the round. Look at a strip of frames of every clip: `ffmpeg -sseof` gives the first frame for these files, as they carry no duration.
