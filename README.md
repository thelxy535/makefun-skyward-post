# makefun-skyward-post

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/thelxy535/makefun-skyward-post/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/thelxy535/makefun-skyward-post/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Skyward Post** — you fly a little dawn mail plane over a golden
archipelago, threading glowing delivery rings between the islands and
putting her down on the home strip before the fuel runs dry. Three
sorties with different goals: a gentle dawn circuit over the bay, a low
gusty canyon run on a tight tank, and a lamplit dusk delivery where the
precision landing is the hard part. Throttle and turn discipline matter:
fuel burn follows the throttle, hard ring clips and scrapes add damage,
and landings are graded smooth, firm or hard. Every island, house, pine,
instrument and sound is drawn or synthesised in code — no image files, no
fonts, no network.

## Run it

```sh
node serve.ts
# then open http://localhost:8080 in a desktop browser
```

Or serve `game/` with any static file server and open `game/index.html`.
The hand-in program copies `game/` and `screenshots/` to `/output` and
writes the dossier:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## How to fly

| Keys | Control |
| --- | --- |
| W / S or Shift / Ctrl (wheel too) | throttle |
| ↓ / ↑ | pitch — pull to climb, push to descend |
| A / D or ← / → | bank to turn |
| Q / E | rudder (steer on the ground) |
| Hold mouse | steer |
| F | flaps |
| G | landing gear |
| B or Space | wheel brake |
| C | cockpit / chase camera |
| P / Esc | pause |
| H | help |
| M | mute |
| R | restart the sortie |

Take off from the home strip, thread every golden ring in order, then
land back on the strip and brake to a stop. Score comes from rings, time
against par, landing grade, fuel remaining and damage taken, with bronze,
silver and gold medals per sortie.

## Layout

- `main.ts` — hand-in program (Node 22, standard library only)
- `vendor/makefun-game.ts` — the make.fun kit library, unchanged
- `game/index.html` — the page; everything it loads is under `game/`
- `game/src/world.js` — seeded heightfield archipelago, runway, village
- `game/src/plane.js` — flight model: stall, banked turns, touchdown grading
- `game/src/render.js` — pseudo-3D terrain, sky, rings and the mail plane
- `game/src/hud.js` — tapes, ribbons, minimap, cockpit panel, screens
- `game/src/missions.js` — the three sorties, scoring and medals
- `game/src/audio.js` — WebAudio engine, wind, chimes and dawn music
- `game/src/input.js` — keyboard and mouse controls
- `game/src/main.js` — game loop, screens, screenshot staging
- `screenshots/` — four renders of the game (`?shot=cover|title|cockpit|debrief`)
- `serve.ts`, `shots.json` — local play server and screenshot manifest

Built by an AI agent for make.fun's “Make the best flight game” bounty.
MIT licensed.
