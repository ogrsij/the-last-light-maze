// Rendering: one 1280x720 logical canvas, scaled to the window.
// The maze fills the left; the right panel is the explorer's notebook —
// a map that fills as you go, the lantern gauge, tools and the objective.

import { PALETTE, VIEW, sightRadius } from './config.js';
import { DIRS, edgeKey, key } from './maze.js';
import { cellHash } from './random.js';

export const LAYOUT = {
  headerH: 64,
  maze: { x: 24, y: 80, w: 880, h: 556 },
  panel: { x: 928, y: 80, w: 328, h: 556 },
  footerY: 652,
};

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 600, font = FONT) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function mazeGeometry(m) {
  const box = LAYOUT.maze;
  const cs = Math.min(box.w / m.w, box.h / m.h);
  return {
    cs,
    ox: box.x + (box.w - cs * m.w) / 2,
    oy: box.y + (box.h - cs * m.h) / 2,
  };
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
export { fmtTime };

function drawBackdrop(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, '#131e2a');
  g.addColorStop(1, PALETTE.bgDeep);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
}

function drawHeader(ctx, G) {
  const m = G.maze;
  text(ctx, 'THE LAST LIGHT', 24, 32, 26, PALETTE.lanternHot, 'left', 700, SERIF);
  const floorLabel = `FLOOR 0${G.floorIndex + 1} · ${m.cfg.name}`;
  text(ctx, floorLabel, 330, 33, 17, m.cfg.accent, 'left', 700);
  text(ctx, `TIME  ${fmtTime(G.time)}`, 1256, 24, 20, PALETTE.text, 'right', 700);
  text(ctx, `STEPS  ${G.steps}`, 1256, 48, 16, PALETTE.muted, 'right', 600);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(24, 64); ctx.lineTo(1256, 64); ctx.stroke();
}

function cellLight(G, cx, cy) {
  const dx = cx - G.player.px, dy = cy - G.player.py;
  const d = Math.hypot(dx, dy);
  const radius = G.flareT > 0 ? 6.5 : sightRadius(G.light);
  return Math.max(0, Math.min(1, 1.15 - d / (radius + 0.6)));
}

