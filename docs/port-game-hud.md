# Port plan: Braga game layer and HUD

Goal: porto-3d plays like braga-3d on desktop and phone. Source of truth is
braga-3d `origin/main` (2c0ec0d, 2026-12-18). This file records what comes over,
from which merge base, and what stays off.

## Merge bases

The engine copies have diverged, so each file uses its own closest Braga commit
(the one whose copy differs least from Porto's file today).

| Porto file | Closest Braga commit | Diff to Porto (lines) | How it ports |
| --- | --- | ---: | --- |
| src/walk.js | e0b40fc (2026-11-26) | 254 | Hand port of the HUD hooks only (the 3-way diff base..main also holds speech, blockers, passages, missions that Porto does not have) |
| src/ui.js | 53b6c20 (2026-10-04) | 49 | One hook: `setToastSink` |
| src/scene.js | 41cd6d7 (2026-09-29) | 707 | Hand port of the game shroud (uniforms, fog shader chunk, `createShroud`) |
| src/camera.js, src/fly.js | 53b6c20, 5ff6d00 | 47, 0 | Already match what the game needs (`flyTo`, `MIN_DISTANCE`); check `setPadInput` |
| src/main.js | 9b9bbb8 (2026-10-10) | 1518 | Hand wiring: HUD boot, walk options, game mode, phone-v2 install |
| src/style.css | 7415982 (2026-10-13) | 629 | No change planned; the new CSS lives in the new files |
| New files | no Porto copy | | Copied from `main`, then adapted (see below) |

## Files that come over

Round 1, HUD shell and walk:

- src/hud-core.js, src/hud.js, src/hud.css (copy; storage key `porto-hud-v1`)
- scripts/hud-core.test.mjs (copy)
- src/walk.js: slots, exit to the "Карта" button, place chip and place sheet,
  view inset, touch run ramp, first-walk hint
- src/ui.js: `setToastSink`
- src/main.js: HUD boot (`hud_default` in cities/porto.json, `?hud=1` opts out),
  safe-area viewport, one-sheet rule, walk mode and HUD mode, `__porto.hud`

Round 2, game:

- src/game.js, game-hud.js, game-audio.js, game-progress.js, game-vfx.js (copy, adapted)
- scripts/game-vfx.test.mjs (copy)
- src/scene.js: shroud
- src/net-adapt.js: not ported. `game-audio.js` calls `netProfile().ambient`; the
  call becomes a plain default
- data/game.json: a Porto file, see "Porto content"
- src/main.js: game mode, `#game`, the Game button

Round 3, phone:

- src/phone-v2.js, src/phone-v2.css (copy, adapted: the Today, Learn and Offline
  tabs hide themselves when their target button is missing; the daily card hides
  when `#view-discover` is missing)

Round 4, proof:

- scripts/check-hud.mjs: Porto version, adapted from Braga's 4000-line script.
  Keeps the measure (tap size, overlaps, text size, insets, coverage, walker
  visible) and the states map, map-place, walk, walk-place, game. Drops the
  Braga-only states (talk, mission, ride, chat, learn, festas, mochila, guide,
  calendar).

## Braga-only content (not ported)

- The Azulejo mural, the six Braga shards, their tile art (assets/game/*.jpg) and
  Braga's clue and lore text in data/game.json.
- Braga missions, the street missions (`/play` page), festas, Caderneta, learn,
  play3 (dress, pets, mochila, sorte), social chat, coder, the "Fix the map"
  report panel, speech (Web Speech), passages, offline pack, calendar.
- Braga place ids (se-braga, torre-menagem and so on) in `hud.js` SHEET_MODES and
  tests: the sheet ids stay (they are mode names), no place names are copied.

## Porto content for the game

Porto has no game text. The game reads Porto's own landmarks:

- data/game.json lists six Porto landmark ids and points. It holds no clue and
  no lore text.
- The clue shown to the player is the first sentence of the landmark's own short
  text in the reader's language (already translated and sourced in
  src/locales/{en,pt}.porto.js). The shard name is the landmark name.
- The shard tile is the canvas placeholder (blue with the landmark's initial);
  there is no Porto tile art. The finale shows the score and the six tiles, no
  mural image.
- No Porto place text is invented. New Portuguese copy is limited to the HUD
  strings Braga already has in pt-PT; each is copied from Braga's `ui.js` messages.

## Phone map screen

`phone-v2.js` and `phone-v2.css` come from Braga (`phone_default: true`). Porto
has no calendar, Caderneta or offline pack, so those tabs hide. The third tab
starts the game ("Jogo"), because the phone layout hides the mode buttons.

## Proof

`npm run verify`, `npm test`, `node scripts/check-hud.mjs`, then Playwright on a
built preview at 1366x800 and 390x844: map, walk with the HUD, game start, a
sheet open. Screenshots go to a scratch folder outside the repo.
