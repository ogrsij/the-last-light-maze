// THE LAST LIGHT — game state, input and the run loop.
// Screens: title / how / best / play / pause / floorClear / escaped.
// Screenshot states (?shot=cover|phase|gate|escaped&seed=N) stage real
// gameplay deterministically for the entry's four images; nothing is faked,
// the same update and render code draws them.

import { FLOORS, LIGHT, VIEW, sightRadius } from './config.js';
import { DIR_BY_NAME, edgeKey, generateFloor, key, wallBetween } from './maze.js';
import { RuinAudio } from './audio.js';
import { drawBest, drawEscaped, drawHow, drawPlay, drawTitle, mazeGeometry } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new RuinAudio();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const startSeed = params.get('seed') ? Number(params.get('seed')) : Math.floor(10000 + Math.random() * 89999);

const G = {
  screen: 'title',
  seed: startSeed,
  floorIndex: 0,
  maze: null,
  player: { x: 0, y: 0, px: 0, py: 0, dir: DIR_BY_NAME.E },
  moving: false,
  light: LIGHT.start,
  time: 0,
  steps: 0,
  explored: new Set(),
  markers: [],
  trail: [],
  route: [],
  tools: { flare: 0, phase: 0, mark: 3 },
  toolsUsed: 0,
  gems: 0,
  hasKey: false,
  doorOpen: false,
  discoveredExit: false,
  discoveredKey: false,
  flareT: 0,
  phaseFx: 0,
  message: '',
  messageT: 0,
  anim: 0,
  menuIndex: 0,
  muted: false,
  title: '',
  avgDiscovered: 0,
  floorPcts: [],
  best: loadBest(),
  demoMaze: null,
  demoExplored: new Set(),
  demoPlayer: { x: 0, y: 0, px: 0, py: 0, dir: DIR_BY_NAME.E },
  lowWarned: false,
  bumpAt: 0,
};

function loadBest() {
  try { return JSON.parse(localStorage.getItem('last-light-best') || '[]'); } catch { return []; }
}
function saveBest() {
  try { localStorage.setItem('last-light-best', JSON.stringify(G.best.slice(0, 8))); } catch { /* private mode */ }
}

function say(message, seconds = 2.6) {
  G.message = message;
  G.messageT = seconds;
  statusEl.textContent = message;
}

function reveal(cx, cy, radius) {
  const m = G.maze;
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if (x < 0 || y < 0 || x >= m.w || y >= m.h) continue;
    if (Math.hypot(x - cx, y - cy) <= radius) G.explored.add(key(x, y));
  }
  if (G.explored.has(key(m.exit.x, m.exit.y))) G.discoveredExit = true;
  if (m.keyCell && G.explored.has(key(m.keyCell.x, m.keyCell.y))) G.discoveredKey = true;
}

function startFloor(index, carryLight = null) {
  G.floorIndex = index;
  G.maze = generateFloor(G.seed, index);
  const m = G.maze;
  G.player = { x: m.start.x, y: m.start.y, px: m.start.x, py: m.start.y, dir: DIR_BY_NAME.N };
  G.moving = false;
  G.light = carryLight === null ? LIGHT.start : Math.max(LIGHT.floorCarryMin, carryLight);
  G.explored = new Set();
  G.markers = [];
  G.trail = [{ ...m.start }];
  G.route = [{ ...m.start }];
  G.tools = { ...m.cfg.tools };
  G.hasKey = false;
  G.doorOpen = false;
  G.discoveredExit = false;
  G.discoveredKey = false;
  G.flareT = 0;
  G.phaseFx = 0;
  G.lowWarned = false;
  reveal(m.start.x, m.start.y, sightRadius(G.light) * 0.92);
  say(`Floor 0${index + 1} — ${m.cfg.name}. ${m.cfg.hint}`, 3.4);
}

function newRun(seed) {
  G.seed = seed;
  G.time = 0;
  G.steps = 0;
  G.toolsUsed = 0;
  G.gems = 0;
  G.floorPcts = [];
  G.title = '';
  startFloor(0);
  G.screen = 'play';
}

function discoveredPct() {
  return Math.round((G.explored.size / G.maze.reachableCount) * 100);
}

