// The Lantern Atlas — main entry point.
//
// A lantern-lit cartographer maps a shifting hedge-and-stone labyrinth. Every
// step inks the atlas (the minimap fills as you explore), a brass key opens
// the barred gate on the way to a beacon-marked exit portal, and each run is
// rated 1–3 stars on time and steps against par *plus* the star-gems found
// and how much of the atlas page was inked in (see rateRun below).
//
// This module owns the game state machine and update loop; maze generation
// lives in maze.js, all canvas drawing in render.js, synthesized sound in
// audio.js, and deterministic screenshot staging in shots.js. No network, no
// external assets: everything is drawn and sounded procedurally.

import { LEVELS, DIFFICULTIES, VIEW } from './config.js';
import { createLevel, findPath, neighbours, idx } from './maze.js';
import { drawGame } from './render.js';
import { AtlasAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const fixedSeed = params.get('seed') ? Number(params.get('seed')) >>> 0 : null;

// ---------------------------------------------------------------------------
// 1. State machine & shared game state
//    Modes: title → playing ⇄ paused → complete → (next chapter) … → campaign.
//    Everything mutable lives in the single G object; render.js only reads it
//    (and registers clickable buttons back into G.buttons each frame).
// ---------------------------------------------------------------------------

const G = {
  mode: 'title', // title | playing | paused | complete | campaign
  levelIndex: 0,
  difficulty: 'cartographer',
  seed: fixedSeed ?? ((Math.random() * 0xffffffff) >>> 0),
  world: null,
  player: null,
  queue: [], // click-to-move path (list of cells)
  held: new Set(),
  explored: new Set(),
  visible: new Set(),
  steps: 0,
  time: 0,
  gemsGot: 0,
  hasKey: false,
  gateOpen: false,
  stun: 0,
  wispCooldown: 0,
  particles: [],
  trail: [],
  message: '',
  messageT: 0,
  buttons: [],
  mouse: { x: -1, y: -1 },
  totals: { time: 0, steps: 0, gems: 0, stars: 0 },
  lastResult: null,
  animT: 0,
  shot: shotMode,
  audio: new AtlasAudio(),
};

const diff = () => DIFFICULTIES[G.difficulty];
const levelDef = () => LEVELS[G.levelIndex];

function say(text, seconds = 2.6) {
  G.message = text;
  G.messageT = seconds;
}

// ---------------------------------------------------------------------------
// 2. Level lifecycle: load / start / restart a chapter
// ---------------------------------------------------------------------------

function loadLevel(levelIndex, seed) {
  G.levelIndex = levelIndex;
  G.seed = seed >>> 0;
  const def = levelDef();
  const difficulty = diff();
  G.world = createLevel({
    cols: def.cols,
    rows: def.rows,
    seed: (G.seed ^ (levelIndex * 0x9e3779b9)) >>> 0,
    gems: def.gems,
    wisps: Math.max(0, def.wisps + difficulty.wispBonus),
    braid: def.braid,
  });
  const s = G.world.start;
  G.player = {
    cx: s.x, cy: s.y, x: s.x, y: s.y, // cell + smooth position (cell units)
    tx: s.x, ty: s.y, moving: false, face: 1, dirX: 0, dirY: 1, walkPhase: 0,
  };
  G.queue = [];
  G.explored = new Set();
  G.visible = new Set();
  G.steps = 0;
  G.time = 0;
  G.gemsGot = 0;
  G.hasKey = false;
  G.gateOpen = false;
  G.stun = 0;
  G.wispCooldown = 0;
  G.particles = [];
  G.trail = [{ x: s.x, y: s.y }];
  reveal();
}

function startRun() {
  G.totals = { time: 0, steps: 0, gems: 0, stars: 0 };
  loadLevel(G.levelIndex, G.seed);
  G.mode = 'playing';
  say(`${levelDef().name} — find the brass key, open the gate, reach the beacon.`, 4);
  G.audio.start();
}

function restartLevel() {
  loadLevel(G.levelIndex, G.seed);
  G.mode = 'playing';
  say('The atlas page is wiped clean. Again, from the entrance.', 2.4);
}

function newSeedRun() {
  G.seed = (Math.random() * 0xffffffff) >>> 0;
  startRun();
}

// ---------------------------------------------------------------------------
// 3. Objectives & star rating
//
// A chapter's objectives are the brass key → barred gate → exit portal chain
// (pickups are resolved in arrive(), section 5). The rating then judges the
// *survey*, not just the sprint: efficiency (time, steps vs par) is worth
// 55% and exploration (star-gems, atlas completion) 45%, so detouring into
// dead ends is a real trade against the clock rather than free points.
//
//   score = 0.30·timeRatio + 0.25·stepRatio + 0.25·gemRatio + 0.20·atlasRatio
//
//   * Ratios vs par are capped at 1.0 — par already allows a brisk pace, so
//     beating it by raw speed alone can never buy the third star.
//   * atlasRatio rescales mapped-%: the lantern radius inks most of a page
//     even on the direct key route (simulated clean routes map ~82–95% on
//     average, more in small chapters), so 65% mapped counts as 0 and only a
//     complete 100% survey counts as 1. (Wider Explorer sight inks more per
//     step, but the score threshold below still has to be met, so sight alone
//     is not enough; Master players reach 3 stars via the gem route instead.)
//   * 3 stars additionally requires a genuine survey — at least 60% of the
//     star-gems OR at least 92% of the atlas mapped. Calibrated by simulating
//     optimal key routes over 60 seeds per chapter: a clean, fast key-route
//     run with no gems always lands on 2 stars (score ≈ 0.64–0.70), while
//     strong time/steps plus most gems earns 3 (score ≈ 0.89), as can a
//     near-complete atlas. Slow-but-thorough exploration can still hold
//     2 stars; a slow, bare completion earns 1. Finishing always earns ≥ 1.
// ---------------------------------------------------------------------------

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

function rateRun(world) {
  const parTime = world.parTime * diff().parScale;
  const timeRatio = clamp(parTime / Math.max(1, G.time), 0, 1);
  const stepRatio = clamp(world.parSteps / Math.max(1, G.steps), 0, 1);
  const gemRatio = world.gems.length ? G.gemsGot / world.gems.length : 1;
  const mappedRatio = G.explored.size / (world.cols * world.rows);
  const atlasRatio = clamp((mappedRatio - 0.65) / 0.35, 0, 1);
  const score = timeRatio * 0.3 + stepRatio * 0.25 + gemRatio * 0.25 + atlasRatio * 0.2;
  const surveyed = gemRatio >= 0.6 || mappedRatio >= 0.92;
  const stars = score >= 0.8 && surveyed ? 3 : score >= 0.52 ? 2 : 1;
  return { parTime, score, stars, mappedRatio };
}

function completeLevel() {
  const world = G.world;
  const { parTime, score, stars, mappedRatio } = rateRun(world);
  G.lastResult = {
    level: G.levelIndex, time: G.time, steps: G.steps,
    gems: G.gemsGot, gemsTotal: world.gems.length,
    parTime, parSteps: world.parSteps, stars, score,
    exploredPct: Math.round(100 * mappedRatio),
  };
  G.totals.time += G.time;
  G.totals.steps += G.steps;
  G.totals.gems += G.gemsGot;
  G.totals.stars += stars;
  G.mode = G.levelIndex >= LEVELS.length - 1 ? 'campaign' : 'complete';
  burst(G.world.exit.x, G.world.exit.y, '#ffd98a', 46, 2.6);
  G.audio.win();
}

function nextLevel() {
  if (G.levelIndex >= LEVELS.length - 1) {
    G.levelIndex = 0;
    G.mode = 'title';
    loadLevel(0, G.seed);
    return;
  }
  loadLevel(G.levelIndex + 1, G.seed);
  G.mode = 'playing';
  say(`${levelDef().name} — the hedges grow taller here.`, 3.4);
  G.audio.start();
}

// ---------------------------------------------------------------------------
// 4. Exploration & fog: lantern reveal inks the atlas
// ---------------------------------------------------------------------------

function reveal() {
  const world = G.world;
  const r = diff().sight;
  G.visible.clear();
  const px = G.player.cx, py = G.player.cy;
  const R = Math.ceil(r);
  for (let y = Math.max(0, py - R); y <= Math.min(world.rows - 1, py + R); y++) {
    for (let x = Math.max(0, px - R); x <= Math.min(world.cols - 1, px + R); x++) {
      const dx = x - px, dy = y - py;
      if (dx * dx + dy * dy <= r * r + 0.4) {
        G.visible.add(idx(world, x, y));
        G.explored.add(idx(world, x, y));
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 5. Movement & objective pickups (gems, key, gate, exit)
// ---------------------------------------------------------------------------

const DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

function canEnter(x, y) {
  const world = G.world;
  if (x < 0 || y < 0 || x >= world.cols || y >= world.rows) return false;
  if (world.gate && !G.gateOpen && x === world.gate.x && y === world.gate.y) return G.hasKey;
  return true;
}

function tryStep(dx, dy) {
  const player = G.player;
  const nx = player.cx + dx, ny = player.cy + dy;
  const open = neighbours(G.world, player.cx, player.cy).some((n) => n.x === nx && n.y === ny);
  if (!open) { G.audio.bump(); return false; }
  if (!canEnter(nx, ny)) {
    say('A barred gate. The brass key must be somewhere in the hedges…');
    G.audio.gateLocked();
    return false;
  }
  if (G.world.gate && !G.gateOpen && nx === G.world.gate.x && ny === G.world.gate.y) {
    G.gateOpen = true;
    G.hasKey = false;
    say('The brass key turns. The gate swings open — the beacon is close!');
    burst(nx, ny, '#ffcf7d', 30, 2);
    G.audio.gateOpen();
  }
  player.tx = nx; player.ty = ny; player.moving = true;
  player.dirX = dx; player.dirY = dy;
  if (dx !== 0) player.face = dx;
  return true;
}

function arrive() {
  const player = G.player;
  player.cx = player.tx; player.cy = player.ty; player.x = player.cx; player.y = player.cy; player.moving = false;
  G.steps++;
  G.trail.push({ x: player.cx, y: player.cy });
  if (G.trail.length > 400) G.trail.shift();
  reveal();
  G.audio.step(G.steps);

  const world = G.world;
  for (const gem of world.gems) {
    if (!gem.taken && gem.x === player.cx && gem.y === player.cy) {
      gem.taken = true;
      G.gemsGot++;
      say(`Star-gem inked into the atlas (${G.gemsGot}/${world.gems.length}).`, 1.8);
      burst(player.cx, player.cy, '#7fe7d2', 22, 1.8);
      G.audio.gem(G.gemsGot);
    }
  }
  if (world.key && !world.key.taken && world.key.x === player.cx && world.key.y === player.cy) {
    world.key.taken = true;
    G.hasKey = true;
    say('Brass key found! Now to the barred gate on the beacon road.');
    burst(player.cx, player.cy, '#ffd98a', 26, 2);
    G.audio.key();
  }
  if (player.cx === world.exit.x && player.cy === world.exit.y) completeLevel();
}

function clickMove(cellX, cellY) {
  const world = G.world;
  if (cellX < 0 || cellY < 0 || cellX >= world.cols || cellY >= world.rows) return;
  if (!G.explored.has(idx(world, cellX, cellY))) {
    say('That part of the atlas is still blank — walk there to ink it in.', 1.8);
    return;
  }
  const blocked = G.gateOpen ? null : world.gate;
  const path = findPath(world, G.player.cx, G.player.cy, cellX, cellY, blocked);
  if (!path || path.length < 2) return;
  G.queue = path.slice(1);
  G.audio.click();
}

// ---------------------------------------------------------------------------
// 6. Hazards & particles: will-o'-wisps and lantern motes
// ---------------------------------------------------------------------------

function burst(cx, cy, colour, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random() * 0.7) * speed;
    G.particles.push({
      x: cx + 0.5, y: cy + 0.5,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6,
      life: 0.7 + Math.random() * 0.8, maxLife: 1.5, colour,
      size: 0.05 + Math.random() * 0.09,
    });
  }
}

function updateWisps(dt) {
  const world = G.world;
  const speed = diff().wispSpeed;
  for (const wisp of world.wisps) {
    const dx = wisp.tx - wisp.x, dy = wisp.ty - wisp.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.02) {
      wisp.cx = wisp.tx; wisp.cy = wisp.ty; wisp.x = wisp.cx; wisp.y = wisp.cy;
      const options = neighbours(world, wisp.cx, wisp.cy)
        .filter((n) => !(world.gate && n.x === world.gate.x && n.y === world.gate.y));
      if (options.length) {
        const back = options.filter((n) => !(n.x === wisp.px && n.y === wisp.py));
        const pool = back.length && Math.random() < 0.85 ? back : options;
        const next = pool[(Math.random() * pool.length) | 0];
        wisp.px = wisp.cx; wisp.py = wisp.cy;
        wisp.tx = next.x; wisp.ty = next.y;
      }
    } else {
      wisp.x += (dx / dist) * speed * dt;
      wisp.y += (dy / dist) * speed * dt;
    }
    // A wisp brushing the lantern snuffs it for a moment: +5s, brief stun.
    if (G.mode === 'playing' && G.wispCooldown <= 0 && G.stun <= 0) {
      const pd = Math.hypot(wisp.x - G.player.x, wisp.y - G.player.y);
      if (pd < 0.42) {
        G.time += 5;
        G.stun = 0.9;
        G.wispCooldown = 2.5;
        G.queue = [];
        say('A will-o’-wisp snuffs your lantern! +5 seconds while you relight it.');
        burst(G.player.cx, G.player.cy, '#b7a6ff', 24, 1.6);
        G.audio.wisp();
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 7. Update loop (fixed-clamp dt, smooth cell-to-cell movement)
// ---------------------------------------------------------------------------

function update(dt) {
  G.animT += dt;
  if (G.messageT > 0) G.messageT -= dt;
  for (const pt of G.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vy += 1.6 * dt; pt.vx *= 0.98;
  }
  G.particles = G.particles.filter((pt) => pt.life > 0);
  // Lantern motes drifting up around the player.
  if (G.player && Math.random() < dt * 14) {
    G.particles.push({
      x: G.player.x + 0.5 + (Math.random() - 0.5) * 1.6,
      y: G.player.y + 0.5 + (Math.random() - 0.5) * 1.2,
      vx: (Math.random() - 0.5) * 0.14, vy: -0.22 - Math.random() * 0.25,
      life: 1.4 + Math.random(), maxLife: 2.4, colour: '#ffcf7d',
      size: 0.03 + Math.random() * 0.045,
    });
  }
  if (G.mode !== 'playing') return;

  G.time += dt;
  if (G.wispCooldown > 0) G.wispCooldown -= dt;
  updateWisps(dt);

  const player = G.player;
  if (G.stun > 0) { G.stun -= dt; return; }

  if (!player.moving) {
    let stepped = false;
    // Held keys take priority over a click-to-move queue.
    for (const code of G.held) {
      const d = DIRS[code];
      if (d) { G.queue = []; stepped = tryStep(d[0], d[1]); break; }
    }
    if (!stepped && G.queue.length) {
      const next = G.queue[0];
      if (tryStep(next.x - player.cx, next.y - player.cy)) G.queue.shift();
      else G.queue = [];
    }
  }
  if (player.moving) {
    const speed = 5.4; // cells per second
    const dx = player.tx - player.x, dy = player.ty - player.y;
    const dist = Math.hypot(dx, dy);
    const move = speed * dt;
    player.walkPhase += dt * 11;
    if (move >= dist) arrive();
    else { player.x += (dx / dist) * move; player.y += (dy / dist) * move; }
  }
}

let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  update(dt);
  drawGame(ctx, G);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// 8. Input: keyboard + mouse (buttons are registered by render.js each frame)
// ---------------------------------------------------------------------------

addEventListener('keydown', (e) => {
  if (DIRS[e.code]) {
    G.held.add(e.code);
    if (G.mode === 'playing') e.preventDefault();
    return;
  }
  if (e.repeat) return;
  G.audio.unlock();
  switch (e.code) {
    case 'Enter':
    case 'Space':
      if (G.mode === 'title') startRun();
      else if (G.mode === 'complete' || G.mode === 'campaign') nextLevel();
      else if (G.mode === 'paused') G.mode = 'playing';
      e.preventDefault();
      break;
    case 'KeyP':
    case 'Escape':
      if (G.mode === 'playing') G.mode = 'paused';
      else if (G.mode === 'paused') G.mode = 'playing';
      break;
    case 'KeyR':
      if (G.mode === 'playing' || G.mode === 'paused') restartLevel();
      break;
    case 'KeyN':
      if (G.mode === 'title' || G.mode === 'playing') newSeedRun();
      break;
    case 'KeyM':
      G.audio.muted = !G.audio.muted;
      say(G.audio.muted ? 'Sound off.' : 'Sound on.', 1.2);
      break;
    case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5':
      if (G.mode === 'title') {
        G.levelIndex = Math.min(LEVELS.length - 1, Number(e.code.slice(-1)) - 1);
        loadLevel(G.levelIndex, G.seed);
      }
      break;
  }
});
addEventListener('keyup', (e) => G.held.delete(e.code));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * VIEW.width,
    y: ((e.clientY - rect.top) / rect.height) * VIEW.height,
  };
}

canvas.addEventListener('mousemove', (e) => { G.mouse = canvasPos(e); });
canvas.addEventListener('click', (e) => {
  G.audio.unlock();
  const pos = canvasPos(e);
  for (const b of G.buttons) {
    if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
      handleAction(b.action, b.value);
      return;
    }
  }
  if (G.mode === 'playing' && G.world) {
    const cell = G.screenToCell ? G.screenToCell(pos.x, pos.y) : null;
    if (cell) clickMove(cell.x, cell.y);
  }
});

function handleAction(action, value) {
  G.audio.click();
  switch (action) {
    case 'start': startRun(); break;
    case 'next': nextLevel(); break;
    case 'restart': restartLevel(); break;
    case 'pause':
      if (G.mode === 'playing') G.mode = 'paused';
      else if (G.mode === 'paused') G.mode = 'playing';
      break;
    case 'resume': G.mode = 'playing'; break;
    case 'title':
      G.mode = 'title';
      loadLevel(G.levelIndex, G.seed);
      break;
    case 'mute':
      G.audio.muted = !G.audio.muted;
      break;
    case 'new-seed': newSeedRun(); break;
    case 'difficulty':
      G.difficulty = value;
      loadLevel(G.levelIndex, G.seed);
      break;
    case 'level':
      G.levelIndex = value;
      loadLevel(G.levelIndex, G.seed);
      break;
  }
}

// ---------------------------------------------------------------------------
// 9. Boot (with deterministic screenshot staging when ?shot= is present)
// ---------------------------------------------------------------------------

loadLevel(0, G.seed);
if (shotMode) {
  stageShot(G, shotMode, { loadLevel, reveal, burst, say });
}
requestAnimationFrame(frame);

// Small handle for automated playtests; harmless in normal play.
window.__atlas = { G, startRun, restartLevel, nextLevel, clickMove, tryStep };
