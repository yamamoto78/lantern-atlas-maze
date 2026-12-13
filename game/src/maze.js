// Procedural labyrinth generation for The Lantern Atlas.
//
// A maze is a cols×rows grid of cells; each cell stores a wall bitmask
// (N=1, E=2, S=4, W=8). Generation is an iterative recursive-backtracker
// (long, winding corridors) followed by "braiding": a fraction of dead ends
// have a wall knocked through, creating loops so route choice — and the
// click-to-move pathfinder — actually matters.
//
// Placement is deliberate, not random scatter:
//   * the exit is the cell farthest (by corridor distance) from the entrance;
//   * a barred gate sits on the solution path ~72% of the way to the exit;
//   * the brass key hides in a far dead end reachable *without* crossing the
//     gate, so the detour is always possible and always worth it;
//   * star-gems favour dead ends and far corners, rewarding exploration;
//   * wisps spawn far from the entrance and patrol the corridors.

import { makeRng, shuffle } from './rng.js';

export const WALL = { N: 1, E: 2, S: 4, W: 8 };
const DIRS = [
  { dx: 0, dy: -1, wall: WALL.N, opposite: WALL.S },
  { dx: 1, dy: 0, wall: WALL.E, opposite: WALL.W },
  { dx: 0, dy: 1, wall: WALL.S, opposite: WALL.N },
  { dx: -1, dy: 0, wall: WALL.W, opposite: WALL.E },
];

export const idx = (world, x, y) => y * world.cols + x;
export const inBounds = (world, x, y) => x >= 0 && y >= 0 && x < world.cols && y < world.rows;

/** Open neighbours of a cell (no wall between), as {x, y} list. */
export function neighbours(world, x, y) {
  const mask = world.walls[idx(world, x, y)];
  const out = [];
  for (const d of DIRS) {
    if (mask & d.wall) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (inBounds(world, nx, ny)) out.push({ x: nx, y: ny });
  }
  return out;
}

export function hasWall(world, x, y, dir) {
  return (world.walls[idx(world, x, y)] & WALL[dir]) !== 0;
}

/** Breadth-first distances from (sx, sy); optionally treating one cell as blocked. */
export function distances(world, sx, sy, blocked = null) {
  const dist = new Int32Array(world.cols * world.rows).fill(-1);
  const queue = [{ x: sx, y: sy }];
  dist[idx(world, sx, sy)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const n of neighbours(world, cur.x, cur.y)) {
      if (blocked && n.x === blocked.x && n.y === blocked.y) continue;
      const i = idx(world, n.x, n.y);
      if (dist[i] !== -1) continue;
      dist[i] = dist[idx(world, cur.x, cur.y)] + 1;
      queue.push(n);
    }
  }
  return dist;
}

/** Shortest corridor path from A to B (inclusive), or null if unreachable. */
export function findPath(world, sx, sy, tx, ty, blocked = null) {
  if (blocked && tx === blocked.x && ty === blocked.y) return null;
  const prev = new Int32Array(world.cols * world.rows).fill(-2);
  const queue = [{ x: sx, y: sy }];
  prev[idx(world, sx, sy)] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur.x === tx && cur.y === ty) break;
    for (const n of neighbours(world, cur.x, cur.y)) {
      if (blocked && n.x === blocked.x && n.y === blocked.y) continue;
      const i = idx(world, n.x, n.y);
      if (prev[i] !== -2) continue;
      prev[i] = idx(world, cur.x, cur.y);
      queue.push(n);
    }
  }
  if (prev[idx(world, tx, ty)] === -2) return null;
  const path = [];
  let cur = idx(world, tx, ty);
  while (cur !== -1) {
    path.push({ x: cur % world.cols, y: (cur / world.cols) | 0 });
    cur = prev[cur];
  }
  return path.reverse();
}

function carve(cols, rows, rng) {
  const walls = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const world = { cols, rows, walls };
  const stack = [{ x: 0, y: 0 }];
  visited[0] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!visited[ny * cols + nx]) options.push({ d, nx, ny });
    }
    if (!options.length) { stack.pop(); continue; }
    const { d, nx, ny } = options[(rng() * options.length) | 0];
    walls[idx(world, cur.x, cur.y)] &= ~d.wall;
    walls[idx(world, nx, ny)] &= ~d.opposite;
    visited[ny * cols + nx] = 1;
    stack.push({ x: nx, y: ny });
  }
  return world;
}

