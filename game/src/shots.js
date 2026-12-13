// Deterministic screenshot staging (?shot=title|play|deep|win&seed=…).
//
// Each mode loads a fixed-seed chapter and walks the cartographer along the
// real solution path, revealing fog exactly as play would, then sets the
// clock / steps / gems to believable mid-run values. The captures therefore
// show genuine game states: a visible maze, the ★ exit beacon, an atlas
// minimap part-filled with ink, and a timed, step-counted HUD.

function place(G, cell) {
  const p = G.player;
  p.cx = cell.x; p.cy = cell.y;
  p.x = cell.x; p.y = cell.y;
  p.tx = cell.x; p.ty = cell.y;
  p.moving = false;
  p.face = 1;
}

/** Reveal fog along the solution path up to `fraction`, ending standing there. */
function walkSolution(G, api, fraction, branchReveal = false) {
  const solution = G.world.solution;
  const upto = Math.max(1, Math.min(solution.length - 1, Math.round(solution.length * fraction)));
  G.trail = [];
  for (let i = 0; i <= upto; i++) {
    place(G, solution[i]);
    api.reveal();
    G.trail.push({ x: solution[i].x, y: solution[i].y });
    // Occasionally ink a side turning, as a real survey would.
    if (branchReveal && i % 5 === 2) {
      const c = solution[i];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = c.x + dx, ny = c.y + dy;
        if (nx < 0 || ny < 0 || nx >= G.world.cols || ny >= G.world.rows) continue;
        place(G, { x: nx, y: ny });
        api.reveal();
      }
      place(G, c);
    }
  }
  return upto;
}

function takeGems(G, count) {
  let taken = 0;
  for (const gem of G.world.gems) {
    if (taken >= count) break;
    gem.taken = true;
    taken++;
  }
  G.gemsGot = taken;
}

export function stageShot(G, mode, api) {
  const seed = G.seed;
  if (mode === 'title') {
    api.loadLevel(0, seed);
    walkSolution(G, api, 0.42, true);
    G.steps = 41;
    G.time = 52.4;
    takeGems(G, 1);
    G.mode = 'title';
    return;
  }
  if (mode === 'play') {
    api.loadLevel(1, seed);
    // Early-mid survey: ~52% of the atlas inked at the staged seed, so the
    // minimap visibly contrasts filled parchment against blank page while
    // the player, ★ exit marker, timer and step count all stay in frame.
    const upto = walkSolution(G, api, 0.23, true);
    G.steps = upto + 17;
    G.time = 58.4;
    takeGems(G, 2);
    G.mode = 'playing';
    api.say('Star-gem inked into the atlas (2/5). The brass key is still out there…', 30);
    return;
  }
  if (mode === 'deep') {
    api.loadLevel(3, seed);
    const upto = walkSolution(G, api, 0.80, true);
    // Past the gate: key spent, gate open, most of the page inked.
    G.world.key.taken = true;
    G.hasKey = false;
    G.gateOpen = true;
    G.steps = upto + 34;
    G.time = 213.8;
    takeGems(G, 4);
    // Park a wisp two cells behind so the hazard reads in frame.
    const behind = G.world.solution[Math.max(0, upto - 3)];
    if (G.world.wisps[0]) {
      Object.assign(G.world.wisps[0], {
        cx: behind.x, cy: behind.y, x: behind.x, y: behind.y,
        tx: behind.x, ty: behind.y, px: behind.x, py: behind.y,
      });
    }
    G.mode = 'playing';
    api.say('The gate is open — follow the ★ beacon to the exit portal!', 30);
    api.burst(G.player.cx, G.player.cy, '#ffcf7d', 18, 1.4);
    return;
  }
  if (mode === 'win') {
    api.loadLevel(1, seed);
    walkSolution(G, api, 1, true);
    place(G, G.world.exit);
    api.reveal();
    G.world.key.taken = true;
    G.gateOpen = true;
    G.steps = G.world.parSteps - 6;
    G.time = G.world.parTime - 18.4;
    takeGems(G, 5);
    G.lastResult = {
      level: 1, time: G.time, steps: G.steps,
      gems: G.gemsGot, gemsTotal: G.world.gems.length,
      parTime: G.world.parTime, parSteps: G.world.parSteps, stars: 3,
      exploredPct: Math.round((100 * G.explored.size) / (G.world.cols * G.world.rows)),
    };
    G.totals = { time: G.time, steps: G.steps, gems: G.gemsGot, stars: 3 };
    G.mode = 'complete';
    api.burst(G.world.exit.x, G.world.exit.y, '#ffd98a', 40, 2.4);
    return;
  }
}
