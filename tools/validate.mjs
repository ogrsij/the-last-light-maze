// Offline validation for THE LAST LIGHT's maze generator.
// Run: node tools/validate.mjs [seeds]
// For every seed and floor: the exit is reachable without tools, the whole
// floor is connected (so DISCOVERED can reach 100%), a sealed door truly
// separates start from exit with the key on the start side, cracked walls
// are internal standing walls, pickups sit on reachable cells, and the
// same seed rebuilds the identical floor.

import { FLOORS } from '../game/src/config.js';
import { bfs, edgeKey, generateFloor, key, wallBetween, DIR_BY_NAME } from '../game/src/maze.js';

const SEEDS = Number(process.argv[2] || 200);
let failures = 0;
const fail = (msg) => { failures++; console.error('FAIL', msg); };

for (let seed = 1; seed <= SEEDS; seed++) {
  for (let f = 0; f < FLOORS.length; f++) {
    const m = generateFloor(seed * 7919, f);
    const tag = `seed ${seed * 7919} floor ${f + 1}`;
    const reach = bfs(m, m.start.x, m.start.y);

    if (!reach.dist.has(key(m.exit.x, m.exit.y))) fail(`${tag}: exit unreachable without tools`);
    if (reach.dist.size !== m.w * m.h) fail(`${tag}: only ${reach.dist.size}/${m.w * m.h} cells reachable`);
    if (!m.solution || m.solution.length < 5) fail(`${tag}: solution too short`);
    if (m.solution[0].x !== m.start.x || m.solution.at(-1).x !== m.exit.x) fail(`${tag}: solution endpoints wrong`);

    if (m.cfg.hasDoor) {
      if (!m.door || !m.keyCell) fail(`${tag}: door floor without door/key`);
      else {
        const noDoor = bfs(m, m.start.x, m.start.y, { avoidDoor: true });
        if (noDoor.dist.has(key(m.exit.x, m.exit.y))) fail(`${tag}: exit reachable without opening door`);
        if (!noDoor.dist.has(key(m.keyCell.x, m.keyCell.y))) fail(`${tag}: key not reachable before door`);
      }
    }

    for (const ek of m.cracked) {
      const [a, b] = ek.split('|').map((s) => s.split(',').map(Number));
      const dir = Object.values(DIR_BY_NAME).find((d) => a[0] + d.dx === b[0] && a[1] + d.dy === b[1]);
      if (!dir || !wallBetween(m, a[0], a[1], dir)) fail(`${tag}: cracked edge ${ek} is not a standing wall`);
      if (m.door && ek === m.door.edge) fail(`${tag}: cracked edge is the door`);
      if (a[0] === 0 || a[1] === 0 || b[0] === m.w - 1 || b[1] === m.h - 1) {
        // Outer-rim cracks would be unusable; generation only picks internal walls.
        if (edgeKey(a[0], a[1], b[0], b[1]) === ek && (a[0] < 0 || b[0] >= m.w)) fail(`${tag}: cracked edge on rim`);
      }
    }

    const occupied = new Set();
    for (const item of m.items) {
      if (!reach.dist.has(key(item.x, item.y))) fail(`${tag}: ${item.type} unreachable`);
      const k = key(item.x, item.y);
      if (occupied.has(k)) fail(`${tag}: two pickups share ${k}`);
      occupied.add(k);
      if (item.x === m.start.x && item.y === m.start.y) fail(`${tag}: pickup on start`);
      if (item.x === m.exit.x && item.y === m.exit.y) fail(`${tag}: pickup on exit`);
    }

    const again = generateFloor(seed * 7919, f);
    if (JSON.stringify(again.walls) !== JSON.stringify(m.walls)) fail(`${tag}: same seed, different walls`);
    if (again.exit.x !== m.exit.x || again.exit.y !== m.exit.y) fail(`${tag}: same seed, different exit`);
  }
}

if (failures) {
  console.error(`\n${failures} failure(s) across ${SEEDS} seeds × ${FLOORS.length} floors`);
  process.exit(1);
}
console.log(`OK: ${SEEDS} seeds × ${FLOORS.length} floors — reachable, keyed, cracked, deterministic.`);
