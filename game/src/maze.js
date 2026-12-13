// Maze generation and graph queries. Pure logic, no DOM: the same module
// runs in the browser and in the offline validator (tools/validate.mjs).
//
// Walls are a bitmask per cell: N=1, E=2, S=4, W=8. A carved passage clears
// the bit on both sides. Generation is a depth-first carve (guaranteed
// connected), then a few extra walls are opened to make loops and shortcuts,
// so a wrong turn costs light and steps but rarely ends a run.

import { FLOORS } from './config.js';
import { rngFor, shuffle } from './random.js';

export const DIRS = [
  { name: 'N', dx: 0, dy: -1, bit: 1, opp: 4 },
  { name: 'E', dx: 1, dy: 0, bit: 2, opp: 8 },
  { name: 'S', dx: 0, dy: 1, bit: 4, opp: 1 },
  { name: 'W', dx: -1, dy: 0, bit: 8, opp: 2 },
];
export const DIR_BY_NAME = Object.fromEntries(DIRS.map((d) => [d.name, d]));

export const key = (x, y) => `${x},${y}`;
export const edgeKey = (ax, ay, bx, by) =>
  (ax < bx || (ax === bx && ay < by)) ? `${ax},${ay}|${bx},${by}` : `${bx},${by}|${ax},${ay}`;

function inside(m, x, y) { return x >= 0 && y >= 0 && x < m.w && y < m.h; }
export function wallBetween(m, x, y, dir) { return (m.walls[y][x] & dir.bit) !== 0; }

// Passable neighbours. opts.avoidDoor treats the sealed door as a wall;
// opts.throughCracked lets PHASE cross one cracked wall.
export function neighbours(m, x, y, opts = {}) {
  const out = [];
  for (const dir of DIRS) {
    const nx = x + dir.dx, ny = y + dir.dy;
    if (!inside(m, nx, ny)) continue;
    const ek = edgeKey(x, y, nx, ny);
    if (opts.avoidDoor && m.door && ek === m.door.edge) continue;
    if (wallBetween(m, x, y, dir)) {
      if (opts.throughCracked && m.cracked.has(ek)) out.push({ x: nx, y: ny, dir, cracked: true });
      continue;
    }
    out.push({ x: nx, y: ny, dir, cracked: false });
  }
  return out;
}

export function bfs(m, sx, sy, opts = {}) {
  const dist = new Map([[key(sx, sy), 0]]);
  const prev = new Map();
  const queue = [[sx, sy]];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const n of neighbours(m, x, y, opts)) {
      const k = key(n.x, n.y);
      if (dist.has(k)) continue;
      dist.set(k, dist.get(key(x, y)) + 1);
      prev.set(k, key(x, y));
      queue.push([n.x, n.y]);
    }
  }
  return { dist, prev };
}

export function pathTo(bfsResult, tx, ty) {
  const path = [];
  let cur = key(tx, ty);
  if (!bfsResult.dist.has(cur)) return null;
  while (cur) {
    const [x, y] = cur.split(',').map(Number);
    path.push({ x, y });
    cur = bfsResult.prev.get(cur);
  }
  return path.reverse();
}

function degree(m, x, y) { return neighbours(m, x, y).length; }