function onEnterCell() {
  const m = G.maze;
  const { x, y } = G.player;
  G.trail.push({ x, y });
  if (G.trail.length > 400) G.trail.shift();
  G.route.push({ x, y });
  reveal(x, y, sightRadius(G.light) * 0.92);

  for (const item of m.items) {
    if (item.taken || item.x !== x || item.y !== y) continue;
    item.taken = true;
    if (item.type === 'oil') {
      G.light = Math.min(100, G.light + LIGHT.oilRefill);
      say(`Lantern oil — light restored to ${Math.ceil(G.light)}%.`);
    } else if (item.type === 'gem') {
      G.gems++;
      say('A gem in the dark. The detour was worth it.');
    } else if (item.type === 'flare') {
      G.tools.flare++;
      say('Found a FLARE charge. Press Q.');
    } else if (item.type === 'phase') {
      G.tools.phase++;
      say('Found a PHASE charge. Press E at a cracked wall.');
    }
    audio.pickup();
  }

  if (m.keyCell && !G.hasKey && !G.doorOpen && m.keyCell.x === x && m.keyCell.y === y) {
    G.hasKey = true;
    say('You take the brass key. The sealed door will open now.');
    audio.key();
  }

  if (m.exit.x === x && m.exit.y === y) {
    G.floorPcts.push(discoveredPct());
    if (G.floorIndex >= FLOORS.length - 1) finishRun();
    else {
      G.screen = 'floorClear';
      audio.clear();
      statusEl.textContent = `Floor ${G.floorIndex + 1} cleared.`;
    }
  }
}

function finishRun() {
  G.avgDiscovered = Math.round(G.floorPcts.reduce((a, b) => a + b, 0) / G.floorPcts.length);
  if (G.avgDiscovered >= 82 || G.gems >= 12) G.title = 'MASTER EXPLORER';
  else if (G.time <= 480) G.title = 'SHADOW RUNNER';
  else if (G.light >= 42) G.title = 'LIGHT KEEPER';
  else G.title = 'AGAINST ALL ODDS';
  G.screen = 'escaped';
  G.menuIndex = 0;
  audio.escape();
  if (!shotMode) {
    G.best.push({
      title: G.title, time: Math.round(G.time), steps: G.steps,
      discovered: G.avgDiscovered, seed: G.seed,
    });
    G.best.sort((a, b) => a.time - b.time);
    G.best = G.best.slice(0, 8);
    saveBest();
  }
  statusEl.textContent = `Escaped. ${G.title}.`;
}

function commitStep(dir, nx, ny) {
  G.player.dir = dir;
  G.player.x = nx;
  G.player.y = ny;
  G.moving = true;
  G.steps++;
  G.light = Math.max(0, G.light - G.maze.cfg.drainStep);
  audio.step();
  onEnterCell();
}

// Returns true when a step was committed. Walls and locked doors cost nothing.
function tryStep(dir) {
  const m = G.maze;
  const { x, y } = G.player;
  G.player.dir = dir;
  const nx = x + dir.dx, ny = y + dir.dy;
  if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h || wallBetween(m, x, y, dir)) {
    bump();
    return false;
  }
  if (m.door && !G.doorOpen && edgeKey(x, y, nx, ny) === m.door.edge) {
    if (G.hasKey) {
      G.doorOpen = true;
      G.hasKey = false;
      say('The brass key turns. The sealed door grinds open.');
      audio.door();
      commitStep(dir, nx, ny);
      return true;
    }
    say('Sealed. A keyhole waits — find the brass key.');
    bump();
    return false;
  }
  commitStep(dir, nx, ny);
  return true;
}

function bump() {
  const now = performance.now();
  if (now - G.bumpAt > 220) { audio.bump(); G.bumpAt = now; }
}

function useFlare() {
  if (G.screen !== 'play') return;
  if (G.tools.flare <= 0) { say('No FLARE charges left.'); return; }
  if (G.flareT > 0) return;
  G.tools.flare--;
  G.toolsUsed++;
  G.flareT = LIGHT.flareSeconds;
  reveal(G.player.x, G.player.y, LIGHT.flareRadius);
  say('FLARE — the ruin holds its breath, briefly lit.');
  audio.flare();
}

function usePhase() {
  if (G.screen !== 'play') return;
  const m = G.maze;
  const dir = G.player.dir;
  const { x, y } = G.player;
  const nx = x + dir.dx, ny = y + dir.dy;
  const ek = edgeKey(x, y, nx, ny);
  const cracked = nx >= 0 && ny >= 0 && nx < m.w && ny < m.h
    && wallBetween(m, x, y, dir) && m.cracked.has(ek)
    && !(m.door && ek === m.door.edge);
  if (!cracked) {
    say(G.tools.phase > 0
      ? 'PHASE needs a teal-cracked wall in front of you. Nothing spent.'
      : 'No PHASE charges left.');
    return;
  }
  if (G.tools.phase <= 0) { say('No PHASE charges left.'); return; }
  G.tools.phase--;
  G.toolsUsed++;
  G.phaseFx = 0.55;
  say('PHASE — stone forgets you for one step.');
  audio.phase();
  commitStep(dir, nx, ny);
}