/** Knock through walls at a fraction of dead ends, creating loops. */
function braid(world, rng, fraction) {
  const deadEnds = [];
  for (let y = 0; y < world.rows; y++) {
    for (let x = 0; x < world.cols; x++) {
      if (neighbours(world, x, y).length === 1) deadEnds.push({ x, y });
    }
  }
  shuffle(rng, deadEnds);
  const count = Math.round(deadEnds.length * fraction);
  for (let i = 0; i < count; i++) {
    const { x, y } = deadEnds[i];
    const closed = DIRS.filter((d) => {
      const nx = x + d.dx, ny = y + d.dy;
      return inBounds(world, nx, ny) && (world.walls[idx(world, x, y)] & d.wall);
    });
    if (!closed.length) continue;
    const d = closed[(rng() * closed.length) | 0];
    world.walls[idx(world, x, y)] &= ~d.wall;
    world.walls[idx(world, x + d.dx, y + d.dy)] &= ~d.opposite;
  }
}

function farthestCell(world, dist, exclude = new Set()) {
  let best = null, bestD = -1;
  for (let y = 0; y < world.rows; y++) {
    for (let x = 0; x < world.cols; x++) {
      const d = dist[idx(world, x, y)];
      if (d > bestD && !exclude.has(idx(world, x, y))) { bestD = d; best = { x, y, d }; }
    }
  }
  return best;
}

/**
 * Build one chapter: maze + entrance/exit/gate/key/gems/wisps + par values.
 * Par steps = solution length plus the key detour; par time assumes a brisk
 * survey pace, so a clean run with a gem or two earns three stars.
 */
export function createLevel({ cols, rows, seed, gems: gemCount, wisps: wispCount, braid: braidFraction }) {
  const rng = makeRng(seed);
  const world = carve(cols, rows, rng);
  braid(world, rng, braidFraction);

  const start = { x: 0, y: rows - 1 };
  const distFromStart = distances(world, start.x, start.y);
  const exitCell = farthestCell(world, distFromStart);
  const exit = { x: exitCell.x, y: exitCell.y };
  const solution = findPath(world, start.x, start.y, exit.x, exit.y);

  // Gate on the solution path, well past halfway so the key hunt is a real leg.
  const gateAt = Math.min(solution.length - 2, Math.max(4, Math.round(solution.length * 0.72)));
  const gate = { ...solution[gateAt] };

  // Key: farthest reachable dead end (or far cell) without crossing the gate,
  // preferring cells off the solution path so it is a genuine detour.
  const distNoGate = distances(world, start.x, start.y, gate);
  const onSolution = new Set(solution.map((c) => idx(world, c.x, c.y)));
  let key = null, keyScore = -1;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const d = distNoGate[idx(world, x, y)];
      if (d < 6) continue;
      const deadEnd = neighbours(world, x, y).length === 1;
      const score = d + (deadEnd ? 14 : 0) + (onSolution.has(idx(world, x, y)) ? -10 : 6) + rng() * 4;
      if (score > keyScore) { keyScore = score; key = { x, y, taken: false }; }
    }
  }
  if (!key) key = { ...solution[Math.floor(solution.length * 0.35)], taken: false };

  // Gems: dead ends and far cells first, never on start/exit/gate/key.
  const reserved = new Set([
    idx(world, start.x, start.y), idx(world, exit.x, exit.y),
    idx(world, gate.x, gate.y), idx(world, key.x, key.y),
  ]);
  const candidates = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (reserved.has(idx(world, x, y))) continue;
      const d = distFromStart[idx(world, x, y)];
      const deadEnd = neighbours(world, x, y).length === 1;
      candidates.push({ x, y, score: (deadEnd ? 30 : 0) + d * 0.6 + rng() * 18 });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const gems = [];
  for (const c of candidates) {
    if (gems.length >= gemCount) break;
    if (gems.some((g) => Math.abs(g.x - c.x) + Math.abs(g.y - c.y) < 4)) continue;
    gems.push({ x: c.x, y: c.y, taken: false });
  }

  // Wisps patrol from far cells, never camping the entrance.
  const wispSpawns = candidates
    .filter((c) => distFromStart[idx(world, c.x, c.y)] > 10)
    .sort(() => rng() - 0.5);
  const wisps = [];
  for (const c of wispSpawns) {
    if (wisps.length >= wispCount) break;
    if (wisps.some((w) => Math.abs(w.cx - c.x) + Math.abs(w.cy - c.y) < 6)) continue;
    wisps.push({
      cx: c.x, cy: c.y, x: c.x, y: c.y, tx: c.x, ty: c.y, px: c.x, py: c.y,
      phase: rng() * Math.PI * 2,
    });
  }

  const keyDetour = Math.max(0, (distNoGate[idx(world, key.x, key.y)] || 0) * 0.7);
  const parSteps = Math.round(solution.length + keyDetour);
  const parTime = Math.round(parSteps / 2.7 + 16);

  return {
    cols, rows, walls: world.walls, start, exit, gate, key, gems, wisps,
    solution, parSteps, parTime, seed,
  };
}
