// THE LAST LIGHT — static configuration: floors, palette, tuning.
// Every step costs light. Every choice matters.

export const VIEW = { w: 1280, h: 720 };

export const PALETTE = {
  bg: '#101923',
  bgDeep: '#0a0f16',
  panel: '#16212e',
  panelEdge: '#2b3d50',
  stone: '#536675',
  stoneLight: '#71879a',
  stoneDark: '#33424f',
  floorA: '#1c2937',
  floorB: '#18242f',
  lantern: '#e8bd6b',
  lanternHot: '#ffe9b0',
  exit: '#75d8d1',
  exitDeep: '#1f7a72',
  door: '#b66f4b',
  doorDark: '#7a4630',
  marker: '#a9c8e8',
  phase: '#4fd8c8',
  text: '#e8eef4',
  muted: '#93a6b8',
  danger: '#e88a6b',
};

// Five descents. Size, loops, light pressure and tools all grow with a reason:
// learn to walk, learn the tools, earn the key, husband the light, then all of it.
export const FLOORS = [
  {
    name: 'THE ENTRANCE', w: 15, h: 11, loops: 5, cracked: 3,
    drainStep: 0.30, drainTime: 0.20, oil: 2, gems: 2,
    tools: { flare: 1, phase: 0, mark: 3 }, hasDoor: false,
    accent: '#e8bd6b', hint: 'Follow the lantern. The map remembers where you have been.',
  },
  {
    name: 'THE SUNKEN ARCHIVE', w: 17, h: 12, loops: 7, cracked: 6,
    drainStep: 0.32, drainTime: 0.22, oil: 2, gems: 3,
    tools: { flare: 2, phase: 1, mark: 3 }, hasDoor: false,
    accent: '#4fd8c8', hint: 'Q throws a FLARE. E phases through a cracked wall. R leaves a MARK.',
  },
  {
    name: 'THE BROKEN HALLS', w: 19, h: 13, loops: 8, cracked: 7,
    drainStep: 0.34, drainTime: 0.24, oil: 3, gems: 3,
    tools: { flare: 2, phase: 1, mark: 3 }, hasDoor: true,
    accent: '#d9906a', hint: 'A sealed door bars the gate. The key sleeps in a dead end.',
  },
  {
    name: 'THE HOLLOW', w: 21, h: 14, loops: 10, cracked: 8,
    drainStep: 0.38, drainTime: 0.34, oil: 3, gems: 4,
    tools: { flare: 2, phase: 1, mark: 3 }, hasDoor: false,
    accent: '#9a8fe0', hint: 'The dark drinks faster here. Detours are paid for in light.',
  },
  {
    name: 'THE LAST GATE', w: 23, h: 15, loops: 12, cracked: 10,
    drainStep: 0.36, drainTime: 0.28, oil: 3, gems: 4,
    tools: { flare: 2, phase: 2, mark: 3 }, hasDoor: true,
    accent: '#75d8d1', hint: 'Everything you have learned, once more, in the deep.',
  },
];

export const LIGHT = {
  start: 100,
  floorCarryMin: 58,   // a new floor never starts darker than this
  oilRefill: 42,
  minRadius: 1.15,     // cells of sight at 0% — dark, never blind, never dead
  maxRadius: 4.4,      // cells of sight at 100%
  flareRadius: 6.5,
  flareSeconds: 3.2,
};

export function sightRadius(light) {
  const t = Math.max(0, Math.min(100, light)) / 100;
  return LIGHT.minRadius + (LIGHT.maxRadius - LIGHT.minRadius) * Math.pow(t, 0.72);
}