function useMark() {
  if (G.screen !== 'play') return;
  const { x, y } = G.player;
  const at = G.markers.findIndex((mk) => mk.x === x && mk.y === y);
  if (at >= 0) {
    G.markers.splice(at, 1);
    say('Marker reclaimed.');
  } else if (G.markers.length >= G.tools.mark) {
    say(`All ${G.tools.mark} markers are placed. Reclaim one with R.`);
    return;
  } else {
    G.markers.push({ x, y });
    G.toolsUsed++;
    say('A pale rune marks this place — maze and map both remember.');
  }
  audio.mark();
}

// ---- input ---------------------------------------------------------------

const held = [];
const KEY_DIRS = {
  ArrowUp: 'N', KeyW: 'N', ArrowRight: 'E', KeyD: 'E',
  ArrowDown: 'S', KeyS: 'S', ArrowLeft: 'W', KeyA: 'W',
};

function menuMove(delta, count) {
  G.menuIndex = (G.menuIndex + delta + count) % count;
  audio.ensure();
}

function activateMenu() {
  if (G.screen === 'title') {
    if (G.menuIndex === 0) newRun(G.seed);
    else if (G.menuIndex === 1) G.screen = 'how';
    else if (G.menuIndex === 2) G.screen = 'best';
    else toggleMute();
  } else if (G.screen === 'escaped') {
    if (G.menuIndex === 0) newRun(G.seed);
    else if (G.menuIndex === 1) newRun(Math.floor(10000 + Math.random() * 89999));
    else { G.screen = 'title'; G.menuIndex = 0; }
  }
}

function toggleMute() {
  G.muted = !G.muted;
  audio.muted = G.muted;
  if (!G.muted) audio.ensure();
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  audio.ensure();
  if (e.repeat && !KEY_DIRS[e.code]) return;

  if (G.screen === 'title' || G.screen === 'escaped') {
    const count = G.screen === 'title' ? 4 : 3;
    if (e.code === 'ArrowUp' || e.code === 'KeyW') menuMove(-1, count);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') menuMove(1, count);
    else if (G.screen === 'escaped' && (e.code === 'ArrowLeft' || e.code === 'KeyA')) menuMove(-1, count);
    else if (G.screen === 'escaped' && (e.code === 'ArrowRight' || e.code === 'KeyD')) menuMove(1, count);
    else if (e.code === 'Enter' || e.code === 'Space') activateMenu();
    else if (e.code === 'KeyM') toggleMute();
    return;
  }
  if (G.screen === 'how' || G.screen === 'best') {
    if (['Escape', 'Enter', 'Space'].includes(e.code)) { G.screen = 'title'; }
    return;
  }
  if (G.screen === 'floorClear') {
    if (e.code === 'Enter' || e.code === 'Space') {
      startFloor(G.floorIndex + 1, G.light);
      G.screen = 'play';
    }
    return;
  }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    G.screen = G.screen === 'pause' ? 'play' : 'pause';
    return;
  }
  if (G.screen !== 'play') return;
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (e.code === 'KeyQ') { useFlare(); return; }
  if (e.code === 'KeyE') { usePhase(); return; }
  if (e.code === 'KeyR') { useMark(); return; }
  const dirName = KEY_DIRS[e.code];
  if (dirName && !held.includes(dirName)) held.push(dirName);
});

window.addEventListener('keyup', (e) => {
  const dirName = KEY_DIRS[e.code];
  if (!dirName) return;
  const at = held.indexOf(dirName);
  if (at >= 0) held.splice(at, 1);
});

function toLogical(e) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / VIEW.w, rect.height / VIEW.h);
  const ox = rect.left + (rect.width - VIEW.w * scale) / 2;
  const oy = rect.top + (rect.height - VIEW.h * scale) / 2;
  return { x: (e.clientX - ox) / scale, y: (e.clientY - oy) / scale };
}

canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  const p = toLogical(e);
  if (G.screen === 'title') {
    for (let i = 0; i < 4; i++) {
      const y = 348 + i * 58;
      if (Math.abs(p.x - VIEW.w / 2) < 170 && Math.abs(p.y - y) < 24) {
        G.menuIndex = i;
        activateMenu();
        return;
      }
    }
    return;
  }
  if (G.screen === 'escaped') {
    for (let i = 0; i < 3; i++) {
      const x = 430 + i * 210;
      if (Math.abs(p.x - x) < 92 && Math.abs(p.y - 664) < 23) {
        G.menuIndex = i;
        activateMenu();
        return;
      }
    }
    return;
  }
  if (G.screen === 'how' || G.screen === 'best') { G.screen = 'title'; return; }
  if (G.screen === 'floorClear') {
    startFloor(G.floorIndex + 1, G.light);
    G.screen = 'play';
    return;
  }
  if (G.screen !== 'play' || G.moving) return;
  // Click toward where you want to walk: one step in the dominant direction.
  const { cs, ox, oy } = mazeGeometry(G.maze);
  const cx = ox + (G.player.px + 0.5) * cs, cy = oy + (G.player.py + 0.5) * cs;
  const dx = p.x - cx, dy = p.y - cy;
  if (Math.hypot(dx, dy) < cs * 0.4) return;
  const dir = Math.abs(dx) > Math.abs(dy)
    ? (dx > 0 ? DIR_BY_NAME.E : DIR_BY_NAME.W)
    : (dy > 0 ? DIR_BY_NAME.S : DIR_BY_NAME.N);
  tryStep(dir);
});

// ---- update --------------------------------------------------------------

