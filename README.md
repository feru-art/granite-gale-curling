# Granite & Gale — Harbour Curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/feru-art/granite-gale-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/feru-art/granite-gale-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

A complete curling game on a harbour rink at dusk. You skip **Ember**
against Skip Marlow's **Tide** over 4 ends (or 8): eight stones a side,
hammer and last-stone advantage, blank ends that retain the hammer, an
extra end if scores are level.

Stones slide, curl more as they slow, and collide with real momentum.
Aim with the mouse along the bending amber arc (a ghost stone shows
where that weight rests), choose the turn with Q/E, or take the skip's
call from the shot planner — Guard, Draw or Take-out (keys 1/2/3), each
solved on the real physics with its weight marked in gold on the gauge.
Hold to charge weight, release to deliver — then hold again to sweep:
brooms warm the ice so the stone runs farther and curls less, leaving a
chevron brush trail. The camera follows your stone into the house
(C cycles follow / house / full sheet, with a full-sheet minimap while
zoomed), the score bug and "lying" pill keep the live count on screen,
and counting stones wear gold numbers in the house. Skip Marlow plays
at three levels (L: Club, Pro, full Marlow), weighing guard, draw,
freeze and take-out options by simulating candidate deliveries on the
same physics. Free-guard zone, hog-line and back-line rulings,
end-by-end scoreboard, commentary wire, last-stone recap, and optional
synthesised rink audio (stone rumble, granite clicks, broom swish)
round it out.

## Run it

Serve the `game/` folder with any static file server and open it in a
desktop browser — no build step, no network requests:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Demo scenes staging real mid-end states: `?scene=cover`, `?scene=aim`,
`?scene=sweep`, `?scene=scoreboard`.

## Layout

- `game/index.html`, `game/style.css` — page, HUD, scoreboard
- `game/src/match-state.js` — ends, hammer, rulings, scoring
- `game/src/stone-physics.js` — friction, curl, sweeping, collisions
- `game/src/ai-skip.js` — Skip Marlow's shot selection, three AI levels
- `game/src/shot-planner.js` — the player's Guard/Draw/Take-out planner
- `game/src/render-sheet.js` — harbour rink, house camera, minimap
- `game/src/delivery-input.js` — aim, turn, weight charge, sweeping
- `game/src/rink-audio.js` — WebAudio rink sounds
- `game/src/main.js` — match orchestration and commentary
- `main.ts` — copies `game/` + `screenshots/` to the output directory
  and writes `dossier.json` via the kit's `buildDossier`
  (`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`)
