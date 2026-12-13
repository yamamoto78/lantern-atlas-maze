// All canvas drawing for The Lantern Atlas.
//
// The scene is a lantern-lit hedge labyrinth seen from above: slate flagstone
// floors with procedural cracks and moss, living hedge walls built from
// overlapping leaf-clumps with amber rim light, a warm radial lantern glow
// around the cartographer, fog over un-inked cells, and a parchment atlas
// panel on the right whose minimap fills in cell by cell as you explore.
// The exit is a golden portal with a beacon column, plus an edge arrow when
// it is off-screen or still in fog, so the way out is always marked.

import { VIEW, PALETTE, LEVELS, DIFFICULTIES } from './config.js';
import { hash2 } from './rng.js';
import { idx, hasWall } from './maze.js';

const { width: W, height: H, hudH: HUD_H, panelW: PANEL_W } = VIEW;
const MAZE_W = W - PANEL_W;
const MAZE_H = H - HUD_H;

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function button(ctx, G, x, y, w, h, label, action, value, opts = {}) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  ctx.save();
  roundRect(ctx, x, y, w, h, 9);
  ctx.fillStyle = opts.active
    ? 'rgba(231,154,60,0.92)'
    : hover ? 'rgba(255,207,125,0.28)' : 'rgba(16,40,50,0.88)';
  ctx.fill();
  ctx.strokeStyle = opts.active ? '#ffe3ae' : PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = opts.active ? '#2a1a08' : PALETTE.parchment;
  ctx.font = `${opts.bold ? '700 ' : '600 '}${opts.fontSize || 15}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
  G.buttons.push({ x, y, w, h, action, value });
  return hover;
}

function panel(ctx, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.restore();
  roundRect(ctx, x, y, w, h, 16);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  roundRect(ctx, x + 6, y + 6, w - 12, h - 12, 12);
  ctx.strokeStyle = 'rgba(255,207,125,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

// Camera: tile size fits small chapters whole, then follows the cartographer.
function camera(G) {
  const w = G.world;
  const fit = Math.min(MAZE_W / w.cols, MAZE_H / w.rows);
  const tile = Math.max(47, Math.min(64, fit * 0.985));
  const viewCols = MAZE_W / tile;
  const viewRows = MAZE_H / tile;
  let camX = G.player.x + 0.5 - viewCols / 2;
  let camY = G.player.y + 0.5 - viewRows / 2;
  const pad = 1.15;
  camX = w.cols <= viewCols ? (w.cols - viewCols) / 2
    : Math.max(-pad, Math.min(w.cols - viewCols + pad, camX));
  camY = w.rows <= viewRows ? (w.rows - viewRows) / 2
    : Math.max(-pad, Math.min(w.rows - viewRows + pad, camY));
  return { tile, camX, camY };
}

const toScreen = (cam, cx, cy) => ({
  x: (cx - cam.camX) * cam.tile,
  y: HUD_H + (cy - cam.camY) * cam.tile,
});

// ---------------------------------------------------------------------------
// Maze scene
// ---------------------------------------------------------------------------

function drawFloor(ctx, G, cam) {
  const w = G.world;
  const t = G.animT;
  for (let y = 0; y < w.rows; y++) {
    for (let x = 0; x < w.cols; x++) {
      const i = idx(w, x, y);
      const { x: sx, y: sy } = toScreen(cam, x, y);
      if (sx + cam.tile < 0 || sy + cam.tile < HUD_H || sx > MAZE_W || sy > H) continue;
      const explored = G.explored.has(i);
      const visible = G.visible.has(i);
      if (!explored) {
        // Un-inked parchment-dark: faint survey dots and contour arcs.
        ctx.fillStyle = (x + y) % 2 ? '#0c1c26' : '#0a1822';
        ctx.fillRect(sx, sy, cam.tile + 1, cam.tile + 1);
        ctx.fillStyle = 'rgba(201,180,137,0.10)';
        ctx.beginPath();
        ctx.arc(sx + cam.tile / 2, sy + cam.tile / 2, 1.6, 0, Math.PI * 2);
        ctx.fill();
        if (hash2(x, y, 7) > 0.72) {
          ctx.strokeStyle = 'rgba(201,180,137,0.07)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(sx + cam.tile * hash2(x, y, 8), sy + cam.tile * hash2(x, y, 9), cam.tile * 0.42, 0.4, 2.4);
          ctx.stroke();
        }
        continue;
      }
      const base = (x + y) % 2 ? PALETTE.floorA : PALETTE.floorB;
      ctx.fillStyle = visible ? base : PALETTE.floorDim;
      ctx.fillRect(sx, sy, cam.tile + 1, cam.tile + 1);
      // Flagstone inset + procedural speckle, cracks, moss.
      ctx.strokeStyle = visible ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(sx + 2.5, sy + 2.5, cam.tile - 5, cam.tile - 5);
      for (let k = 0; k < 5; k++) {
        const hx = hash2(x, y, 20 + k), hy = hash2(x, y, 40 + k);
        ctx.fillStyle = k < 2
          ? `rgba(76,154,104,${visible ? 0.20 : 0.10})`
          : `rgba(242,227,194,${visible ? 0.10 : 0.05})`;
        ctx.beginPath();
        ctx.ellipse(sx + hx * cam.tile, sy + hy * cam.tile, 2 + hx * 4, 1.4 + hy * 2.6, hx * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (hash2(x, y, 60) > 0.62) {
        ctx.strokeStyle = `rgba(0,0,0,${visible ? 0.30 : 0.22})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        let px = sx + hash2(x, y, 61) * cam.tile;
        let py = sy + 4;
        ctx.moveTo(px, py);
        for (let s = 0; s < 3; s++) {
          px += (hash2(x, y, 62 + s) - 0.5) * cam.tile * 0.4;
          py += cam.tile * 0.3;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      // Ink footprints: the trail you have actually walked.
      void t;
    }
  }
  // Walked trail as fading ink dots.
  ctx.fillStyle = 'rgba(255,207,125,0.35)';
  for (let i = 0; i < G.trail.length; i++) {
    const c = G.trail[i];
    const { x: sx, y: sy } = toScreen(cam, c.x + 0.5, c.y + 0.5);
    if (sx < 0 || sx > MAZE_W || sy < HUD_H || sy > H) continue;
    ctx.globalAlpha = 0.10 + 0.30 * (i / Math.max(1, G.trail.length));
    ctx.beginPath();
    ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function hedgeSegment(ctx, x1, y1, x2, y2, tile, seedKey, lit) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(3, Math.round(len / (tile * 0.22)));
  // Shadowed base stroke.
  ctx.strokeStyle = 'rgba(4,14,12,0.85)';
  ctx.lineWidth = tile * 0.34;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1 + 3); ctx.lineTo(x2, y2 + 3); ctx.stroke();
  // Leaf clumps along the segment, jittered by a stable hash.
  for (let s = 0; s <= steps; s++) {
    const f = s / steps;
    const jx = (hash2(seedKey, s, 101) - 0.5) * tile * 0.14;
    const jy = (hash2(seedKey, s, 102) - 0.5) * tile * 0.14;
    const cx = x1 + (x2 - x1) * f + jx;
    const cy = y1 + (y2 - y1) * f + jy;
    const r = tile * (0.17 + hash2(seedKey, s, 103) * 0.09);
    const grad = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.15, cx, cy, r);
    if (lit) {
      grad.addColorStop(0, PALETTE.hedgeLight);
      grad.addColorStop(0.55, PALETTE.hedge);
      grad.addColorStop(1, PALETTE.hedgeDark);
    } else {
      grad.addColorStop(0, '#33654c');
      grad.addColorStop(1, '#1c4536');
    }
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  // Amber rim light on the lantern side.
  if (lit) {
    ctx.strokeStyle = 'rgba(255,207,125,0.20)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1, y1 - tile * 0.13); ctx.lineTo(x2, y2 - tile * 0.13); ctx.stroke();
  }
}