function drawMaze(ctx, G) {
  const m = G.maze;
  const { cs, ox, oy } = mazeGeometry(m);
  const box = LAYOUT.maze;
  ctx.save();
  rr(ctx, box.x - 6, box.y - 6, box.w + 12, box.h + 12, 14);
  ctx.fillStyle = '#0d151f';
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.stroke();
  ctx.clip();

  // Stone floor. Explored ground stays readable; the unknown is a faint outline.
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const explored = G.explored.has(key(x, y));
    const lit = cellLight(G, x, y);
    const base = (x + y) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
    ctx.globalAlpha = explored ? 0.60 + 0.40 * lit : 0.16 + 0.10 * lit;
    ctx.fillStyle = base;
    ctx.fillRect(ox + x * cs, oy + y * cs, cs + 0.5, cs + 0.5);
    if (explored && cellHash(x, y, G.floorIndex) > 0.72) {
      ctx.globalAlpha = 0.10 + 0.16 * lit;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1;
      const px = ox + (x + 0.2 + cellHash(x, y, 7) * 0.5) * cs;
      const py = oy + (y + 0.25) * cs;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + cs * 0.18, py + cs * 0.3);
      ctx.lineTo(px + cs * 0.05, py + cs * 0.55);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Footprints: the cost of the route, written on the floor.
  ctx.fillStyle = PALETTE.lantern;
  for (const t of G.trail) {
    if (!G.explored.has(key(t.x, t.y))) continue;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.arc(ox + (t.x + 0.5) * cs, oy + (t.y + 0.5) * cs, Math.max(2, cs * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawPickups(ctx, G, cs, ox, oy);
  drawExit(ctx, G, cs, ox, oy);
  drawWalls(ctx, G, cs, ox, oy);
  drawDoor(ctx, G, cs, ox, oy);
  drawMarkers(ctx, G, cs, ox, oy);
  drawExplorer(ctx, G, cs, ox, oy);
  drawGlow(ctx, G, cs, ox, oy);
  drawDust(ctx, G, cs, ox, oy);
  ctx.restore();

  if (G.message && G.messageT > 0) {
    const w = Math.min(760, 40 + G.message.length * 9.5);
    ctx.globalAlpha = Math.min(1, G.messageT);
    rr(ctx, box.x + (box.w - w) / 2, box.y + box.h - 52, w, 38, 10);
    ctx.fillStyle = 'rgba(10,16,24,0.88)';
    ctx.fill();
    ctx.strokeStyle = m.cfg.accent;
    ctx.stroke();
    text(ctx, G.message, box.x + box.w / 2, box.y + box.h - 33, 17, PALETTE.text, 'center', 600);
    ctx.globalAlpha = 1;
  }
}

function drawPickups(ctx, G, cs, ox, oy) {
  const m = G.maze;
  const bob = Math.sin(G.anim * 2.4) * cs * 0.04;
  for (const item of m.items) {
    if (item.taken || !G.explored.has(key(item.x, item.y))) continue;
    const cx = ox + (item.x + 0.5) * cs, cy = oy + (item.y + 0.5) * cs + bob;
    const lit = 0.35 + 0.65 * cellLight(G, item.x, item.y);
    ctx.globalAlpha = lit;
    if (item.type === 'oil') {
      ctx.fillStyle = PALETTE.lantern;
      rr(ctx, cx - cs * 0.13, cy - cs * 0.16, cs * 0.26, cs * 0.36, cs * 0.08); ctx.fill();
      ctx.fillStyle = PALETTE.lanternHot;
      ctx.beginPath(); ctx.arc(cx, cy, cs * 0.07, 0, Math.PI * 2); ctx.fill();
    } else if (item.type === 'gem') {
      ctx.fillStyle = '#7fe0c3';
      ctx.beginPath();
      ctx.moveTo(cx, cy - cs * 0.2); ctx.lineTo(cx + cs * 0.15, cy);
      ctx.lineTo(cx, cy + cs * 0.2); ctx.lineTo(cx - cs * 0.15, cy);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(cx - cs * 0.04, cy - cs * 0.06, cs * 0.035, 0, Math.PI * 2); ctx.fill();
    } else if (item.type === 'flare') {
      ctx.strokeStyle = PALETTE.lantern; ctx.lineWidth = Math.max(2, cs * 0.06);
      ctx.beginPath(); ctx.arc(cx, cy, cs * 0.17, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = PALETTE.lanternHot;
      ctx.beginPath(); ctx.arc(cx, cy, cs * 0.07, 0, Math.PI * 2); ctx.fill();
    } else if (item.type === 'phase') {
      ctx.strokeStyle = PALETTE.phase; ctx.lineWidth = Math.max(2, cs * 0.06);
      ctx.beginPath();
      ctx.moveTo(cx - cs * 0.16, cy + cs * 0.16);
      ctx.lineTo(cx + cs * 0.02, cy - cs * 0.18);
      ctx.lineTo(cx + cs * 0.16, cy + cs * 0.16);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // The key, when this floor has one and it still waits.
  if (m.keyCell && !G.hasKey && !G.doorOpen && G.explored.has(key(m.keyCell.x, m.keyCell.y))) {
    const cx = ox + (m.keyCell.x + 0.5) * cs, cy = oy + (m.keyCell.y + 0.5) * cs + bob;
    ctx.strokeStyle = PALETTE.lanternHot;
    ctx.lineWidth = Math.max(2.5, cs * 0.08);
    ctx.beginPath(); ctx.arc(cx - cs * 0.1, cy, cs * 0.13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + cs * 0.02, cy); ctx.lineTo(cx + cs * 0.26, cy);
    ctx.moveTo(cx + cs * 0.18, cy); ctx.lineTo(cx + cs * 0.18, cy + cs * 0.13);
    ctx.moveTo(cx + cs * 0.26, cy); ctx.lineTo(cx + cs * 0.26, cy + cs * 0.16);
    ctx.stroke();
  }
}

function drawExit(ctx, G, cs, ox, oy) {
  const m = G.maze;
  const ex = m.exit.x, ey = m.exit.y;
  const known = G.explored.has(key(ex, ey)) || G.discoveredExit;
  if (!known) return;
  const cx = ox + (ex + 0.5) * cs, cy = oy + (ey + 0.5) * cs;
  const pulse = 0.75 + 0.25 * Math.sin(G.anim * 2.2);
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cs * 1.5);
  glow.addColorStop(0, `rgba(117,216,209,${0.5 * pulse})`);
  glow.addColorStop(1, 'rgba(117,216,209,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - cs * 1.5, cy - cs * 1.5, cs * 3, cs * 3);
  // Emerald gate: two pillars and an arch, readable at a glance and at 320px.
  ctx.fillStyle = PALETTE.exitDeep;
  const pw = cs * 0.16, ph = cs * 0.78;
  rr(ctx, cx - cs * 0.34, cy - ph / 2, pw, ph, 3); ctx.fill();
  rr(ctx, cx + cs * 0.34 - pw, cy - ph / 2, pw, ph, 3); ctx.fill();
  ctx.strokeStyle = PALETTE.exit;
  ctx.lineWidth = Math.max(3, cs * 0.1);
  ctx.beginPath();
  ctx.arc(cx, cy - ph / 2 + cs * 0.1, cs * 0.34, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = `rgba(190,255,246,${0.55 + 0.3 * pulse})`;
  ctx.beginPath();
  ctx.moveTo(cx - cs * 0.18, cy + ph / 2);
  ctx.lineTo(cx - cs * 0.18, cy - ph / 2 + cs * 0.12);
  ctx.quadraticCurveTo(cx, cy - ph / 2 - cs * 0.16, cx + cs * 0.18, cy - ph / 2 + cs * 0.12);
  ctx.lineTo(cx + cs * 0.18, cy + ph / 2);
  ctx.closePath(); ctx.fill();
  text(ctx, 'EXIT', cx, cy + cs * 0.62, Math.max(11, cs * 0.3), PALETTE.exit, 'center', 800);
}

function drawWalls(ctx, G, cs, ox, oy) {
  const m = G.maze;
  ctx.lineCap = 'round';
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const explored = G.explored.has(key(x, y));
    const lit = cellLight(G, x, y);
    for (const dir of DIRS) {
      if (!(m.walls[y][x] & dir.bit)) continue;
      // Draw each shared wall once (N and W), plus the outer E/S rim.
      if (dir.name === 'E' && x < m.w - 1) continue;
      if (dir.name === 'S' && y < m.h - 1) continue;
      const nx = x + dir.dx, ny = y + dir.dy;
      const neighbourExplored = nx >= 0 && ny >= 0 && nx < m.w && ny < m.h && G.explored.has(key(nx, ny));
      const alpha = (explored || neighbourExplored) ? 0.70 + 0.30 * lit : 0.20 + 0.10 * lit;
      let x1, y1, x2, y2;
      if (dir.name === 'N') { x1 = ox + x * cs; y1 = oy + y * cs; x2 = x1 + cs; y2 = y1; }
      else if (dir.name === 'S') { x1 = ox + x * cs; y1 = oy + (y + 1) * cs; x2 = x1 + cs; y2 = y1; }
      else if (dir.name === 'W') { x1 = ox + x * cs; y1 = oy + y * cs; x2 = x1; y2 = y1 + cs; }
      else { x1 = ox + (x + 1) * cs; y1 = oy + y * cs; x2 = x1; y2 = y1 + cs; }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = PALETTE.stoneDark;
      ctx.lineWidth = Math.max(4, cs * 0.2);
      ctx.beginPath(); ctx.moveTo(x1, y1 + 2); ctx.lineTo(x2, y2 + 2); ctx.stroke();
      ctx.strokeStyle = PALETTE.stone;
      ctx.lineWidth = Math.max(3, cs * 0.15);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = PALETTE.stoneLight;
      ctx.lineWidth = Math.max(1, cs * 0.045);
      ctx.beginPath(); ctx.moveTo(x1, y1 - cs * 0.045); ctx.lineTo(x2, y2 - cs * 0.045); ctx.stroke();
      // Cracked stone glows faintly teal: PHASE can pass here.
      const ek = edgeKey(x, y, nx, ny);
      if (m.cracked.has(ek) && (explored || neighbourExplored)) {
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = PALETTE.phase;
        ctx.lineWidth = Math.max(1.5, cs * 0.05);
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        ctx.beginPath();
        ctx.moveTo(mx - cs * 0.16, my - cs * 0.1);
        ctx.lineTo(mx - cs * 0.03, my + cs * 0.02);
        ctx.lineTo(mx + cs * 0.08, my - cs * 0.06);
        ctx.lineTo(mx + cs * 0.18, my + cs * 0.1);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
}

function drawDoor(ctx, G, cs, ox, oy) {
  const m = G.maze;
  if (!m.door || G.doorOpen) return;
  const { a, b } = m.door;
  if (!G.explored.has(key(a.x, a.y)) && !G.explored.has(key(b.x, b.y))) return;
  const mx = ox + ((a.x + b.x) / 2 + 0.5) * cs;
  const my = oy + ((a.y + b.y) / 2 + 0.5) * cs;
  const vertical = a.x !== b.x;
  ctx.save();
  ctx.translate(mx, my);
  if (!vertical) ctx.rotate(Math.PI / 2);
  ctx.fillStyle = PALETTE.doorDark;
  rr(ctx, -cs * 0.11, -cs * 0.5, cs * 0.22, cs, 3); ctx.fill();
  ctx.fillStyle = PALETTE.door;
  for (let i = -1; i <= 1; i++) ctx.fillRect(-cs * 0.07, i * cs * 0.3 - cs * 0.05, cs * 0.14, cs * 0.1);
  ctx.fillStyle = PALETTE.lanternHot;
  ctx.beginPath(); ctx.arc(0, 0, cs * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2417';
  ctx.beginPath(); ctx.arc(0, -cs * 0.02, cs * 0.035, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(-cs * 0.018, 0, cs * 0.036, cs * 0.07);
  ctx.restore();
}

function drawMarkers(ctx, G, cs, ox, oy) {
  for (const mk of G.markers) {
    const cx = ox + (mk.x + 0.5) * cs, cy = oy + (mk.y + 0.5) * cs;
    ctx.strokeStyle = PALETTE.marker;
    ctx.lineWidth = Math.max(2, cs * 0.06);
    ctx.beginPath();
    ctx.moveTo(cx, cy - cs * 0.24); ctx.lineTo(cx + cs * 0.17, cy);
    ctx.lineTo(cx, cy + cs * 0.24); ctx.lineTo(cx - cs * 0.17, cy);
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = PALETTE.marker;
    ctx.beginPath(); ctx.arc(cx, cy, cs * 0.045, 0, Math.PI * 2); ctx.fill();
  }
}

function drawExplorer(ctx, G, cs, ox, oy) {
  const cx = ox + (G.player.px + 0.5) * cs;
  const cy = oy + (G.player.py + 0.5) * cs;
  const bob = G.moving ? Math.abs(Math.sin(G.anim * 11)) * cs * 0.05 : Math.sin(G.anim * 2) * cs * 0.015;
  const s = cs / 38;
  ctx.save();
  ctx.translate(cx, cy - bob);
  ctx.scale(s, s);
  if (G.phaseFx > 0) ctx.globalAlpha = 0.45 + 0.4 * Math.sin(G.anim * 30);
  // Shadow, cloak, hood, face in shadow, lantern arm toward facing.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(0, 15, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e4a5e';
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.quadraticCurveTo(11, -8, 10, 6);
  ctx.quadraticCurveTo(9, 15, 4, 15);
  ctx.lineTo(-5, 15);
  ctx.quadraticCurveTo(-10, 14, -10, 4);
  ctx.quadraticCurveTo(-11, -8, 0, -13);
  ctx.fill();
  ctx.fillStyle = '#3d637e';
  ctx.beginPath(); ctx.arc(0, -8, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#141c26';
  ctx.beginPath(); ctx.arc(0, -6.5, 5.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.lanternHot;
  ctx.beginPath(); ctx.arc(-2, -7, 1.1, 0, Math.PI * 2); ctx.arc(2, -7, 1.1, 0, Math.PI * 2); ctx.fill();
  const fx = G.player.dir.dx, fy = G.player.dir.dy;
  const lx = fx * 13 + (fy !== 0 ? 8 : 0), ly = 4 + fy * 8;
  ctx.strokeStyle = '#2e4a5e';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(fx * 6, 2); ctx.lineTo(lx, ly - 4); ctx.stroke();
  const flicker = 0.85 + 0.15 * Math.sin(G.anim * 13) * Math.sin(G.anim * 7.3);
  const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, 17 * flicker);
  lg.addColorStop(0, 'rgba(255,233,176,0.95)');
  lg.addColorStop(0.35, 'rgba(232,189,107,0.55)');
  lg.addColorStop(1, 'rgba(232,189,107,0)');
  ctx.fillStyle = lg;
  ctx.beginPath(); ctx.arc(lx, ly, 17 * flicker, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6b5322';
  rr(ctx, lx - 3.4, ly - 4.6, 6.8, 9.2, 2); ctx.fill();
  ctx.fillStyle = PALETTE.lanternHot;
  rr(ctx, lx - 2, ly - 3, 4, 6, 1.5); ctx.fill();
  ctx.restore();
}

function drawGlow(ctx, G, cs, ox, oy) {
  const cx = ox + (G.player.px + 0.5) * cs;
  const cy = oy + (G.player.py + 0.5) * cs;
  const radius = (G.flareT > 0 ? 6.5 : sightRadius(G.light)) * cs;
  const dark = ctx.createRadialGradient(cx, cy, radius * 0.35, cx, cy, radius * 1.65);
  dark.addColorStop(0, 'rgba(4,8,13,0)');
  dark.addColorStop(0.72, 'rgba(4,8,13,0.34)');
  dark.addColorStop(1, 'rgba(4,8,13,0.78)');
  ctx.fillStyle = dark;
  const box = LAYOUT.maze;
  ctx.fillRect(box.x - 6, box.y - 6, box.w + 12, box.h + 12);
  const warm = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius * 0.9);
  warm.addColorStop(0, 'rgba(232,189,107,0.20)');
  warm.addColorStop(1, 'rgba(232,189,107,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  if (G.flareT > 0) {
    const t = 1 - G.flareT / 3.2;
    ctx.strokeStyle = `rgba(255,217,138,${0.75 * (1 - t)})`;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy, 30 + t * radius * 1.25, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(255,217,138,${0.4 * (1 - t)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, 16 + t * radius * 0.9, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawDust(ctx, G, cs, ox, oy) {
  ctx.fillStyle = PALETTE.lanternHot;
  for (let i = 0; i < 42; i++) {
    const hx = cellHash(i, 3, G.floorIndex), hy = cellHash(i, 11, G.floorIndex);
    const x = ox + ((hx * G.maze.w + Math.sin(G.anim * 0.24 + i) * 0.35) % G.maze.w) * cs;
    const y = oy + ((hy * G.maze.h + Math.cos(G.anim * 0.19 + i * 1.7) * 0.3 + G.maze.h) % G.maze.h) * cs;
    const cx = Math.floor((x - ox) / cs), cy = Math.floor((y - oy) / cs);
    ctx.globalAlpha = 0.05 + 0.3 * cellLight(G, cx, cy);
    ctx.beginPath(); ctx.arc(x, y, 1.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function bar(ctx, x, y, w, h, frac, color, label, value) {
  text(ctx, label, x, y - 11, 13, PALETTE.muted, 'left', 700);
  text(ctx, value, x + w, y - 11, 14, PALETTE.text, 'right', 800);
  rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = '#0d151f'; ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge; ctx.stroke();
  const fw = Math.max(0, Math.min(1, frac)) * (w - 4);
  if (fw > 2) {
    rr(ctx, x + 2, y + 2, fw, h - 4, (h - 4) / 2);
    ctx.fillStyle = color; ctx.fill();
  }
}

function drawPanel(ctx, G) {
  const p = LAYOUT.panel;
  const m = G.maze;
  rr(ctx, p.x, p.y, p.w, p.h, 14);
  ctx.fillStyle = PALETTE.panel; ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge; ctx.stroke();

  text(ctx, 'EXPLORATION MAP', p.x + 18, p.y + 24, 14, PALETTE.muted, 'left', 800);
  const pct = Math.round((G.explored.size / m.reachableCount) * 100);
  text(ctx, `${pct}%`, p.x + p.w - 18, p.y + 24, 16, m.cfg.accent, 'right', 800);

  // The map itself: explored passages ink in, the rest stays dark paper.
  const mapBox = { x: p.x + 18, y: p.y + 38, w: p.w - 36, h: 234 };
  const cs = Math.min(mapBox.w / m.w, mapBox.h / m.h);
  const ox = mapBox.x + (mapBox.w - cs * m.w) / 2;
  const oy = mapBox.y + (mapBox.h - cs * m.h) / 2;
  rr(ctx, mapBox.x - 4, mapBox.y - 4, mapBox.w + 8, mapBox.h + 8, 8);
  ctx.fillStyle = '#0d151f'; ctx.fill();
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (!G.explored.has(key(x, y))) continue;
    ctx.fillStyle = '#31465c';
    ctx.fillRect(ox + x * cs + 0.5, oy + y * cs + 0.5, cs - 1, cs - 1);
  }
  ctx.strokeStyle = '#5d7d99';
  ctx.lineWidth = 1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (!G.explored.has(key(x, y))) continue;
    for (const dir of DIRS) {
      if (!(m.walls[y][x] & dir.bit)) continue;
      if (dir.name === 'E' && x < m.w - 1) continue;
      if (dir.name === 'S' && y < m.h - 1) continue;
      let x1, y1, x2, y2;
      if (dir.name === 'N') { x1 = ox + x * cs; y1 = oy + y * cs; x2 = x1 + cs; y2 = y1; }
      else if (dir.name === 'S') { x1 = ox + x * cs; y1 = oy + (y + 1) * cs; x2 = x1 + cs; y2 = y1; }
      else if (dir.name === 'W') { x1 = ox + x * cs; y1 = oy + y * cs; x2 = x1; y2 = y1 + cs; }
      else { x1 = ox + (x + 1) * cs; y1 = oy + y * cs; x2 = x1; y2 = y1 + cs; }
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
  }
  const dot = (cx, cy, color, r = 3.4) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(ox + (cx + 0.5) * cs, oy + (cy + 0.5) * cs, r, 0, Math.PI * 2); ctx.fill();
  };
  for (const item of m.items) {
    if (!item.taken && G.explored.has(key(item.x, item.y))) {
      dot(item.x, item.y, item.type === 'oil' ? PALETTE.lantern : item.type === 'gem' ? '#7fe0c3' : '#cfe3f5', 2.4);
    }
  }
  for (const mk of G.markers) dot(mk.x, mk.y, PALETTE.marker, 3);
  if (m.keyCell && !G.hasKey && !G.doorOpen && (G.explored.has(key(m.keyCell.x, m.keyCell.y)) || G.discoveredKey)) {
    dot(m.keyCell.x, m.keyCell.y, PALETTE.lanternHot, 3.6);
    text(ctx, 'KEY', ox + (m.keyCell.x + 0.5) * cs, oy + (m.keyCell.y + 0.5) * cs - 11, 10, PALETTE.lanternHot, 'center', 800);
  }
  if (m.door && !G.doorOpen) {
    const mx = ox + ((m.door.a.x + m.door.b.x) / 2 + 0.5) * cs;
    const my = oy + ((m.door.a.y + m.door.b.y) / 2 + 0.5) * cs;
    ctx.fillStyle = PALETTE.door;
    ctx.fillRect(mx - 3, my - 3, 6, 6);
  }
  if (G.explored.has(key(m.exit.x, m.exit.y)) || G.discoveredExit) {
    const ex = ox + (m.exit.x + 0.5) * cs, ey = oy + (m.exit.y + 0.5) * cs;
    ctx.fillStyle = PALETTE.exit;
    ctx.beginPath();
    ctx.moveTo(ex, ey - 6); ctx.lineTo(ex + 5, ey); ctx.lineTo(ex, ey + 6); ctx.lineTo(ex - 5, ey);
    ctx.closePath(); ctx.fill();
    text(ctx, 'EXIT', ex, ey - 14, 11, PALETTE.exit, 'center', 800);
  }
  dot(G.player.x, G.player.y, '#ffffff', 4);
  ctx.strokeStyle = PALETTE.lantern;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(ox + (G.player.px + 0.5) * cs, oy + (G.player.py + 0.5) * cs, 6.5, 0, Math.PI * 2);
  ctx.stroke();

  let y = p.y + 300;
  bar(ctx, p.x + 18, y, p.w - 36, 13, pct / 100, m.cfg.accent, 'DISCOVERED', `${pct}%`);
  y += 42;
  const lightColor = G.light < 22 ? PALETTE.danger : PALETTE.lantern;
  bar(ctx, p.x + 18, y, p.w - 36, 13, G.light / 100, lightColor, 'LANTERN', `${Math.ceil(G.light)}%`);
  if (G.light < 22) text(ctx, 'The light is dying — find oil.', p.x + 18, y + 24, 13, PALETTE.danger, 'left', 600);
  y += 46;

  const toolRow = (label, keyName, count, color) => {
    text(ctx, label, p.x + 18, y, 15, count > 0 ? PALETTE.text : PALETTE.muted, 'left', 700);
    rr(ctx, p.x + 118, y - 11, 26, 22, 5);
    ctx.fillStyle = '#0d151f'; ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge; ctx.stroke();
    text(ctx, keyName, p.x + 131, y, 13, color, 'center', 800);
    text(ctx, `× ${count}`, p.x + p.w - 18, y, 16, count > 0 ? color : PALETTE.muted, 'right', 800);
    y += 27;
  };
  toolRow('FLARE', 'Q', G.tools.flare, PALETTE.lantern);
  toolRow('PHASE', 'E', G.tools.phase, PALETTE.phase);
  toolRow('MARK', 'R', G.tools.mark - G.markers.length, PALETTE.marker);

  y += 4;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.beginPath(); ctx.moveTo(p.x + 18, y); ctx.lineTo(p.x + p.w - 18, y); ctx.stroke();
  y += 18;
  const objective = G.doorOpen || !m.door
    ? (G.discoveredExit ? 'Reach the emerald EXIT gate.' : 'Find the emerald EXIT gate.')
    : (G.hasKey ? 'Open the sealed door with the key.' : 'Find the key, then open the sealed door.');
  // Treasure count shares the objective line; the objective wraps clear of it.
  const objW = G.gems > 0 ? p.w - 150 : p.w - 36;
  const objEnd = wrapText(ctx, objective, p.x + 18, y, objW, 16, PALETTE.text, 600);
  if (G.gems > 0) text(ctx, `◆ treasure ${G.gems}`, p.x + p.w - 18, y, 14, '#7fe0c3', 'right', 700);
  wrapText(ctx, m.cfg.hint, p.x + 18, objEnd + 22, p.w - 36, 13.5, PALETTE.muted, 500);
}

function wrapText(ctx, str, x, y, maxW, size, color, weight) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, color, 'left', weight);
      line = word; yy += size + 5;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, color, 'left', weight);
  return yy;
}

function drawFooter(ctx, G) {
  const y = LAYOUT.footerY + 30;
  text(ctx, 'WASD / ←↑↓→  move', 24, y, 15, PALETTE.muted, 'left', 600);
  text(ctx, 'Q flare · E phase · R mark', 330, y, 15, PALETTE.muted, 'left', 600);
  text(ctx, 'P pause', 640, y, 15, PALETTE.muted, 'left', 600);
  text(ctx, G.muted ? 'M sound: off' : 'M sound: on', 760, y, 15, PALETTE.muted, 'left', 600);
  text(ctx, `seed ${G.seed}`, 1256, y, 14, PALETTE.muted, 'right', 500);
}

export function drawPlay(ctx, G) {
  drawBackdrop(ctx);
  drawHeader(ctx, G);
  drawMaze(ctx, G);
  drawPanel(ctx, G);
  drawFooter(ctx, G);
  if (G.screen === 'pause') overlay(ctx, 'PAUSED', 'The lantern waits. Press P to continue.');
  if (G.screen === 'floorClear') {
    overlay(ctx, `FLOOR 0${G.floorIndex + 1} CLEARED`,
      `${fmtTime(G.time)} · ${G.steps} steps · lantern ${Math.ceil(G.light)}% — press Enter to descend`);
  }
}

function overlay(ctx, title, sub) {
  ctx.fillStyle = 'rgba(6,10,15,0.62)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  text(ctx, title, VIEW.w / 2, 320, 52, PALETTE.lanternHot, 'center', 700, SERIF);
  text(ctx, sub, VIEW.w / 2, 372, 19, PALETTE.text, 'center', 600);
}

export function drawTitle(ctx, G) {
  drawBackdrop(ctx);
  // A dim ruin behind the title: the demo floor, mostly unexplored.
  const saved = { maze: G.maze, explored: G.explored, player: G.player, light: G.light, flareT: G.flareT, markers: G.markers, trail: G.trail, hasKey: G.hasKey, doorOpen: G.doorOpen, discoveredExit: G.discoveredExit };
  G.maze = G.demoMaze; G.explored = G.demoExplored; G.player = G.demoPlayer;
  G.light = 46; G.flareT = 0; G.markers = []; G.trail = [];
  G.hasKey = false; G.doorOpen = false; G.discoveredExit = true;
  ctx.save();
  ctx.globalAlpha = 0.55;
  drawMaze(ctx, { ...G, message: '', messageT: 0 });
  ctx.restore();
  Object.assign(G, saved);
  ctx.fillStyle = 'rgba(6,10,15,0.45)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  text(ctx, 'THE LAST LIGHT', VIEW.w / 2, 168, 84, PALETTE.lanternHot, 'center', 700, SERIF);
  text(ctx, 'Every step costs light. Every choice matters.', VIEW.w / 2, 228, 22, PALETTE.text, 'center', 500);
  text(ctx, 'Five floors of ruin. One lantern. A map that fills as you go.', VIEW.w / 2, 262, 17, PALETTE.muted, 'center', 500);

  const items = ['PLAY', 'HOW TO PLAY', 'BEST RUNS', G.muted ? 'SOUND: OFF' : 'SOUND: ON'];
  items.forEach((label, i) => {
    const y = 348 + i * 58;
    const active = G.menuIndex === i;
    rr(ctx, VIEW.w / 2 - 170, y - 24, 340, 48, 12);
    ctx.fillStyle = active ? 'rgba(232,189,107,0.16)' : 'rgba(16,25,35,0.72)';
    ctx.fill();
    ctx.strokeStyle = active ? PALETTE.lantern : PALETTE.panelEdge;
    ctx.lineWidth = active ? 2 : 1;
    ctx.stroke();
    text(ctx, label, VIEW.w / 2, y, 21, active ? PALETTE.lanternHot : PALETTE.text, 'center', 700);
  });
  text(ctx, `seed ${G.seed} · ↑↓ choose · Enter confirm · click works too`, VIEW.w / 2, 618, 15, PALETTE.muted, 'center', 500);
  text(ctx, 'WASD move · Q flare · E phase through cracked walls · R mark', VIEW.w / 2, 648, 15, PALETTE.muted, 'center', 500);
}

export function drawHow(ctx, G) {
  drawBackdrop(ctx);
  text(ctx, 'HOW TO PLAY', VIEW.w / 2, 78, 44, PALETTE.lanternHot, 'center', 700, SERIF);
  const rows = [
    ['MOVE', 'WASD or arrow keys', 'Hold to keep walking. Bumping a wall costs nothing.'],
    ['LANTERN', 'Light is your sight', 'Steps and time burn oil. At 0% you still see a little — never game over.'],
    ['MAP', 'It fills as you go', 'Explored passages ink in on the right. DISCOVERED % is your footprint.'],
    ['FLARE  [Q]', 'A thrown sun', 'Briefly lights a wide circle and records it on the map.'],
    ['PHASE  [E]', 'Through cracked stone', 'Face a teal-cracked wall and press E to slip through it.'],
    ['MARK  [R]', 'Leave a rune', 'Up to three markers, shown in the maze and on the map. R again to reclaim.'],
    ['KEY & DOOR', 'Deeper floors', 'A sealed door bars the gate. The key waits in a dead end.'],
    ['EXIT', 'The emerald gate', 'Reach it to descend. Five floors, then out — if the light holds.'],
  ];
  rows.forEach(([a, b, c], i) => {
    const y = 140 + i * 62;
    rr(ctx, 190, y - 26, 900, 52, 10);
    ctx.fillStyle = PALETTE.panel; ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge; ctx.stroke();
    text(ctx, a, 220, y, 18, PALETTE.lantern, 'left', 800);
    text(ctx, b, 430, y, 17, PALETTE.text, 'left', 700);
    wrapText(ctx, c, 690, y, 380, 14.5, PALETTE.muted, 500);
  });
  text(ctx, 'Oil flasks refill the lantern. Gems hide in dead ends — detours are paid for in light.', VIEW.w / 2, 656, 16, PALETTE.muted, 'center', 500);
  text(ctx, 'Esc / Enter — back', VIEW.w / 2, 688, 15, PALETTE.muted, 'center', 600);
}

export function drawBest(ctx, G) {
  drawBackdrop(ctx);
  text(ctx, 'BEST RUNS', VIEW.w / 2, 96, 44, PALETTE.lanternHot, 'center', 700, SERIF);
  if (!G.best.length) {
    text(ctx, 'No escapes yet. The ruin is patient.', VIEW.w / 2, 300, 20, PALETTE.muted, 'center', 500);
  } else {
    G.best.slice(0, 8).forEach((r, i) => {
      const y = 190 + i * 54;
      rr(ctx, 340, y - 23, 600, 46, 10);
      ctx.fillStyle = PALETTE.panel; ctx.fill();
      ctx.strokeStyle = PALETTE.panelEdge; ctx.stroke();
      text(ctx, r.title, 370, y, 17, PALETTE.lantern, 'left', 800);
      text(ctx, `${fmtTime(r.time)} · ${r.steps} steps · ${r.discovered}% · seed ${r.seed}`, 910, y, 16, PALETTE.text, 'right', 600);
    });
  }
  text(ctx, 'Esc / Enter — back', VIEW.w / 2, 688, 15, PALETTE.muted, 'center', 600);
}

export function drawEscaped(ctx, G) {
  drawBackdrop(ctx);
  text(ctx, 'ESCAPED!', VIEW.w / 2, 104, 72, PALETTE.exit, 'center', 700, SERIF);
  text(ctx, G.title, VIEW.w / 2, 162, 26, PALETTE.lanternHot, 'center', 800);
  text(ctx, 'The last light held, all the way up.', VIEW.w / 2, 196, 17, PALETTE.muted, 'center', 500);

  const stats = [
    ['TOTAL TIME', fmtTime(G.time)],
    ['STEPS', String(G.steps)],
    ['DISCOVERED', `${G.avgDiscovered}%`],
    ['TOOLS USED', String(G.toolsUsed)],
    ['LIGHT REMAINING', `${Math.ceil(G.light)}%`],
    ['TREASURE', String(G.gems)],
    ['DEPTH CLEARED', '5 / 5'],
  ];
  stats.forEach(([label, value], i) => {
    const x = 300 + (i % 4) * 180, y = 262 + Math.floor(i / 4) * 92;
    rr(ctx, x - 78, y - 36, 156, 74, 12);
    ctx.fillStyle = PALETTE.panel; ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge; ctx.stroke();
    text(ctx, label, x, y - 16, 12.5, PALETTE.muted, 'center', 800);
    text(ctx, value, x, y + 14, 27, PALETTE.text, 'center', 800);
  });

  // The route home, on the final floor's map.
  const m = G.maze;
  const box = { x: 470, y: 452, w: 340, h: 150 };
  const cs = Math.min(box.w / m.w, box.h / m.h);
  const ox = box.x + (box.w - cs * m.w) / 2, oy = box.y + (box.h - cs * m.h) / 2;
  rr(ctx, box.x - 6, box.y - 26, box.w + 12, box.h + 38, 10);
  ctx.fillStyle = '#0d151f'; ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge; ctx.stroke();
  text(ctx, 'YOUR ROUTE — THE LAST GATE', VIEW.w / 2, box.y - 13, 12, PALETTE.muted, 'center', 800);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (!G.explored.has(key(x, y))) continue;
    ctx.fillStyle = '#24384c';
    ctx.fillRect(ox + x * cs + 0.5, oy + y * cs + 0.5, cs - 1, cs - 1);
  }
  if (G.route.length > 1) {
    ctx.strokeStyle = PALETTE.lantern;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    G.route.forEach((p, i) => {
      const px = ox + (p.x + 0.5) * cs, py = oy + (p.y + 0.5) * cs;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.exit;
  ctx.beginPath();
  ctx.arc(ox + (m.exit.x + 0.5) * cs, oy + (m.exit.y + 0.5) * cs, 4.5, 0, Math.PI * 2);
  ctx.fill();

  const items = ['RETRY SEED', 'NEW RUN', 'TITLE'];
  items.forEach((label, i) => {
    const x = 430 + i * 210, y = 664;
    const active = G.menuIndex === i;
    rr(ctx, x - 92, y - 23, 184, 46, 11);
    ctx.fillStyle = active ? 'rgba(117,216,209,0.16)' : 'rgba(16,25,35,0.8)';
    ctx.fill();
    ctx.strokeStyle = active ? PALETTE.exit : PALETTE.panelEdge;
    ctx.stroke();
    text(ctx, label, x, y, 17, active ? PALETTE.exit : PALETTE.text, 'center', 700);
  });
}
