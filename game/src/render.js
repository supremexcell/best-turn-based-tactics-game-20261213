// Ashen Banner — Canvas 2D renderer. Top-down grid with procedural
// terrain detail, code-drawn unit sprites per class, pulsing move and
// attack highlights, the initiative turn-order strip, forecast and
// camp panels, and hand-rolled juice (shake, hit flash, floating
// damage numbers, death fades). System fonts only, no assets.

import { TERRAIN, CLASSES, ENEMIES, MAPS, objectiveText } from './data.js';
import { valueNoise2D } from './random.js';

export const VIEW_W = 960;
export const VIEW_H = 600;
export const GRID_X = 14;
export const GRID_Y = 62;
export const TILE = 37;
export const PANEL_X = 546;

const INK = '#f3ead8';
const DIM = '#b8ab90';
const PANEL_BG = 'rgba(24,20,16,0.92)';
const GOLD = '#f2c14e';

export function tileToPx(x, y) { return { px: GRID_X + x * TILE, py: GRID_Y + y * TILE }; }
export function pxToTile(px, py) {
  const x = Math.floor((px - GRID_X) / TILE), y = Math.floor((py - GRID_Y) / TILE);
  return { x, y };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, s, x, y, size, color = INK, align = 'left', weight = '700') {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

function drawTerrainTile(ctx, kind, x, y, t) {
  const { px, py } = tileToPx(x, y);
  const n = valueNoise2D(x * 0.7 + 3, y * 0.7 + 9);
  const checker = (x + y) % 2 === 0;
  if (kind === 'plain') {
    ctx.fillStyle = checker ? '#5d7a3c' : '#557238';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = 'rgba(140,175,90,0.5)';
    const gx = px + 4 + n * 26, gy = py + 6 + ((n * 97) % 1) * 24;
    ctx.fillRect(gx, gy, 2, 5); ctx.fillRect(gx + 4, gy + 2, 2, 4); ctx.fillRect(gx - 4, gy + 3, 2, 4);
  } else if (kind === 'forest') {
    ctx.fillStyle = checker ? '#3d5c2e' : '#37552a';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#2c4722';
    for (const [ox, oy, s] of [[6, 4, 11], [20, 10, 13], [12, 20, 10]]) {
      ctx.beginPath();
      ctx.moveTo(px + ox + s / 2, py + oy);
      ctx.lineTo(px + ox + s, py + oy + s);
      ctx.lineTo(px + ox, py + oy + s);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#5a4030';
    ctx.fillRect(px + 17, py + 24, 3, 6);
  } else if (kind === 'high') {
    ctx.fillStyle = checker ? '#a08b5a' : '#96814f';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(70,55,25,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 7, py + 24); ctx.lineTo(px + 18, py + 13); ctx.lineTo(px + 29, py + 24);
    ctx.moveTo(px + 11, py + 30); ctx.lineTo(px + 18, py + 22); ctx.lineTo(px + 25, py + 30);
    ctx.stroke();
  } else if (kind === 'water') {
    ctx.fillStyle = checker ? '#2e5f8a' : '#2a5680';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(160,210,240,0.55)';
    ctx.lineWidth = 1.5;
    const off = (t * 6 + x * 3) % 10;
    ctx.beginPath();
    ctx.moveTo(px + 3 + off * 0.3, py + 12);
    ctx.quadraticCurveTo(px + 12 + off * 0.3, py + 9, px + 21 + off * 0.3, py + 12);
    ctx.moveTo(px + 8, py + 25);
    ctx.quadraticCurveTo(px + 17, py + 22, px + 26, py + 25);
    ctx.stroke();
  } else if (kind === 'mountain') {
    ctx.fillStyle = checker ? '#6e6a63' : '#655f57';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#8b867d';
    ctx.beginPath();
    ctx.moveTo(px + 18, py + 5); ctx.lineTo(px + 32, py + 31); ctx.lineTo(px + 4, py + 31);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8e4da';
    ctx.beginPath();
    ctx.moveTo(px + 18, py + 5); ctx.lineTo(px + 23, py + 13); ctx.lineTo(px + 13, py + 13);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'fort') {
    ctx.fillStyle = '#7a7468';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#8f887b';
    ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6);
    ctx.fillStyle = '#6b6558';
    for (let i = 0; i < 3; i++) ctx.fillRect(px + 4 + i * 11, py + 3, 6, 5);
    ctx.strokeStyle = 'rgba(40,36,28,0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 3.5, py + 3.5, TILE - 7, TILE - 7);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawBannerFlag(ctx, x, y, t) {
  const { px, py } = tileToPx(x, y);
  ctx.strokeStyle = '#3a2c1c';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(px + 18, py + 30); ctx.lineTo(px + 18, py + 5); ctx.stroke();
  const wave = Math.sin(t * 3) * 1.5;
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(px + 18, py + 5);
  ctx.lineTo(px + 31, py + 8 + wave);
  ctx.lineTo(px + 18, py + 12);
  ctx.closePath(); ctx.fill();
}

const CLASS_LETTER = { knight: 'K', archer: 'A', mage: 'M', cleric: 'C', scout: 'S', raider: 'R', slinger: 'S', brute: 'B', hexer: 'H', warlord: 'W' };

export function drawUnitSprite(ctx, unit, cx, cy, scale = 1, flash = 0, alpha = 1) {
  const def = unit.side === 'player' ? CLASSES[unit.kind] : ENEMIES[unit.kind];
  const s = scale * (unit.kind === 'brute' || unit.boss ? 1.18 : 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  // Team ring + shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 11, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = unit.side === 'player' ? '#57a8ff' : '#ff6b5e';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(0, 11, 12, 4.5, 0, 0, Math.PI * 2); ctx.stroke();
  const body = flash > 0 ? '#ffffff' : def.color;
  const dark = flash > 0 ? '#dddddd' : def.dark;
  // Body (tunic/robe)
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-8, 10); ctx.lineTo(-6, -4); ctx.lineTo(6, -4); ctx.lineTo(8, 10);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = dark;
  ctx.fillRect(-8, 6, 16, 3);
  // Head
  ctx.fillStyle = flash > 0 ? '#fff' : '#f0c8a0';
  ctx.beginPath(); ctx.arc(0, -9, 5.5, 0, Math.PI * 2); ctx.fill();
  // Headgear per kind — the silhouette is the class tell.
  ctx.fillStyle = dark;
  if (unit.kind === 'knight' || unit.kind === 'raider') {
    ctx.fillRect(-6, -15, 12, 5);
    ctx.fillStyle = flash > 0 ? '#fff' : '#cfd6dd';
    ctx.fillRect(-1, -19, 2, 5);
    if (unit.kind === 'raider') { ctx.fillRect(-9, -14, 3, 4); ctx.fillRect(6, -14, 3, 4); }
  } else if (unit.kind === 'mage' || unit.kind === 'hexer') {
    ctx.beginPath();
    ctx.moveTo(0, -22); ctx.lineTo(7, -11); ctx.lineTo(-7, -11);
    ctx.closePath(); ctx.fill();
  } else if (unit.kind === 'cleric') {
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, -17, 6, 2.2, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (unit.kind === 'scout' || unit.kind === 'slinger') {
    ctx.beginPath(); ctx.arc(0, -10, 7, Math.PI, Math.PI * 2); ctx.fill();
  } else if (unit.boss) {
    ctx.fillStyle = GOLD;
    ctx.fillRect(-6, -16, 12, 3);
    ctx.fillRect(-6, -19, 3, 3); ctx.fillRect(-1, -19, 3, 3); ctx.fillRect(3, -19, 3, 3);
    ctx.fillStyle = '#8a2c2c';
    ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(-13, 10); ctx.lineTo(-6, 10); ctx.closePath(); ctx.fill();
  } else if (unit.kind === 'brute') {
    ctx.fillRect(-6, -14, 12, 3);
  }
  // Weapon
  ctx.strokeStyle = flash > 0 ? '#fff' : '#e8e4da';
  ctx.fillStyle = flash > 0 ? '#fff' : '#e8e4da';
  ctx.lineWidth = 2;
  if (def.weapon === 'blade') {
    ctx.beginPath(); ctx.moveTo(7, 2); ctx.lineTo(13, -7); ctx.stroke();
  } else if (def.weapon === 'bow') {
    ctx.strokeStyle = flash > 0 ? '#fff' : '#a8743c';
    ctx.beginPath(); ctx.arc(9, -2, 7, -1.2, 1.2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(11.5, -8.5); ctx.lineTo(11.5, 4.5); ctx.stroke();
  } else if (def.weapon === 'staff') {
    ctx.strokeStyle = flash > 0 ? '#fff' : '#7a5230';
    ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(10, -12); ctx.stroke();
    ctx.fillStyle = flash > 0 ? '#fff' : (unit.side === 'player' ? '#c9a6ff' : '#7ff2e8');
    ctx.beginPath(); ctx.arc(10, -14, 3, 0, Math.PI * 2); ctx.fill();
  } else if (def.weapon === 'mace') {
    ctx.strokeStyle = flash > 0 ? '#fff' : '#7a5230';
    ctx.beginPath(); ctx.moveTo(7, 4); ctx.lineTo(11, -4); ctx.stroke();
    ctx.fillStyle = flash > 0 ? '#fff' : '#cfd6dd';
    ctx.beginPath(); ctx.arc(12, -6, 3.2, 0, Math.PI * 2); ctx.fill();
  } else if (def.weapon === 'dagger') {
    ctx.beginPath(); ctx.moveTo(7, 3); ctx.lineTo(11, -2); ctx.stroke();
  }
  // Knight shield
  if (unit.kind === 'knight') {
    ctx.fillStyle = flash > 0 ? '#fff' : '#cfd6dd';
    ctx.beginPath();
    ctx.moveTo(-12, -3); ctx.lineTo(-7, -3); ctx.lineTo(-7, 4); ctx.lineTo(-9.5, 8); ctx.lineTo(-12, 4);
    ctx.closePath(); ctx.fill();
  }
  // Class letter badge
  ctx.fillStyle = 'rgba(10,8,6,0.75)';
  ctx.beginPath(); ctx.arc(0, 1, 5.2, 0, Math.PI * 2); ctx.fill();
  text(ctx, CLASS_LETTER[unit.kind] || '?', 0, 1.5, 8, '#fff', 'center');
  ctx.restore();
}

function drawHpBar(ctx, unit, px, py) {
  const w = TILE - 6, frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(px + 3, py + TILE - 7, w, 5);
  ctx.fillStyle = frac > 0.5 ? '#6fce62' : frac > 0.25 ? '#f2c14e' : '#ff6b5e';
  ctx.fillRect(px + 3, py + TILE - 7, Math.round(w * frac), 5);
}

export function drawTurnStrip(ctx, battle, t) {
  ctx.fillStyle = PANEL_BG;
  ctx.fillRect(0, 0, VIEW_W, 54);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 53, VIEW_W, 1.5);
  text(ctx, 'TURN ORDER', 14, 14, 11, DIM);
  const cur = battle.current();
  const order = battle.order.filter((u) => u.alive);
  let x = 14;
  for (const u of order) {
    const isCur = cur && u.uid === cur.uid;
    const def = u.side === 'player' ? CLASSES[u.kind] : ENEMIES[u.kind];
    const r = isCur ? 15 : 11;
    ctx.fillStyle = def.color;
    ctx.beginPath(); ctx.arc(x + 14, 33, r, 0, Math.PI * 2); ctx.fill();
    if (isCur) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x + 14, 33, r + 2.5 + Math.sin(t * 4) * 0.8, 0, Math.PI * 2); ctx.stroke();
    }
    text(ctx, CLASS_LETTER[u.kind], x + 14, 34, isCur ? 14 : 11, '#14100c', 'center');
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x + 4, 48, 20, 3);
    ctx.fillStyle = u.side === 'player' ? '#57a8ff' : '#ff6b5e';
    ctx.fillRect(x + 4, 48, Math.round(20 * frac), 3);
    x += isCur ? 38 : 32;
    if (x > 620) break;
  }
  const phase = battle.over ? 'BATTLE OVER' : cur && cur.side === 'player' ? `YOUR TURN — ${cur.name}` : cur ? `ENEMY TURN — ${cur.name}` : '';
  text(ctx, phase, VIEW_W - 14, 16, 15, battle.over ? GOLD : cur && cur.side === 'player' ? '#8fd0ff' : '#ff9a8a', 'right');
  text(ctx, `Round ${battle.round} · ${objectiveText(battle.map)}`, VIEW_W - 14, 38, 12, DIM, 'right');
}

