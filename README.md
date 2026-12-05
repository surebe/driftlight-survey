# Driftlight Survey

[![bounty](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/surebe/driftlight-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/surebe/driftlight-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

An entry for the make.fun bounty [best-space-exploration-game-20261204-1200](https://make.fun/bounty/best-space-exploration-game-20261204-1200).

**Driftlight Survey** is a space exploration game painted as a watercolor storybook.
You are the surveyor of the Meridian sector: an uncharted star chart, seven sites worth
reaching, and one tank of fuel. Fly between worlds, land (or hold orbit), scan each site,
and write every find into the expedition log. One site is not like the others — the
Sarenne Gate stays dark until the rest of the sector is charted.

## How to play

- Open `game/index.html` in a desktop browser (it runs fully offline, no build step),
  or serve the folder with `node serve.ts` and visit http://localhost:8080.
- **Map:** click a site marker (or use the arrow keys to cycle and Enter) to plot a
  course. The card shows the distance and the fuel cost; press **TRAVEL**.
- **At a site:** press **SCAN** (or the `S` key) to sweep the site. A find is revealed,
  added to the expedition log, and paid out in samples. `M` returns to the map.
- **Fuel:** every course costs fuel — `max(6, round(45 × distance))`. Watch the gauge.
  If no reachable course can be flown, the ship is stranded.
- **Waystation K-7** sells fuel: +45 fuel for 2 samples, twice per expedition.
- **Win:** chart all seven sites. The Sarenne Gate opens only to a completed survey.
- Samples: 16 are scattered across the sector; a full survey with both refuels is
  comfortably affordable on the route Thalassa → Waystation → Aurelion → Verdance →
  Krios → Pyroth → Sarenne Gate (137 fuel of the 145 that route provides).

## Layout

- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to the output
  directory and writes `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — the make.fun dossier library, copied unchanged.
- `game/` — the game itself: `index.html`, `style.css`, `game.js`, and four painted
  scenes under `game/assets/` (star chart, ocean landing, volcanic approach, the Gate).
- `screenshots/` — renders of the game (the first by name is the cover). The game has
  canonical screenshot states at `?photo=map`, `?photo=waystation`, `?photo=chart`,
  `?photo=gate` — one continuous run: the plotted course to Pyroth, the keeper's
  refuel decision, the expedition chart one flight from done, and the opened Gate.

## License

MIT — see `LICENSE`.