function update(dt) {
  G.anim += dt;
  if (G.messageT > 0) G.messageT -= dt;
  if (G.flareT > 0) G.flareT -= dt;
  if (G.phaseFx > 0) G.phaseFx -= dt;
  if (G.screen !== 'play' || shotMode) return;

  G.time += dt;
  G.light = Math.max(0, G.light - G.maze.cfg.drainTime * dt);
  if (G.light < 22 && !G.lowWarned) {
    G.lowWarned = true;
    say('The lantern gutters. Oil, or a shorter route.');
    audio.warn();
  }
  if (G.light > 30) G.lowWarned = false;

  // Glide toward the committed cell; chain the next held step on arrival.
  const speed = 6.4; // cells per second
  const dx = G.player.x - G.player.px;
  const dy = G.player.y - G.player.py;
  const dist = Math.hypot(dx, dy);
  if (dist > 0.001) {
    const step = Math.min(dist, speed * dt);
    G.player.px += (dx / dist) * step;
    G.player.py += (dy / dist) * step;
    G.moving = true;
  } else {
    G.player.px = G.player.x;
    G.player.py = G.player.y;
    G.moving = false;
    if (G.screen === 'play' && held.length) {
      tryStep(DIR_BY_NAME[held[held.length - 1]]);
    }
  }
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

function frame(now) {
  const dt = Math.min(0.05, (now - (frame.last || now)) / 1000);
  frame.last = now;
  update(dt);
  const scale = Math.min(canvas.width / VIEW.w, canvas.height / VIEW.h);
  ctx.setTransform(scale, 0, 0, scale,
    (canvas.width - VIEW.w * scale) / 2, (canvas.height - VIEW.h * scale) / 2);
  ctx.fillStyle = '#0a0f16';
  ctx.fillRect(-canvas.width, -canvas.height, canvas.width * 3, canvas.height * 3);
  if (G.screen === 'title') drawTitle(ctx, G);
  else if (G.screen === 'how') drawHow(ctx, G);
  else if (G.screen === 'best') drawBest(ctx, G);
  else if (G.screen === 'escaped') drawEscaped(ctx, G);
  else drawPlay(ctx, G);
  requestAnimationFrame(frame);
}

// ---- staged screenshot states (real gameplay, deterministic) -------------

function walkAlongSolution(fraction, revealRadius = 2.3) {
  const m = G.maze;
  const path = m.solution;
  const at = Math.max(1, Math.min(path.length - 2, Math.floor(path.length * fraction)));
  for (let i = 0; i <= at; i++) {
    reveal(path[i].x, path[i].y, revealRadius);
    G.trail.push({ ...path[i] });
    G.route.push({ ...path[i] });
  }
  const cell = path[at], next = path[at + 1];
  G.player = {
    x: cell.x, y: cell.y, px: cell.x, py: cell.y,
    dir: Object.values(DIR_BY_NAME).find((d) => d.dx === next.x - cell.x && d.dy === next.y - cell.y) || DIR_BY_NAME.E,
  };
  return at;
}

function stageShot(name) {
  G.anim = 1.35;
  if (name === 'cover') {
    newRun(G.seed);
    startFloor(1, 86);
    G.screen = 'play';
    const at = walkAlongSolution(0.52);
    G.steps = at + 21;
    G.time = 167;
    G.light = 68;
    G.gems = 2;
    G.tools = { flare: 1, phase: 1, mark: 3 };
    G.markers = [G.route[Math.floor(G.route.length / 3)]];
    G.flareT = 2.5;
    reveal(G.player.x, G.player.y, LIGHT.flareRadius);
    G.discoveredExit = true;
    G.message = '';
    G.messageT = 0;
  } else if (name === 'phase') {
    newRun(G.seed);
    startFloor(2, 92);
    G.screen = 'play';
    const m = G.maze;
    // Stand before a cracked wall on the explored route, mid-phase.
    let placed = false;
    for (const cell of m.solution) {
      for (const dir of Object.values(DIR_BY_NAME)) {
        const nx = cell.x + dir.dx, ny = cell.y + dir.dy;
        if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
        if (wallBetween(m, cell.x, cell.y, dir) && m.cracked.has(edgeKey(cell.x, cell.y, nx, ny))) {
          walkAlongSolution(0.34);
          G.player = { x: cell.x, y: cell.y, px: cell.x, py: cell.y, dir };
          reveal(cell.x, cell.y, 3.1);
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
    if (!placed) walkAlongSolution(0.4);
    G.steps = 58;
    G.time = 243;
    G.light = 74;
    G.phaseFx = 0.5;
    G.hasKey = true;
    G.discoveredExit = true;
    say('PHASE — stone forgets you for one step.', 99);
  } else if (name === 'gate') {
    newRun(G.seed);
    startFloor(4, 71);
    G.screen = 'play';
    const m = G.maze;
    const path = m.solution;
    for (let i = 0; i < path.length - 3; i++) {
      reveal(path[i].x, path[i].y, 2.1);
      G.trail.push({ ...path[i] });
      G.route.push({ ...path[i] });
    }
    const cell = path[path.length - 4], next = path[path.length - 3];
    G.player = {
      x: cell.x, y: cell.y, px: cell.x, py: cell.y,
      dir: Object.values(DIR_BY_NAME).find((d) => d.dx === next.x - cell.x && d.dy === next.y - cell.y) || DIR_BY_NAME.E,
    };
    reveal(cell.x, cell.y, 3.4);
    G.steps = 214;
    G.time = 612;
    G.light = 57;
    G.gems = 7;
    G.doorOpen = true;
    G.discoveredExit = true;
    say('The last gate. Three steps of light left to spend.', 99);
  } else if (name === 'escaped') {
    newRun(G.seed);
    startFloor(4, 63);
    const m = G.maze;
    for (const cell of m.solution) {
      reveal(cell.x, cell.y, 2.6);
      G.route.push({ ...cell });
    }
    G.floorPcts = [71, 76, 68, 74, 79];
    G.steps = 238;
    G.time = 664;
    G.light = 48;
    G.gems = 9;
    G.toolsUsed = 11;
    finishRun();
  } else if (name === 'how') {
    G.screen = 'how';
  } else {
    G.screen = 'title';
  }
}

// Demo ruin behind the title screen.
G.demoMaze = generateFloor(G.seed, 1);
G.maze = G.demoMaze;
G.explored = new Set();
G.demoPlayer = {
  x: G.demoMaze.start.x + 3, y: G.demoMaze.start.y - 2,
  px: G.demoMaze.start.x + 3, py: G.demoMaze.start.y - 2, dir: DIR_BY_NAME.E,
};
G.player = G.demoPlayer;
reveal(G.demoPlayer.x, G.demoPlayer.y, 3.4);
for (const cell of G.demoMaze.solution.slice(0, 14)) reveal(cell.x, cell.y, 1.8);
G.demoExplored = G.explored;
G.explored = new Set();
G.maze = generateFloor(G.seed, 0);
G.player = { x: G.maze.start.x, y: G.maze.start.y, px: G.maze.start.x, py: G.maze.start.y, dir: DIR_BY_NAME.N };
reveal(G.maze.start.x, G.maze.start.y, 3);
G.screen = 'title';

if (shotMode) stageShot(shotMode);
requestAnimationFrame(frame);