function drawWalls(ctx, G, cam) {
  const w = G.world;
  for (let y = 0; y < w.rows; y++) {
    for (let x = 0; x < w.cols; x++) {
      if (!G.explored.has(idx(w, x, y))) continue;
      const lit = G.visible.has(idx(w, x, y));
      const { x: sx, y: sy } = toScreen(cam, x, y);
      const t = cam.tile;
      if (sx + t < -t || sy + t < HUD_H - t || sx > MAZE_W + t || sy > H + t) continue;
      if (hasWall(w, x, y, 'N')) hedgeSegment(ctx, sx, sy, sx + t, sy, t, x * 131 + y * 17, lit);
      if (hasWall(w, x, y, 'W')) hedgeSegment(ctx, sx, sy, sx, sy + t, t, x * 57 + y * 211, lit);
      if (y === w.rows - 1 && hasWall(w, x, y, 'S')) hedgeSegment(ctx, sx, sy + t, sx + t, sy + t, t, x * 91 + 7, lit);
      if (x === w.cols - 1 && hasWall(w, x, y, 'E')) hedgeSegment(ctx, sx + t, sy, sx + t, sy + t, t, y * 97 + 13, lit);
    }
  }
}

function drawStar(ctx, cx, cy, r, colour, rotation = -Math.PI / 2) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * 0.45 : r;
    const a = (i / 10) * Math.PI * 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.restore();
}