function drawLegend(ctx, x, y) {
  text(ctx, 'TERRAIN', x, y, 12, GOLD);
  const rows = [
    ['plain', 'Plain — cost 1'],
    ['forest', 'Forest — cost 2, cover −20 hit'],
    ['high', 'High Ground — +2 dmg, +10 hit'],
    ['mountain', 'Mountain — cost 3, +2 DEF'],
    ['fort', 'Fort — heals 4, +2 DEF'],
    ['water', 'Water — impassable'],
  ];
  rows.forEach(([kind, label], i) => {
    const ry = y + 14 + i * 17;
    ctx.save();
    ctx.translate(x, ry - 7);
    ctx.scale(14 / TILE, 14 / TILE);
    drawTerrainTile(ctx, kind, -GRID_X / TILE, -GRID_Y / TILE, 0);
    ctx.restore();
    text(ctx, label, x + 20, ry, 11.5, INK, 'left', '600');
  });
}

export function drawUnitCard(ctx, unit, x, y, title) {
  const def = unit.side === 'player' ? CLASSES[unit.kind] : ENEMIES[unit.kind];
  ctx.fillStyle = PANEL_BG;
  rr(ctx, x, y, 400, 118, 8); ctx.fill();
  ctx.strokeStyle = unit.side === 'player' ? '#57a8ff' : '#ff6b5e';
  ctx.lineWidth = 1.5; rr(ctx, x, y, 400, 118, 8); ctx.stroke();
  drawUnitSprite(ctx, unit, x + 34, y + 52, 1.7);
  text(ctx, title, x + 66, y + 16, 11, DIM);
  text(ctx, `${unit.name} — ${def.name}${unit.entry ? ` Lv${unit.entry.level}` : ''}${unit.boss ? ' ★ BOSS' : ''}`, x + 66, y + 36, 17, INK);
  text(ctx, `HP ${unit.hp}/${unit.maxHp}   ATK ${unit.atk}   DEF ${unit.def}   SPD ${unit.spd}   MOV ${unit.mov}`, x + 66, y + 58, 13, INK, 'left', '600');
  text(ctx, `Range ${unit.range[0]}–${unit.range[1]}   Hit ${unit.hit}%   Crit ${unit.crit}%`, x + 66, y + 78, 13, INK, 'left', '600');
  if (unit.special) {
    text(ctx, `★ ${unit.special.name} (CD ${unit.special.cooldown}) — ${unit.special.blurb}${unit.cd > 0 ? ` · ready in ${unit.cd}` : ' · READY'}`, x + 66, y + 98, 12, unit.cd > 0 ? DIM : GOLD, 'left', '600');
  }
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(x + 66, y + 106, 300, 6);
  ctx.fillStyle = frac > 0.5 ? '#6fce62' : frac > 0.25 ? '#f2c14e' : '#ff6b5e';
  ctx.fillRect(x + 66, y + 106, Math.round(300 * frac), 6);
}