export function generateFloor(seed, floorIndex) {
  const cfg = FLOORS[floorIndex];
  const rng = rngFor(seed, floorIndex);
  const { w, h } = cfg;
  const walls = Array.from({ length: h }, () => Array(w).fill(15));
  const seen = Array.from({ length: h }, () => Array(w).fill(false));

  // Depth-first carve from the entrance corner.
  const start = { x: 0, y: h - 1 };
  const stack = [[start.x, start.y]];
  seen[start.y][start.x] = true;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = x + d.dx, ny = y + d.dy;
      return nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[ny][nx];
    });
    if (!options.length) { stack.pop(); continue; }
    const dir = options[Math.floor(rng() * options.length)];
    const nx = x + dir.dx, ny = y + dir.dy;
    walls[y][x] &= ~dir.bit;
    walls[ny][nx] &= ~dir.opp;
    seen[ny][nx] = true;
    stack.push([nx, ny]);
  }

  const m = {
    floorIndex, cfg, w, h, walls, start,
    cracked: new Set(), door: null, keyCell: null, exit: null, items: [], solution: [],
  };

  // The exit is the farthest cell from the entrance: the run always crosses the floor.
  // Decided on the carved tree, before loops, so the door below is a true bridge.
  const treeFromStart = bfs(m, start.x, start.y);
  let exit = start, best = -1;
  for (const [k, d] of treeFromStart.dist) {
    if (d > best) { best = d; const [x, y] = k.split(',').map(Number); exit = { x, y }; }
  }
  m.exit = exit;
  m.solution = pathTo(treeFromStart, exit.x, exit.y);

  // Sealed door: an edge on the tree solution near three-fifths along the way.
  // Every tree edge is a bridge, so the door always separates start from exit;
  // loops opened later never cross the partition. The key waits on the start
  // side, preferably at the far end of a dead end, so it is earned by exploring.
  let startSide = null;
  if (cfg.hasDoor && m.solution.length > 8) {
    const i = Math.max(2, Math.min(m.solution.length - 3, Math.round(m.solution.length * 0.58)));
    const a = m.solution[i], b = m.solution[i + 1];
    m.door = { edge: edgeKey(a.x, a.y, b.x, b.y), a, b };
    const reach = bfs(m, start.x, start.y, { avoidDoor: true });
    startSide = new Set(reach.dist.keys());
    const deadEnds = [];
    let farCell = start, farDist = -1;
    for (const [k, d] of reach.dist) {
      const [x, y] = k.split(',').map(Number);
      if (d > farDist && !(x === start.x && y === start.y)) { farDist = d; farCell = { x, y }; }
      if (degree(m, x, y) === 1 && !(x === start.x && y === start.y) && d >= 4) {
        deadEnds.push({ x, y, d });
      }
    }
    deadEnds.sort((p, q) => q.d - p.d);
    m.keyCell = deadEnds.length ? { x: deadEnds[0].x, y: deadEnds[0].y } : farCell;
  }

  // Open a few extra walls: loops turn dead ends into choices. A loop never
  // crosses the sealed door's partition, or the key would stop mattering.
  const internalWalls = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    for (const dir of [DIR_BY_NAME.E, DIR_BY_NAME.S]) {
      const nx = x + dir.dx, ny = y + dir.dy;
      if (inside(m, nx, ny) && wallBetween(m, x, y, dir)) internalWalls.push({ x, y, nx, ny, dir });
    }
  }
  const shuffledWalls = shuffle(rng, internalWalls);
  const treeDist = treeFromStart.dist.get(key(exit.x, exit.y));
  const minRun = Math.max(12, Math.floor(treeDist * 0.55));
  let opened = 0;
  for (const e of shuffledWalls) {
    if (opened >= cfg.loops) break;
    if (startSide && startSide.has(key(e.x, e.y)) !== startSide.has(key(e.nx, e.ny))) continue;
    walls[e.y][e.x] &= ~e.dir.bit;
    walls[e.ny][e.nx] &= ~e.dir.opp;
    // A shortcut may shorten the run, never collapse it: the exit stays a journey.
    if (bfs(m, start.x, start.y).dist.get(key(exit.x, exit.y)) < minRun) {
      walls[e.y][e.x] |= e.dir.bit;
      walls[e.ny][e.nx] |= e.dir.opp;
      continue;
    }
    opened++;
  }
  const fromStart = bfs(m, start.x, start.y);
  m.solution = pathTo(fromStart, exit.x, exit.y);

  // Cracked walls: PHASE shortcuts. Internal, still standing, never the door.
  const stillWalls = shuffledWalls.filter((e) => wallBetween(m, e.x, e.y, e.dir));
  for (const e of stillWalls) {
    if (m.cracked.size >= cfg.cracked) break;
    const ek = edgeKey(e.x, e.y, e.nx, e.ny);
    if (m.door && ek === m.door.edge) continue;
    m.cracked.add(ek);
  }

  // Pickups live in dead ends and quiet corners: the detour is the decision.
  const taken = new Set([key(start.x, start.y), key(exit.x, exit.y)]);
  if (m.keyCell) taken.add(key(m.keyCell.x, m.keyCell.y));
  const spots = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (taken.has(key(x, y))) continue;
    const d = fromStart.dist.get(key(x, y)) ?? 0;
    if (d < 3) continue;
    spots.push({ x, y, dead: degree(m, x, y) === 1, d });
  }
  const deadFirst = shuffle(rng, spots.filter((s) => s.dead))
    .concat(shuffle(rng, spots.filter((s) => !s.dead)));
  const place = (type, count) => {
    let placed = 0;
    for (const s of deadFirst) {
      if (placed >= count) break;
      if (taken.has(key(s.x, s.y))) continue;
      taken.add(key(s.x, s.y));
      m.items.push({ x: s.x, y: s.y, type, taken: false });
      placed++;
    }
  };
  place('oil', cfg.oil);
  place('gem', cfg.gems);
  if (floorIndex >= 1) place('flare', 1);
  if (floorIndex >= 2) place('phase', 1);

  m.reachableCount = fromStart.dist.size;
  return m;
}