function drawItems(ctx, G, cam) {
  const w = G.world;
  const t = cam.tile;
  const pulse = 0.5 + 0.5 * Math.sin(G.animT * 3.2);

  // Entrance marker.
  {
    const { x: sx, y: sy } = toScreen(cam, w.start.x + 0.5, w.start.y + 0.5);
    ctx.strokeStyle = 'rgba(242,227,194,0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(sx, sy, t * 0.34, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(242,227,194,0.8)';
    ctx.font = `700 ${Math.max(10, t * 0.2)}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('IN', sx, sy + t * 0.52);
  }

  // Star-gems.
  for (const gem of w.gems) {
    if (gem.taken || !G.explored.has(idx(w, gem.x, gem.y))) continue;
    const { x: sx, y: sy } = toScreen(cam, gem.x + 0.5, gem.y + 0.5);
    const bob = Math.sin(G.animT * 2.6 + gem.x * 1.7 + gem.y) * t * 0.05;
    const glow = ctx.createRadialGradient(sx, sy + bob, 1, sx, sy + bob, t * 0.55);
    glow.addColorStop(0, 'rgba(127,231,210,0.55)');
    glow.addColorStop(1, 'rgba(127,231,210,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy + bob, t * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(sx, sy + bob);
    ctx.rotate(Math.PI / 4);
    const r = t * (0.16 + pulse * 0.02);
    ctx.fillStyle = PALETTE.teal;
    ctx.strokeStyle = '#eafffa';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.rect(-r, -r, r * 2, r * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.35, r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Brass key.
  if (w.key && !w.key.taken && G.explored.has(idx(w, w.key.x, w.key.y))) {
    const { x: sx, y: sy } = toScreen(cam, w.key.x + 0.5, w.key.y + 0.5);
    const bob = Math.sin(G.animT * 2.2) * t * 0.06;
    const glow = ctx.createRadialGradient(sx, sy + bob, 1, sx, sy + bob, t * 0.7);
    glow.addColorStop(0, 'rgba(255,207,125,0.65)');
    glow.addColorStop(1, 'rgba(255,207,125,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy + bob, t * 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(sx, sy + bob);
    ctx.rotate(-0.6 + Math.sin(G.animT * 1.8) * 0.12);
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = Math.max(3, t * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-t * 0.16, 0, t * 0.15, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-t * 0.02, 0); ctx.lineTo(t * 0.34, 0);
    ctx.moveTo(t * 0.22, 0); ctx.lineTo(t * 0.22, t * 0.15);
    ctx.moveTo(t * 0.34, 0); ctx.lineTo(t * 0.34, t * 0.19);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ffe3ae';
    ctx.font = `700 ${Math.max(10, t * 0.19)}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('KEY', sx, sy + t * 0.55);
  }

  // Barred gate.
  if (w.gate && G.explored.has(idx(w, w.gate.x, w.gate.y))) {
    const { x: sx, y: sy } = toScreen(cam, w.gate.x, w.gate.y);
    ctx.save();
    if (G.gateOpen) ctx.globalAlpha = 0.35;
    ctx.fillStyle = 'rgba(30,20,12,0.75)';
    ctx.fillRect(sx + 3, sy + 3, t - 6, t - 6);
    ctx.strokeStyle = G.gateOpen ? '#8a7a5c' : '#d9a84e';
    ctx.lineWidth = Math.max(3, t * 0.06);
    for (let i = 0; i < 4; i++) {
      const bx = sx + t * (0.2 + i * 0.2);
      ctx.beginPath(); ctx.moveTo(bx, sy + 4); ctx.lineTo(bx, sy + t - 4); ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(sx + 3, sy + t * 0.3); ctx.lineTo(sx + t - 3, sy + t * 0.3);
    ctx.moveTo(sx + 3, sy + t * 0.72); ctx.lineTo(sx + t - 3, sy + t * 0.72);
    ctx.stroke();
    if (!G.gateOpen) {
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(sx + t / 2, sy + t / 2, t * 0.13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a2f0d';
      ctx.beginPath(); ctx.arc(sx + t / 2, sy + t / 2 - 2, t * 0.045, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(sx + t / 2 - 2, sy + t / 2, 4, t * 0.09);
    }
    ctx.restore();
    ctx.fillStyle = G.gateOpen ? 'rgba(242,227,194,0.6)' : '#ffe3ae';
    ctx.font = `700 ${Math.max(10, t * 0.19)}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(G.gateOpen ? 'GATE OPEN' : 'LOCKED GATE', sx + t / 2, sy - 6);
  }

  // Exit portal with beacon column (drawn when explored; the edge arrow and
  // minimap star mark it before then).
  if (G.explored.has(idx(w, w.exit.x, w.exit.y))) {
    const { x: sx, y: sy } = toScreen(cam, w.exit.x + 0.5, w.exit.y + 0.5);
    const beam = ctx.createLinearGradient(sx, sy - t * 2.4, sx, sy);
    beam.addColorStop(0, 'rgba(255,217,138,0)');
    beam.addColorStop(1, `rgba(255,217,138,${0.30 + pulse * 0.18})`);
    ctx.fillStyle = beam;
    ctx.fillRect(sx - t * 0.20, sy - t * 2.4, t * 0.40, t * 2.4);
    const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, t * 0.95);
    glow.addColorStop(0, 'rgba(255,217,138,0.75)');
    glow.addColorStop(1, 'rgba(255,217,138,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy, t * 0.95, 0, Math.PI * 2); ctx.fill();
    // Stone arch + swirling portal.
    ctx.strokeStyle = '#c9b489';
    ctx.lineWidth = Math.max(4, t * 0.09);
    ctx.beginPath(); ctx.arc(sx, sy + t * 0.18, t * 0.36, Math.PI, 0); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx - t * 0.36, sy + t * 0.18); ctx.lineTo(sx - t * 0.36, sy + t * 0.42);
    ctx.moveTo(sx + t * 0.36, sy + t * 0.18); ctx.lineTo(sx + t * 0.36, sy + t * 0.42);
    ctx.stroke();
    for (let ring = 0; ring < 3; ring++) {
      ctx.strokeStyle = `rgba(255,${205 - ring * 25},${110 + ring * 30},${0.9 - ring * 0.22})`;
      ctx.lineWidth = 2.6 - ring * 0.5;
      ctx.beginPath();
      ctx.ellipse(sx, sy + t * 0.1, t * (0.27 - ring * 0.07), t * (0.34 - ring * 0.08),
        Math.sin(G.animT * 1.6 + ring) * 0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawStar(ctx, sx, sy - t * 0.62, t * (0.17 + pulse * 0.03), '#ffd98a', G.animT * 0.8);
    ctx.fillStyle = '#ffe3ae';
    ctx.font = `800 ${Math.max(11, t * 0.22)}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', sx, sy + t * 0.68);
  }
}

function drawWisps(ctx, G, cam) {
  const t = cam.tile;
  for (const wisp of G.world.wisps) {
    if (!G.explored.has(idx(G.world, Math.round(wisp.x), Math.round(wisp.y)))) continue;
    const bob = Math.sin(G.animT * 3 + wisp.phase) * t * 0.07;
    const { x: sx, y: sy } = toScreen(cam, wisp.x + 0.5, wisp.y + 0.5);
    const glow = ctx.createRadialGradient(sx, sy + bob, 1, sx, sy + bob, t * 0.62);
    glow.addColorStop(0, 'rgba(183,166,255,0.65)');
    glow.addColorStop(1, 'rgba(183,166,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy + bob, t * 0.62, 0, Math.PI * 2); ctx.fill();
    // Flame body with a trailing tail.
    ctx.fillStyle = 'rgba(183,166,255,0.92)';
    ctx.beginPath();
    ctx.moveTo(sx, sy + bob - t * 0.30);
    ctx.quadraticCurveTo(sx + t * 0.20, sy + bob - t * 0.05, sx + t * 0.13, sy + bob + t * 0.16);
    ctx.quadraticCurveTo(sx + t * 0.05, sy + bob + t * 0.34, sx, sy + bob + t * 0.22);
    ctx.quadraticCurveTo(sx - t * 0.05, sy + bob + t * 0.34, sx - t * 0.13, sy + bob + t * 0.16);
    ctx.quadraticCurveTo(sx - t * 0.20, sy + bob - t * 0.05, sx, sy + bob - t * 0.30);
    ctx.fill();
    ctx.fillStyle = '#f4efff';
    ctx.beginPath(); ctx.arc(sx, sy + bob + t * 0.02, t * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c2150';
    ctx.beginPath();
    ctx.arc(sx - t * 0.045, sy + bob, 2.2, 0, Math.PI * 2);
    ctx.arc(sx + t * 0.045, sy + bob, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayer(ctx, G, cam) {
  const p = G.player;
  const t = cam.tile;
  const { x: sx, y: sy } = toScreen(cam, p.x + 0.5, p.y + 0.5);
  const walking = p.moving;
  const bob = walking ? Math.abs(Math.sin(p.walkPhase)) * t * 0.05 : Math.sin(G.animT * 2) * t * 0.015;
  const stunned = G.stun > 0;
  const flicker = stunned ? (Math.sin(G.animT * 40) > 0 ? 0.25 : 0.9) : 1;

  // Lantern glow pool.
  const glowR = t * 3.4;
  const glow = ctx.createRadialGradient(sx, sy, t * 0.2, sx, sy, glowR);
  glow.addColorStop(0, `rgba(255,190,100,${0.34 * flicker})`);
  glow.addColorStop(0.55, `rgba(255,170,80,${0.13 * flicker})`);
  glow.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(sx, sy, glowR, 0, Math.PI * 2); ctx.fill();

  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + t * 0.36, t * 0.27, t * 0.10, 0, 0, Math.PI * 2);
  ctx.fill();

  const face = p.face;
  const bodyY = sy - bob;
  // Cloak (deep teal with amber trim), hood, scarf.
  ctx.fillStyle = '#14535a';
  ctx.beginPath();
  ctx.moveTo(sx, bodyY - t * 0.42);
  ctx.quadraticCurveTo(sx + t * 0.30, bodyY - t * 0.18, sx + t * 0.27, bodyY + t * 0.34);
  ctx.quadraticCurveTo(sx, bodyY + t * 0.44, sx - t * 0.27, bodyY + t * 0.34);
  ctx.quadraticCurveTo(sx - t * 0.30, bodyY - t * 0.18, sx, bodyY - t * 0.42);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,125,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx - t * 0.27, bodyY + t * 0.34);
  ctx.quadraticCurveTo(sx, bodyY + t * 0.44, sx + t * 0.27, bodyY + t * 0.34);
  ctx.stroke();
  // Boots peeking while walking.
  if (walking) {
    ctx.fillStyle = '#3a2a18';
    const stride = Math.sin(p.walkPhase) * t * 0.13;
    ctx.beginPath(); ctx.ellipse(sx - t * 0.11 + stride * 0.4, sy + t * 0.40, t * 0.09, t * 0.05, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(sx + t * 0.11 - stride * 0.4, sy + t * 0.40, t * 0.09, t * 0.05, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Hood + face.
  ctx.fillStyle = '#1b6a72';
  ctx.beginPath(); ctx.arc(sx, bodyY - t * 0.30, t * 0.21, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6cfa5';
  ctx.beginPath(); ctx.arc(sx + face * t * 0.03, bodyY - t * 0.27, t * 0.135, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#33241a';
  ctx.beginPath();
  ctx.arc(sx + face * t * 0.03 - t * 0.05, bodyY - t * 0.29, 2.1, 0, Math.PI * 2);
  ctx.arc(sx + face * t * 0.03 + t * 0.05, bodyY - t * 0.29, 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a5a3a';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(sx + face * t * 0.03, bodyY - t * 0.235, t * 0.05, 0.25, Math.PI - 0.25); ctx.stroke();
  // Amber scarf.
  ctx.fillStyle = PALETTE.amberDeep;
  roundRect(ctx, sx - t * 0.16, bodyY - t * 0.15, t * 0.32, t * 0.10, t * 0.05);
  ctx.fill();
  const scarfWave = Math.sin(G.animT * 5) * t * 0.04;
  ctx.beginPath();
  ctx.moveTo(sx - face * t * 0.14, bodyY - t * 0.08);
  ctx.quadraticCurveTo(sx - face * t * 0.34, bodyY + t * 0.06 + scarfWave, sx - face * t * 0.30, bodyY + t * 0.26 + scarfWave);
  ctx.lineTo(sx - face * t * 0.16, bodyY + t * 0.16);
  ctx.closePath(); ctx.fill();
  // Satchel with a rolled chart.
  ctx.fillStyle = '#7a5326';
  roundRect(ctx, sx - face * t * 0.30, bodyY + t * 0.08, t * 0.17, t * 0.20, 3);
  ctx.fill();
  ctx.fillStyle = PALETTE.parchment;
  ctx.save();
  ctx.translate(sx - face * t * 0.22, bodyY + t * 0.02);
  ctx.rotate(face * 0.5);
  ctx.fillRect(-2.5, -t * 0.14, 5, t * 0.18);
  ctx.restore();

  // Swinging lantern in the leading hand.
  const swing = Math.sin(walking ? p.walkPhase * 0.9 : G.animT * 2.2) * 0.22;
  const handX = sx + face * t * 0.30;
  const handY = bodyY + t * 0.06;
  const lx = handX + Math.sin(swing) * t * 0.16 + face * t * 0.05;
  const ly = handY + t * 0.24;
  ctx.strokeStyle = '#2a1f14';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(handX, handY); ctx.lineTo(lx, ly - t * 0.13); ctx.stroke();
  const lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, t * 0.62);
  lampGlow.addColorStop(0, `rgba(255,220,150,${0.85 * flicker})`);
  lampGlow.addColorStop(1, 'rgba(255,190,100,0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath(); ctx.arc(lx, ly, t * 0.62, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2c18';
  roundRect(ctx, lx - t * 0.09, ly - t * 0.14, t * 0.18, t * 0.27, 3);
  ctx.fill();
  ctx.fillStyle = stunned ? '#8a6a3a' : '#ffe9b0';
  roundRect(ctx, lx - t * 0.06, ly - t * 0.09, t * 0.12, t * 0.17, 2);
  ctx.fill();
  ctx.fillStyle = '#fff8e0';
  ctx.beginPath();
  ctx.ellipse(lx, ly, t * 0.028, t * (0.055 + Math.sin(G.animT * 9) * 0.012), 0, 0, Math.PI * 2);
  ctx.fill();
  if (stunned) {
    ctx.fillStyle = PALETTE.violet;
    ctx.font = `700 ${t * 0.3}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('✦ ✦', sx, bodyY - t * 0.58 + Math.sin(G.animT * 6) * 3);
  }
}

function drawParticles(ctx, G, cam) {
  for (const pt of G.particles) {
    const { x: sx, y: sy } = toScreen(cam, pt.x, pt.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
    ctx.fillStyle = pt.colour;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1.2, pt.size * cam.tile), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Edge arrow: the exit beacon is always marked, even through fog/off-screen.
function drawExitArrow(ctx, G, cam) {
  if (G.mode === 'complete' || G.mode === 'campaign') return;
  const w = G.world;
  const exitScreen = toScreen(cam, w.exit.x + 0.5, w.exit.y + 0.5);
  const onScreen = exitScreen.x > 30 && exitScreen.x < MAZE_W - 30
    && exitScreen.y > HUD_H + 30 && exitScreen.y < H - 30;
  if (onScreen && G.explored.has(idx(w, w.exit.x, w.exit.y))) return;
  const p = toScreen(cam, G.player.x + 0.5, G.player.y + 0.5);
  const angle = Math.atan2(exitScreen.y - p.y, exitScreen.x - p.x);
  const ex = Math.max(46, Math.min(MAZE_W - 46, exitScreen.x));
  const ey = Math.max(HUD_H + 46, Math.min(H - 46, exitScreen.y));
  const pulse = 0.5 + 0.5 * Math.sin(G.animT * 3.4);
  ctx.save();
  ctx.translate(ex, ey);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 44);
  glow.addColorStop(0, `rgba(255,217,138,${0.35 + pulse * 0.2})`);
  glow.addColorStop(1, 'rgba(255,217,138,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(angle);
  ctx.fillStyle = '#ffd98a';
  ctx.strokeStyle = '#7a5326';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(20, 0); ctx.lineTo(-6, -12); ctx.lineTo(-1, 0); ctx.lineTo(-6, 12);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  drawStar(ctx, ex, ey - 26, 9 + pulse * 2, '#ffd98a');
  ctx.fillStyle = '#ffe3ae';
  ctx.font = '800 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', ex, ey + 34);
}

function drawFogAndVignette(ctx, G, cam) {
  const p = toScreen(cam, G.player.x + 0.5, G.player.y + 0.5);
  const r = cam.tile * 5.6;
  const grad = ctx.createRadialGradient(p.x, p.y, r * 0.35, p.x, p.y, r);
  grad.addColorStop(0, 'rgba(6,14,22,0)');
  grad.addColorStop(1, 'rgba(6,14,22,0.30)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, HUD_H, MAZE_W, MAZE_H);
}

// ---------------------------------------------------------------------------
// HUD + atlas panel (minimap that fills as you explore)
// ---------------------------------------------------------------------------

function hudStat(ctx, x, label, value, colour = PALETTE.parchment) {
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(201,180,137,0.85)';
  ctx.font = '700 10.5px "Segoe UI", sans-serif';
  ctx.fillText(label, x, 22);
  ctx.fillStyle = colour;
  ctx.font = '800 21.5px "Segoe UI", sans-serif';
  ctx.fillText(value, x, 50);
}

function drawHud(ctx, G) {
  ctx.fillStyle = '#0d1f2a';
  ctx.fillRect(0, 0, W, HUD_H);
  ctx.fillStyle = 'rgba(255,207,125,0.5)';
  ctx.fillRect(0, HUD_H - 2, W, 2);

  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '700 19px Georgia, serif';
  ctx.fillText('✦ The Lantern Atlas', 18, 29);
  ctx.fillStyle = 'rgba(242,227,194,0.75)';
  ctx.font = '600 12.5px "Segoe UI", sans-serif';
  ctx.fillText(LEVELS[G.levelIndex].name, 20, 51);

  const w = G.world;
  hudStat(ctx, 330, 'TIME', formatTime(G.time), '#ffe3ae');
  hudStat(ctx, 452, 'STEPS', String(G.steps));
  hudStat(ctx, 552, 'STAR-GEMS', `${G.gemsGot} / ${w.gems.length}`, PALETTE.teal);
  const keyText = G.gateOpen ? 'GATE OPEN' : G.hasKey ? 'KEY HELD' : 'FIND KEY';
  hudStat(ctx, 684, 'BRASS KEY', keyText, G.hasKey || G.gateOpen ? '#ffd98a' : 'rgba(242,227,194,0.55)');
  const pct = Math.round((100 * G.explored.size) / (w.cols * w.rows));
  hudStat(ctx, 850, 'MAPPED', `${pct}%`);

  button(ctx, G, W - PANEL_W + 18, 13, 88, 40, G.mode === 'paused' ? '▶ Resume' : '❚❚ Pause', 'pause');
  button(ctx, G, W - PANEL_W + 116, 13, 88, 40, '↺ Restart', 'restart');
  button(ctx, G, W - PANEL_W + 214, 13, 98, 40, G.audio.muted ? '🔇 Sound' : '🔊 Sound', 'mute');
}

function drawAtlasPanel(ctx, G) {
  const x0 = W - PANEL_W;
  ctx.fillStyle = '#0e2230';
  ctx.fillRect(x0, HUD_H, PANEL_W, MAZE_H);
  ctx.fillStyle = 'rgba(255,207,125,0.35)';
  ctx.fillRect(x0, HUD_H, 2, MAZE_H);

  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '700 17px Georgia, serif';
  ctx.fillText('The Atlas Page', x0 + 20, HUD_H + 34);
  ctx.fillStyle = 'rgba(242,227,194,0.78)';
  ctx.font = '600 12px "Segoe UI", sans-serif';
  ctx.fillText('Ink fills in as you explore — blank is unvisited.', x0 + 20, HUD_H + 54);

  // Parchment minimap.
  const w = G.world;
  const mapX = x0 + 20, mapY = HUD_H + 68;
  const mapW = PANEL_W - 40, mapH = 330;
  const cell = Math.min(mapW / w.cols, mapH / w.rows);
  const mw = cell * w.cols, mh = cell * w.rows;
  const mx = mapX + (mapW - mw) / 2, my = mapY + (mapH - mh) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 14;
  roundRect(ctx, mx - 9, my - 9, mw + 18, mh + 18, 10);
  ctx.fillStyle = '#e9d9b4';
  ctx.fill();
  ctx.restore();
  roundRect(ctx, mx - 9, my - 9, mw + 18, mh + 18, 10);
  ctx.strokeStyle = '#a98d5a';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  for (let y = 0; y < w.rows; y++) {
    for (let x = 0; x < w.cols; x++) {
      const i = idx(w, x, y);
      const cx = mx + x * cell, cy = my + y * cell;
      if (!G.explored.has(i)) {
        ctx.fillStyle = (x + y) % 2 ? '#cdbb92' : '#c4b086';
        ctx.fillRect(cx, cy, cell + 0.6, cell + 0.6);
        continue;
      }
      ctx.fillStyle = G.visible.has(i) ? '#2a6a63' : '#7fa393';
      ctx.fillRect(cx, cy, cell + 0.6, cell + 0.6);
    }
  }
  // Hedge walls on the inked portion.
  ctx.strokeStyle = '#173f33';
  ctx.lineWidth = Math.max(1.6, cell * 0.22);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < w.rows; y++) {
    for (let x = 0; x < w.cols; x++) {
      if (!G.explored.has(idx(w, x, y))) continue;
      const cx = mx + x * cell, cy = my + y * cell;
      if (hasWall(w, x, y, 'N')) { ctx.moveTo(cx, cy); ctx.lineTo(cx + cell, cy); }
      if (hasWall(w, x, y, 'W')) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + cell); }
      if (y === w.rows - 1 && hasWall(w, x, y, 'S')) { ctx.moveTo(cx, cy + cell); ctx.lineTo(cx + cell, cy + cell); }
      if (x === w.cols - 1 && hasWall(w, x, y, 'E')) { ctx.moveTo(cx + cell, cy); ctx.lineTo(cx + cell, cy + cell); }
    }
  }
  ctx.stroke();

  const dot = (cx, cy, r, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.arc(mx + (cx + 0.5) * cell, my + (cy + 0.5) * cell, r, 0, Math.PI * 2); ctx.fill();
  };
  for (const gem of w.gems) {
    if (!gem.taken && G.explored.has(idx(w, gem.x, gem.y))) dot(gem.x, gem.y, Math.max(2.4, cell * 0.22), '#0e7d6c');
  }
  if (w.key && !w.key.taken && G.explored.has(idx(w, w.key.x, w.key.y))) {
    dot(w.key.x, w.key.y, Math.max(3, cell * 0.3), '#b57a14');
  }
  if (w.gate && G.explored.has(idx(w, w.gate.x, w.gate.y))) {
    ctx.fillStyle = G.gateOpen ? '#7a8a6a' : '#a33d1f';
    const gx = mx + w.gate.x * cell, gy = my + w.gate.y * cell;
    ctx.fillRect(gx + cell * 0.18, gy + cell * 0.18, cell * 0.64, cell * 0.64);
  }
  dot(w.start.x, w.start.y, Math.max(2.6, cell * 0.24), '#f2e3c2');
  // The exit beacon star is always inked — the way out is worth finding.
  const pulse = 0.5 + 0.5 * Math.sin(G.animT * 3.4);
  drawStar(ctx, mx + (w.exit.x + 0.5) * cell, my + (w.exit.y + 0.5) * cell,
    Math.max(7, cell * 0.62) + pulse * 1.6, '#e79a3c');
  drawStar(ctx, mx + (w.exit.x + 0.5) * cell, my + (w.exit.y + 0.5) * cell,
    Math.max(4, cell * 0.36), '#ffe3ae');
  // Player: pulsing amber lantern dot with a white core.
  const px = mx + (G.player.x + 0.5) * cell, py = my + (G.player.y + 0.5) * cell;
  ctx.fillStyle = `rgba(231,154,60,${0.35 + pulse * 0.25})`;
  ctx.beginPath(); ctx.arc(px, py, Math.max(7, cell * 0.8), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e79a3c';
  ctx.beginPath(); ctx.arc(px, py, Math.max(3.6, cell * 0.34), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff8e0';
  ctx.beginPath(); ctx.arc(px, py, Math.max(1.8, cell * 0.16), 0, Math.PI * 2); ctx.fill();

  // Mapped progress bar.
  const pct = G.explored.size / (w.cols * w.rows);
  const barY = my + mh + 34;
  ctx.fillStyle = 'rgba(242,227,194,0.85)';
  ctx.font = '700 12px "Segoe UI", sans-serif';
  ctx.fillText(`Atlas inked: ${Math.round(pct * 100)}%  ·  Seed ${G.seed}`, x0 + 20, barY);
  roundRect(ctx, x0 + 20, barY + 10, PANEL_W - 40, 12, 6);
  ctx.fillStyle = 'rgba(242,227,194,0.16)';
  ctx.fill();
  if (pct > 0) {
    roundRect(ctx, x0 + 20, barY + 10, (PANEL_W - 40) * pct, 12, 6);
    ctx.fillStyle = PALETTE.amberDeep;
    ctx.fill();
  }

  // Legend + objective.
  const ly = barY + 58;
  ctx.font = '600 13px "Segoe UI", sans-serif';
  const legend = [
    ['★', '#ffd98a', 'Exit beacon — reach it to finish'],
    ['◆', PALETTE.teal, 'Star-gem — detour for a better rating'],
    ['●', '#ffd98a', 'Brass key — opens the barred gate'],
    ['▦', '#ff9d7d', 'Locked gate on the beacon road'],
    ['●', PALETTE.violet, 'Will-o’-wisp — snuffs lantern, +5s'],
  ];
  legend.forEach(([glyph, colour, text], i) => {
    ctx.fillStyle = colour;
    ctx.font = '700 14px "Segoe UI", sans-serif';
    ctx.fillText(glyph, x0 + 22, ly + i * 24);
    ctx.fillStyle = 'rgba(242,227,194,0.88)';
    ctx.font = '600 13px "Segoe UI", sans-serif';
    ctx.fillText(text, x0 + 46, ly + i * 24);
  });

  // Objective card: what the survey needs next, plus par for the chapter.
  const oy = ly + legend.length * 24 + 14;
  roundRect(ctx, x0 + 20, oy, PANEL_W - 40, 64, 10);
  ctx.fillStyle = 'rgba(255,207,125,0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,125,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '700 11px "Segoe UI", sans-serif';
  ctx.fillText('NEXT IN THE SURVEY', x0 + 36, oy + 22);
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '600 14.5px "Segoe UI", sans-serif';
  const objective = G.mode === 'title' ? 'Choose a chapter and begin.'
    : G.gateOpen ? 'Reach the ★ exit portal.'
    : G.hasKey ? 'Unlock the barred gate (▦ on the atlas).'
    : 'Find the brass key in a dead end.';
  ctx.fillText(objective, x0 + 36, oy + 44);
  ctx.fillStyle = 'rgba(242,227,194,0.65)';
  ctx.font = '600 12px "Segoe UI", sans-serif';
  ctx.fillText(`Par ${formatTime(w.parTime)} · ${w.parSteps} steps · ${DIFFICULTIES[G.difficulty].label}`, x0 + 36, oy + 60 - 2);

  ctx.fillStyle = 'rgba(242,227,194,0.6)';
  ctx.font = '600 11.5px "Segoe UI", sans-serif';
  ctx.fillText('WASD / arrows move · click inked floor to walk there', x0 + 20, H - 44);
  ctx.fillText('P pause · R restart · N new seed · M mute', x0 + 20, H - 24);
}

function drawMessage(ctx, G) {
  if (!G.message || G.messageT <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, G.messageT / 0.5);
  ctx.font = '600 16px "Segoe UI", sans-serif';
  const wText = ctx.measureText(G.message).width;
  const bw = Math.min(MAZE_W - 60, wText + 44);
  const bx = (MAZE_W - bw) / 2, by = H - 58;
  roundRect(ctx, bx, by, bw, 40, 12);
  ctx.fillStyle = 'rgba(10,26,34,0.92)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = PALETTE.parchment;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(G.message, MAZE_W / 2, by + 21, bw - 28);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
}

// ---------------------------------------------------------------------------
// Overlays: title, pause, chapter complete / campaign complete
// ---------------------------------------------------------------------------

function drawTitle(ctx, G) {
  ctx.fillStyle = 'rgba(6,14,22,0.38)';
  ctx.fillRect(0, HUD_H, MAZE_W, MAZE_H);
  const x = 56, y = HUD_H + 44, w = 560, h = MAZE_H - 88;
  panel(ctx, x, y, w, h);

  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '700 15px "Segoe UI", sans-serif';
  ctx.fillText('A  C A R T O G R A P H E R ’ S  M A Z E', x + 36, y + 48);
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 54px Georgia, serif';
  ctx.fillText('The Lantern', x + 34, y + 108);
  ctx.fillText('Atlas', x + 34, y + 164);
  drawStar(ctx, x + 238, y + 140, 17, '#ffd98a', G.animT * 0.6);
  ctx.fillStyle = 'rgba(242,227,194,0.88)';
  ctx.font = '400 16.5px Georgia, serif';
  ctx.fillText('Five hedge labyrinths, one lantern, and an atlas', x + 36, y + 198);
  ctx.fillText('that only exists where your feet have been.', x + 36, y + 222);

  ctx.font = '600 14.5px "Segoe UI", sans-serif';
  const how = [
    '✦  Follow the ★ beacon to the exit portal — but a barred',
    '     gate blocks the road. Find the brass key first.',
    '◆  Detour for star-gems and ink in the whole atlas page',
    '     for a three-star survey. Mind the will-o’-wisps (+5s).',
    '⏱  Every run is timed and step-counted against par.',
  ];
  how.forEach((line, i) => {
    ctx.fillStyle = 'rgba(242,227,194,0.92)';
    ctx.fillText(line, x + 36, y + 262 + i * 25);
  });

  // Difficulty chips.
  ctx.fillStyle = 'rgba(201,180,137,0.9)';
  ctx.font = '700 11.5px "Segoe UI", sans-serif';
  ctx.fillText('TEMPERAMENT', x + 36, y + 408);
  const keys = Object.keys(DIFFICULTIES);
  keys.forEach((key, i) => {
    button(ctx, G, x + 36 + i * 164, y + 420, 152, 38, DIFFICULTIES[key].label,
      'difficulty', key, { active: G.difficulty === key, fontSize: 13.5 });
  });
  ctx.fillStyle = 'rgba(242,227,194,0.7)';
  ctx.font = 'italic 400 13px Georgia, serif';
  ctx.fillText(DIFFICULTIES[G.difficulty].blurb, x + 36, y + 482);

  // Chapter chips.
  ctx.fillStyle = 'rgba(201,180,137,0.9)';
  ctx.font = '700 11.5px "Segoe UI", sans-serif';
  ctx.fillText('START AT CHAPTER', x + 36, y + 512);
  LEVELS.forEach((_, i) => {
    button(ctx, G, x + 36 + i * 62, y + 524, 52, 36, ['I', 'II', 'III', 'IV', 'V'][i],
      'level', i, { active: G.levelIndex === i, fontSize: 15 });
  });
  ctx.fillStyle = 'rgba(242,227,194,0.75)';
  ctx.font = '600 13px "Segoe UI", sans-serif';
  ctx.fillText(LEVELS[G.levelIndex].name, x + 356, y + 548);

  button(ctx, G, x + 36, y + h - 78, 300, 52, '▶  Begin the survey', 'start',
    null, { active: true, bold: true, fontSize: 19 });
  button(ctx, G, x + 352, y + h - 78, 172, 52, '↻ New seed', 'new-seed', null, { fontSize: 15 });
}

function drawPaused(ctx, G) {
  ctx.fillStyle = 'rgba(6,14,22,0.55)';
  ctx.fillRect(0, HUD_H, MAZE_W, MAZE_H);
  const x = MAZE_W / 2 - 210, y = H / 2 - 150;
  panel(ctx, x, y, 420, 300);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 38px Georgia, serif';
  ctx.fillText('Lantern shaded', MAZE_W / 2, y + 72);
  ctx.fillStyle = 'rgba(242,227,194,0.8)';
  ctx.font = '400 15px Georgia, serif';
  ctx.fillText('The hedges wait. The clock is stopped.', MAZE_W / 2, y + 104);
  button(ctx, G, x + 60, y + 132, 300, 48, '▶  Resume (P)', 'resume', null, { active: true, bold: true, fontSize: 17 });
  button(ctx, G, x + 60, y + 192, 144, 44, '↺ Restart', 'restart');
  button(ctx, G, x + 216, y + 192, 144, 44, 'Title', 'title');
}

function statRow(ctx, x, y, w, label, value, note) {
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(242,227,194,0.75)';
  ctx.font = '600 15px "Segoe UI", sans-serif';
  ctx.fillText(label, x, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '800 19px "Segoe UI", sans-serif';
  ctx.fillText(value, x + w - 118, y);
  ctx.fillStyle = 'rgba(201,180,137,0.85)';
  ctx.font = '600 13px "Segoe UI", sans-serif';
  ctx.fillText(note, x + w, y);
}

function drawComplete(ctx, G) {
  const r = G.lastResult;
  if (!r) return;
  ctx.fillStyle = 'rgba(6,14,22,0.45)';
  ctx.fillRect(0, HUD_H, MAZE_W, MAZE_H);
  const campaign = G.mode === 'campaign';
  const x = MAZE_W / 2 - 300, y = HUD_H + 62, w = 600, h = MAZE_H - 124;
  panel(ctx, x, y, w, h);

  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '700 14px "Segoe UI", sans-serif';
  ctx.fillText(campaign ? 'T H E   A T L A S   I S   C O M P L E T E' : 'C H A P T E R   S U R V E Y E D', MAZE_W / 2, y + 46);
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 40px Georgia, serif';
  ctx.fillText(campaign ? 'Every hedge, inked.' : LEVELS[r.level].name.split('—')[1]?.trim() || 'Chapter complete', MAZE_W / 2, y + 94);

  // Stars.
  for (let i = 0; i < 3; i++) {
    const sx = MAZE_W / 2 + (i - 1) * 76;
    const sy = y + 150 + (i === 1 ? -12 : 0);
    const earned = i < r.stars;
    if (earned) {
      const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, 44);
      glow.addColorStop(0, 'rgba(255,217,138,0.55)');
      glow.addColorStop(1, 'rgba(255,217,138,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(sx, sy, 44, 0, Math.PI * 2); ctx.fill();
    }
    drawStar(ctx, sx, sy, i === 1 ? 34 : 27, earned ? '#ffd98a' : 'rgba(201,180,137,0.28)');
  }
  ctx.fillStyle = 'rgba(242,227,194,0.85)';
  ctx.font = 'italic 400 15.5px Georgia, serif';
  ctx.fillText(
    r.stars === 3 ? 'A flawless survey — the guild will frame this page.'
      : r.stars === 2 ? 'A fine page. A gem or a shortcut could perfect it.'
        : 'The page is inked. The guild suggests a brisker pace.',
    MAZE_W / 2, y + 208);

  const rx = x + 64, rw = w - 128;
  let ry = y + 252;
  statRow(ctx, rx, ry, rw, '⏱  Time', formatTime(r.time), `par ${formatTime(r.parTime)}`); ry += 40;
  statRow(ctx, rx, ry, rw, '👣  Steps', String(r.steps), `par ${r.parSteps}`); ry += 40;
  statRow(ctx, rx, ry, rw, '◆  Star-gems', `${r.gems} / ${r.gemsTotal}`, r.gems === r.gemsTotal ? 'all found' : 'some remain'); ry += 40;
  statRow(ctx, rx, ry, rw, '🗺  Atlas inked', `${r.exploredPct}%`, `seed ${G.seed}`); ry += 40;
  if (campaign) {
    statRow(ctx, rx, ry, rw, '★  Campaign', `${G.totals.stars} stars`, `${formatTime(G.totals.time)} total`);
    ry += 40;
  }

  button(ctx, G, x + 64, y + h - 76, 300, 52,
    campaign ? '↻  Survey again' : '▶  Next chapter', 'next', null,
    { active: true, bold: true, fontSize: 18 });
  button(ctx, G, x + 380, y + h - 76, 156, 52, 'Title', 'title', null, { fontSize: 15 });
}

// ---------------------------------------------------------------------------
// Frame entry
// ---------------------------------------------------------------------------

export function drawGame(ctx, G) {
  G.buttons = [];
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(0, 0, W, H);

  const cam = camera(G);
  G.screenToCell = (sx, sy) => {
    if (sx > MAZE_W || sy < HUD_H) return null;
    return {
      x: Math.floor(sx / cam.tile + cam.camX),
      y: Math.floor((sy - HUD_H) / cam.tile + cam.camY),
    };
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, HUD_H, MAZE_W, MAZE_H);
  ctx.clip();
  // Deep background wash behind the labyrinth.
  const bg = ctx.createRadialGradient(MAZE_W / 2, H / 2, 80, MAZE_W / 2, H / 2, 720);
  bg.addColorStop(0, '#12303a');
  bg.addColorStop(1, '#08161f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, HUD_H, MAZE_W, MAZE_H);
  drawFloor(ctx, G, cam);
  drawItems(ctx, G, cam);
  drawWalls(ctx, G, cam);
  drawWisps(ctx, G, cam);
  drawPlayer(ctx, G, cam);
  drawParticles(ctx, G, cam);
  drawFogAndVignette(ctx, G, cam);
  drawExitArrow(ctx, G, cam);
  ctx.restore();

  drawHud(ctx, G);
  drawAtlasPanel(ctx, G);
  if (G.mode === 'playing' || G.mode === 'paused') drawMessage(ctx, G);
  if (G.mode === 'title') drawTitle(ctx, G);
  if (G.mode === 'paused') drawPaused(ctx, G);
  if (G.mode === 'complete' || G.mode === 'campaign') drawComplete(ctx, G);
}