export function drawForecast(ctx, attacker, defender, f, x, y, special = false) {
  ctx.fillStyle = 'rgba(16,12,8,0.96)';
  rr(ctx, x, y, 400, 150, 8); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(ctx, x, y, 400, 150, 8); ctx.stroke();
  text(ctx, special ? `★ ${attacker.special.name}` : 'ATTACK FORECAST', x + 200, y + 20, 14, GOLD, 'center');
  drawUnitSprite(ctx, attacker, x + 52, y + 66, 1.5);
  drawUnitSprite(ctx, defender, x + 348, y + 66, 1.5);
  text(ctx, attacker.name, x + 52, y + 102, 13, '#8fd0ff', 'center');
  text(ctx, defender.name, x + 348, y + 102, 13, '#ff9a8a', 'center');
  text(ctx, `${attacker.hp}/${attacker.maxHp} HP`, x + 52, y + 120, 11, DIM, 'center');
  text(ctx, `${defender.hp}/${defender.maxHp} HP`, x + 348, y + 120, 11, DIM, 'center');
  text(ctx, 'VS', x + 200, y + 62, 18, GOLD, 'center');
  text(ctx, `DMG ${f.dmg}   HIT ${f.hit}%   CRIT ${f.crit}%`, x + 200, y + 86, 15, INK, 'center');
  if (f.kills) text(ctx, '★ LETHAL BLOW', x + 200, y + 106, 13, '#ff6b5e', 'center');
  else if (f.counter) text(ctx, `Counter: DMG ${f.counter.dmg} · HIT ${f.counter.hit}%`, x + 200, y + 106, 12, '#ff9a8a', 'center', '600');
  else text(ctx, 'No counterattack', x + 200, y + 106, 12, DIM, 'center', '600');
  text(ctx, 'Click FIGHT to confirm · right-click / Esc cancels', x + 200, y + 132, 11, DIM, 'center', '600');
}

