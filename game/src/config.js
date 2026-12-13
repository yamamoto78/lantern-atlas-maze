// Static configuration for The Lantern Atlas: view size, palette, the five
// labyrinth chapters, and the three difficulty temperaments. Everything the
// other modules need to agree on lives here so tuning is a one-file edit.

export const VIEW = { width: 1280, height: 800, hudH: 66, panelW: 330 };

export const PALETTE = {
  ink: '#0a1620',          // deepest background
  inkSoft: '#10222e',
  floorA: '#24554e',       // slate-teal flagstones
  floorB: '#1f4d48',
  floorDim: '#1a3d40',     // explored but out of lantern light
  hedge: '#2f7350',        // living hedge walls
  hedgeDark: '#1d4d38',
  hedgeLight: '#4c9a68',
  parchment: '#f2e3c2',
  parchmentDim: '#c9b489',
  amber: '#ffcf7d',        // lantern glow
  amberDeep: '#e79a3c',
  teal: '#7fe7d2',         // star-gems
  violet: '#b7a6ff',       // will-o'-wisps
  danger: '#ff9d7d',
  panel: 'rgba(10, 26, 34, 0.92)',
  panelEdge: 'rgba(255, 207, 125, 0.45)',
};

export const LEVELS = [
  { name: 'Chapter I — The Outer Hedge', cols: 15, rows: 11, gems: 4, wisps: 1, braid: 0.10 },
  { name: 'Chapter II — Flagstone Courts', cols: 19, rows: 13, gems: 5, wisps: 2, braid: 0.12 },
  { name: 'Chapter III — The Sunken Arcade', cols: 23, rows: 15, gems: 6, wisps: 3, braid: 0.13 },
  { name: 'Chapter IV — Wispwood Deep', cols: 27, rows: 17, gems: 7, wisps: 4, braid: 0.14 },
  { name: 'Chapter V — The Heart of the Atlas', cols: 31, rows: 19, gems: 8, wisps: 5, braid: 0.15 },
];

export const DIFFICULTIES = {
  explorer: {
    label: 'Explorer', sight: 3.9, wispBonus: -1, wispSpeed: 1.15, parScale: 1.35,
    blurb: 'Wide lantern light, sleepy wisps',
  },
  cartographer: {
    label: 'Cartographer', sight: 3.3, wispBonus: 0, wispSpeed: 1.55, parScale: 1.0,
    blurb: 'The intended survey',
  },
  master: {
    label: 'Master of Charts', sight: 2.7, wispBonus: 1, wispSpeed: 2.0, parScale: 0.8,
    blurb: 'A candle-end of light, bold wisps',
  },
};
