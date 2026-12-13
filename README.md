# The Lantern Atlas

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/yamamoto78/lantern-atlas-maze/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/yamamoto78/lantern-atlas-maze/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200)

A complete original maze game: you are a lantern-lit cartographer surveying
five procedural hedge-and-stone labyrinths, inking an atlas page that only
exists where your feet have been.

## How to play

Serve the static files and open the page in a desktop browser:

```sh
node serve.ts
# open http://localhost:8080
```

It plays fully offline — no network requests, no external assets or libraries.
All art is procedural canvas and all sound is WebAudio synthesis.

## The game

- **Find the way out.** The exit portal is marked by a golden ★ beacon on the
  atlas minimap, an edge arrow through the fog, and a column of light in view.
- **But the road is barred.** A locked gate blocks the beacon road; its brass
  key hides in a far dead end, so every chapter is a route-planning detour.
- **The map fills as you go.** Fog covers unvisited cells; your lantern
  reveals a radius around you and the parchment atlas inks in cell by cell,
  with a mapped-percentage bar and markers for key, gate, gems and exit.
- **Timed and counted.** Every run shows elapsed time (to 0.1s) and step
  count against a par, earning a 1–3 star survey rating per chapter: time
  and steps are worth 55%, star-gems and atlas completion 45%, and 3 stars
  requires a genuine survey (most gems, or ≥92% mapped) on top of a strong
  pace — a clean key-route sprint alone earns 2.
- **Worth detouring:** star-gems in dead ends improve your rating; patrolling
  will-o'-wisps snuff your lantern (+5 seconds) if they touch you.
- Five chapters of growing size (15×11 → 31×19), three difficulty
  temperaments (lantern sight, wisp speed/count, par), seeded generation —
  the seed in the HUD replays the identical labyrinth.

## Controls

- **WASD / arrow keys** — move (smooth animated movement)
- **Mouse click** — walk to any inked floor cell (BFS pathfinding); buttons
  for pause / restart / sound, difficulty and chapter select on the title
- **P / Esc** pause · **R** restart chapter · **N** new seed · **M** mute ·
  **Enter** start / next chapter

## Layout

- `game/` — the static game (`index.html` + ES modules in `game/src/`:
  `main.js` state machine, `maze.js` generation/placement/pathfinding,
  `render.js` all canvas drawing, `audio.js` synthesized sound,
  `config.js`, `rng.js`, `shots.js` deterministic screenshot staging)
- `main.ts` — Node 22 entry that copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `serve.ts` — tiny local static server for `game/`
- `screenshots/` — 1280×800 captures (title, mid-run, deep chapter, win)