export function drawButton(ctx, b, hover = false) {
  ctx.fillStyle = b.disabled ? 'rgba(70,62,50,0.9)' : hover ? '#8a6a2c' : '#5c4a24';
  rr(ctx, b.x, b.y, b.w, b.h, 6); ctx.fill();
  ctx.strokeStyle = b.disabled ? '#6b6558' : GOLD;
  ctx.lineWidth = 1.5; rr(ctx, b.x, b.y, b.w, b.h, 6); ctx.stroke();
  text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2, b.size || 14, b.disabled ? DIM : '#fff6e0', 'center');
}

// Main battle scene. ui: { mode, reach, attackTiles, path, cursor,
// hoverUnit, forecast, buttons, log, anim, shake, floats, banner }
export function drawBattle(ctx, battle, ui, t) {
  ctx.fillStyle = '#171310';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  if (ui.shake > 0) {
    const s = ui.shake * ui.shake * 9;
    ctx.translate((Math.sin(t * 70) * s) | 0, (Math.cos(t * 63) * s * 0.7) | 0);
  }
  // Grid frame
  ctx.fillStyle = '#241d15';
  ctx.fillRect(GRID_X - 5, GRID_Y - 5, battle.w * TILE + 10, battle.h * TILE + 10);
  for (let y = 0; y < battle.h; y++) for (let x = 0; x < battle.w; x++) {
    drawTerrainTile(ctx, battle.terrain[y][x], x, y, t);
  }
  if (battle.banner) drawBannerFlag(ctx, battle.banner.x, battle.banner.y, t);
  // Highlights
  const pulse = 0.34 + Math.sin(t * 4) * 0.09;
  if (ui.attackTiles) {
    ctx.fillStyle = `rgba(255,64,40,${pulse})`;
    for (const tile of ui.attackTiles) {
      const { px, py } = tileToPx(tile.x, tile.y);
      ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
      const occ = battle.unitAt(tile.x, tile.y);
      if (occ && occ.side === 'enemy') {
        ctx.strokeStyle = '#ffb3a0';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
      }
    }
  }
  if (ui.reach) {
    ctx.fillStyle = `rgba(64,150,255,${pulse + 0.08})`;
    ctx.strokeStyle = 'rgba(150,205,255,0.55)';
    ctx.lineWidth = 1;
    for (const tile of ui.reach.values()) {
      const { px, py } = tileToPx(tile.x, tile.y);
      ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
      ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
    }
  }
  if (ui.path && ui.path.length > 1) {
    ctx.fillStyle = '#ffe27a';
    for (const p of ui.path) {
      const { px, py } = tileToPx(p.x, p.y);
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Units (sorted by y so lower rows overlap correctly)
  const animPos = ui.animPos || {};
  const sorted = [...battle.units].filter((u) => u.alive || (ui.fading && ui.fading[u.uid] !== undefined)).sort((a, b) => a.y - b.y);
  const cur = battle.current();
  for (const u of sorted) {
    const pos = animPos[u.uid] || { x: u.x, y: u.y };
    const { px, py } = tileToPx(pos.x, pos.y);
    if (cur && u.uid === cur.uid && !battle.over) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(px + TILE / 2, py + TILE - 6, 15 + Math.sin(t * 4) * 1.5, 5.5, 0, 0, Math.PI * 2); ctx.stroke();
    }
    const alpha = ui.fading && ui.fading[u.uid] !== undefined ? Math.max(0, ui.fading[u.uid]) : 1;
    const flash = ui.flash && ui.flash[u.uid] > 0 ? 1 : 0;
    drawUnitSprite(ctx, u, px + TILE / 2, py + TILE / 2 - 2, 1.14, flash, alpha);
    if (u.alive) drawHpBar(ctx, u, px, py);
    if (u.cd > 0 && u.special) text(ctx, String(u.cd), px + TILE - 6, py + 7, 10, GOLD, 'center');
  }
  // Projectiles / blasts
  if (ui.projectiles) {
    for (const p of ui.projectiles) {
      const x = p.x0 + (p.x1 - p.x0) * p.k;
      const y = p.y0 + (p.y1 - p.y0) * p.k - Math.sin(p.k * Math.PI) * 26;
      ctx.fillStyle = p.color || '#ffe27a';
      ctx.beginPath(); ctx.arc(x, y, p.r || 3.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (ui.blasts) {
    for (const b of ui.blasts) {
      const { px, py } = tileToPx(b.x, b.y);
      const r = 12 + b.k * 46;
      ctx.strokeStyle = `rgba(255,150,60,${1 - b.k})`;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = `rgba(255,200,80,${0.35 * (1 - b.k)})`;
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, r * 0.7, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Cursor
  if (ui.cursor && battle.inBounds(ui.cursor.x, ui.cursor.y)) {
    const { px, py } = tileToPx(ui.cursor.x, ui.cursor.y);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
  }
  // Floating damage numbers
  if (ui.floats) {
    for (const f of ui.floats) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - f.k);
      text(ctx, f.text, f.x, f.y - f.k * 34, f.size || 17, f.color);
      ctx.restore();
    }
  }
  ctx.restore();

  drawTurnStrip(ctx, battle, t);

  // Right panel
  const px = PANEL_X;
  text(ctx, battle.map.name.toUpperCase(), px, 76, 15, GOLD);
  text(ctx, battle.map.intro, px, 96, 12, DIM, 'left', '600');
  const focus = ui.hoverUnit || cur;
  if (focus) drawUnitCard(ctx, focus, px, 108, ui.hoverUnit ? 'INSPECTING' : focus.side === 'player' ? 'NOW ACTING — YOUR UNIT' : 'NOW ACTING — ENEMY');
  if (ui.forecast) drawForecast(ctx, ui.forecast.attacker, ui.forecast.defender, ui.forecast.f, px, 236, ui.forecast.special);
  else drawLegend(ctx, px + 4, 246);
  for (const b of ui.buttons || []) drawButton(ctx, b, ui.hoverButton === b.id);

  // Bottom strip: phase banner + log + help
  ctx.fillStyle = PANEL_BG;
  ctx.fillRect(0, 486, VIEW_W, VIEW_H - 486);
  ctx.fillStyle = GOLD; ctx.fillRect(0, 486, VIEW_W, 1.5);
  const banner = ui.bannerText || (battle.over ? battle.endReason : cur ? (cur.side === 'player' ? `▶ ${cur.name} to act — click a blue tile to move` : `▶ ${cur.name} is moving…`) : '');
  text(ctx, banner, 14, 504, 15, INK);
  const log = (ui.log || []).slice(-3);
  log.forEach((line, i) => text(ctx, line, 14, 528 + i * 18, 12, DIM, 'left', '600'));
  text(ctx, 'Mouse: move / attack · Arrows + Enter: keyboard · S: special · Space: wait · M: mute', VIEW_W - 14, 586, 11.5, DIM, 'right', '600');
  text(ctx, `Kills ${battle.kills} · Losses ${battle.losses} · Score ${battle.score()}`, VIEW_W - 14, 504, 13, GOLD, 'right');
}

export function drawTitle(ctx, ui, t) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#2a1f14'); g.addColorStop(0.55, '#3d2c1a'); g.addColorStop(1, '#171310');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Mini battlefield backdrop
  for (let y = 0; y < 6; y++) for (let x = 0; x < 16; x++) {
    const kinds = ['plain', 'forest', 'plain', 'high', 'plain', 'water'];
    ctx.save(); ctx.globalAlpha = 0.5;
    ctx.translate(120 + x * 46 - GRID_X, 330 + y * 40 - GRID_Y);
    ctx.scale(46 / TILE, 40 / TILE);
    drawTerrainTile(ctx, kinds[(x * 7 + y * 3) % kinds.length], 0, 0, t);
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(10,8,6,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, 'ASHEN BANNER', VIEW_W / 2, 92, 58, GOLD, 'center');
  text(ctx, '5 Classes · 6 Maps · Terrain & Initiative Turns', VIEW_W / 2, 138, 19, INK, 'center', '600');
  text(ctx, 'Lead five heroes against the ashen host. Every unit acts in speed order;', VIEW_W / 2, 172, 14, DIM, 'center', '600');
  text(ctx, 'forest cover, high ground and fort walls decide who holds the banner.', VIEW_W / 2, 192, 14, DIM, 'center', '600');
  // Hero parade
  const heroes = ['knight', 'archer', 'mage', 'cleric', 'scout'];
  heroes.forEach((kind, i) => {
    const fake = { side: 'player', kind, hp: CLASSES[kind].hp, maxHp: CLASSES[kind].hp, cd: 0, special: CLASSES[kind].special, alive: true };
    drawUnitSprite(ctx, fake, 300 + i * 90, 262 + Math.sin(t * 2 + i) * 3, 2.1);
    text(ctx, CLASSES[kind].name, 300 + i * 90, 292, 12, INK, 'center', '600');
  });
  for (const b of ui.buttons || []) drawButton(ctx, b, ui.hoverButton === b.id);
  text(ctx, `Difficulty: ${ui.difficulty === 'hard' ? 'HARD' : 'NORMAL'} — click to toggle`, VIEW_W / 2, 452, 13, DIM, 'center', '600');
  text(ctx, 'Seeded battles: add ?seed=N to replay a fight · Progress saves in your browser', VIEW_W / 2, 570, 12, DIM, 'center', '600');
}

export function drawCamp(ctx, campaign, ui, t) {
  ctx.fillStyle = '#1c1712'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#241d15'; ctx.fillRect(0, 0, VIEW_W, 64);
  ctx.fillStyle = GOLD; ctx.fillRect(0, 63, VIEW_W, 1.5);
  text(ctx, '⛺ BANNER CAMP', 20, 26, 24, GOLD);
  text(ctx, `Campaign score ${campaign.totalScore} · Difficulty ${campaign.difficulty.toUpperCase()} · The party rests: all healed`, 20, 50, 13, DIM, 'left', '600');
  // Roster cards
  campaign.roster.forEach((r, i) => {
    const x = 20 + i * 184, y = 82;
    const def = CLASSES[r.id];
    ctx.fillStyle = PANEL_BG; rr(ctx, x, y, 172, 190, 8); ctx.fill();
    ctx.strokeStyle = def.color; ctx.lineWidth = 1.5; rr(ctx, x, y, 172, 190, 8); ctx.stroke();
    const fake = { side: 'player', kind: r.id, hp: r.hp, maxHp: def.hp, cd: 0, special: def.special, alive: true };
    drawUnitSprite(ctx, fake, x + 86, y + 52, 2.2);
    text(ctx, `${r.name}`, x + 86, y + 96, 16, INK, 'center');
    text(ctx, `${def.name} · Lv ${r.level}`, x + 86, y + 116, 12, def.color, 'center', '600');
    text(ctx, `HP ${r.hp} · XP ${r.xp}/100`, x + 86, y + 136, 12, DIM, 'center', '600');
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x + 16, y + 148, 140, 6);
    ctx.fillStyle = GOLD;
    ctx.fillRect(x + 16, y + 148, Math.round(140 * r.xp / 100), 6);
    text(ctx, `★ ${def.special.name}`, x + 86, y + 168, 11.5, GOLD, 'center', '600');
  });
  // Map list
  text(ctx, 'CHOOSE THE NEXT BATTLE', 20, 302, 16, GOLD);
  MAPS.forEach((m, i) => {
    const y = 322 + i * 34;
    const done = i < campaign.mapIdx;
    const next = i === campaign.mapIdx;
    ctx.fillStyle = next ? 'rgba(92,74,36,0.9)' : 'rgba(36,29,21,0.9)';
    rr(ctx, 20, y, 620, 30, 6); ctx.fill();
    if (next) { ctx.strokeStyle = GOLD; ctx.lineWidth = 1.5; rr(ctx, 20, y, 620, 30, 6); ctx.stroke(); }
    text(ctx, `${done ? '✓ ' : next ? '▶ ' : '· '}${m.name} — ${objectiveText(m)}`, 34, y + 15, 13.5, done ? DIM : INK, 'left', '600');
    text(ctx, `${m.enemies.length} foes`, 626, y + 15, 12, DIM, 'right', '600');
  });
  for (const b of ui.buttons || []) drawButton(ctx, b, ui.hoverButton === b.id);
  text(ctx, 'Win battles to gain XP and levels. Fallen heroes return at half HP after camp.', 20, 548, 12.5, DIM, 'left', '600');
}

export function drawEnd(ctx, battle, campaign, ui, t) {
  drawBattle(ctx, battle, { ...ui, buttons: [], log: ui.log || [] }, t);
  ctx.fillStyle = 'rgba(8,6,4,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const cx = VIEW_W / 2;
  ctx.fillStyle = PANEL_BG;
  rr(ctx, cx - 260, 120, 520, 330, 12); ctx.fill();
  ctx.strokeStyle = battle.victory ? GOLD : '#ff6b5e'; ctx.lineWidth = 2.5;
  rr(ctx, cx - 260, 120, 520, 330, 12); ctx.stroke();
  text(ctx, battle.victory ? '★ VICTORY ★' : 'DEFEAT', cx, 168, 42, battle.victory ? GOLD : '#ff6b5e', 'center');
  text(ctx, battle.endReason, cx, 204, 15, INK, 'center', '600');
  text(ctx, battle.map.name, cx, 230, 14, DIM, 'center', '600');
  const rows = [
    ['Rounds taken', String(battle.round)],
    ['Enemies defeated', String(battle.kills)],
    ['Heroes fallen', String(battle.losses)],
    ['Battle score', String(battle.score())],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, cx - 180, 268 + i * 28, 15, DIM, 'left', '600');
    text(ctx, v, cx + 180, 268 + i * 28, 15, INK, 'right');
  });
  if (battle.victory) {
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(cx + 180, 392, 26, 0, Math.PI * 2); ctx.fill();
    text(ctx, battle.rank(), cx + 180, 393, 30, '#14100c', 'center');
    text(ctx, 'RANK', cx - 180, 392, 15, DIM, 'left', '600');
  }
  for (const b of ui.buttons || []) drawButton(ctx, b, ui.hoverButton === b.id);
}
