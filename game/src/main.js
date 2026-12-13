// Ashen Banner — game shell: screens (title, camp, battle, end),
// mouse + keyboard tactics input, the animation queue that plays sim
// events, localStorage campaign saves, and ?shot= screenshot staging
// that drives the real engine into each photographed moment.

import { Battle, freshCampaign, serializeCampaign, deserializeCampaign, healRosterAtCamp, bannerPolicyAct, statsOf } from './sim.js';
import { MAPS, generateSkirmish } from './data.js';
import { seedFromSearch } from './random.js';
import { drawBattle, drawTitle, drawCamp, drawEnd, VIEW_W, VIEW_H, pxToTile, tileToPx, TILE } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const SAVE_KEY = 'ashen-banner-save-v1';
const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = seedFromSearch(location.search);
const shot = params.get('shot');

const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const app = {
  screen: 'title',
  difficulty: 'normal',
  campaign: null,
  battle: null,
  battleSeed: seed,
  mode: 'move', // move | action | target | forecast | healTarget | busy
  reach: null,
  attackTiles: null,
  path: null,
  cursor: { x: 1, y: 5 },
  hoverUnit: null,
  hoverButton: null,
  forecast: null,
  pendingSpecial: false,
  hasMoved: false,
  log: [],
  anims: [],
  animPos: {},
  floats: [],
  flash: {},
  fading: {},
  projectiles: [],
  blasts: [],
  shake: 0,
  buttons: [],
  mouse: { x: 0, y: 0 },
  bannerText: '',
  frozen: false,
  aiTimer: 0,
  campaignDone: false,
};

function announce(s) { if (statusEl) statusEl.textContent = s; }
function log(s) { app.log.push(s); if (app.log.length > 30) app.log.shift(); }

function saveCampaign() {
  if (!app.campaign) return;
  try { localStorage.setItem(SAVE_KEY, serializeCampaign(app.campaign)); } catch { /* private mode */ }
}
function loadCampaign() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? deserializeCampaign(raw) : null;
  } catch { return null; }
}

function startCampaign() {
  app.campaign = freshCampaign(app.difficulty);
  saveCampaign();
  app.screen = 'camp';
  app.campaignDone = false;
}

function startBattle(map, battleSeed) {
  app.battleSeed = battleSeed;
  app.battle = new Battle(map, app.campaign.roster, { seed: battleSeed, difficulty: app.campaign.difficulty });
  app.screen = 'battle';
  app.log = [`${map.name}: ${map.intro}`];
  app.hasMoved = false;
  app.pendingSpecial = false;
  app.forecast = null;
  app.anims = [];
  app.floats = [];
  app.fading = {};
  beginPlayerTurn();
  announce(`${map.name}. ${map.intro}`);
}

function currentUnit() { return app.battle ? app.battle.current() : null; }

function refreshHighlights() {
  const b = app.battle, u = currentUnit();
  app.reach = null; app.attackTiles = null; app.path = null;
  if (!b || !u || u.side !== 'player' || app.mode === 'busy' || b.over) return;
  if (app.mode === 'move') {
    app.reach = b.reachable(u, u._bonusMov || 0);
    const atk = new Map();
    for (const dest of app.reach.values()) {
      for (const t of b.attackTilesFrom(u, dest)) atk.set(t.x + ',' + t.y, t);
    }
    app.attackTiles = [...atk.values()];
  } else if (app.mode === 'target') {
    app.attackTiles = b.attackTilesFrom(u, u);
  }
}

function beginPlayerTurn() {
  const b = app.battle;
  if (!b || b.over) return;
  const u = currentUnit();
  app.mode = 'move';
  app.hasMoved = false;
  app.pendingSpecial = false;
  app.forecast = null;
  if (u && u.side === 'player') {
    playEvents(b.beginActivation());
    app.cursor = { x: u.x, y: u.y };
    app.bannerText = `▶ ${u.name} to act — click a blue tile to move`;
    sfx('turn');
  }
  refreshHighlights();
}

function endCurrentActivation() {
  const b = app.battle;
  app.forecast = null;
  app.pendingSpecial = false;
  const evs = b.endActivation();
  playEvents(evs);
  if (b.over) { finishBattle(); return; }
  const u = currentUnit();
  if (u && u.side === 'enemy') {
    app.mode = 'busy';
    app.aiTimer = 0.55;
    app.bannerText = `▶ ${u.name} is moving…`;
    refreshHighlights();
  } else {
    beginPlayerTurn();
  }
}

function finishBattle() {
  const b = app.battle;
  app.mode = 'busy';
  app.bannerText = b.endReason;
  sfx(b.victory ? 'fanfare' : 'defeat');
  announce(b.endReason);
  if (b.victory) {
    app.campaign.totalScore += b.score();
    if (b.map.id === 'skirmish') app.campaign.skirmishWins++;
    else if (b.map.id === MAPS[app.campaign.mapIdx]?.id) {
      app.campaign.mapIdx++;
      if (app.campaign.mapIdx >= MAPS.length) app.campaignDone = true;
    }
  }
  saveCampaign();
  setTimeout(() => { if (app.screen === 'battle') app.screen = 'end'; }, reducedMotion ? 60 : 1400);
}

// ---- Animation playback ---------------------------------------------
function unitPx(u) {
  const { px, py } = tileToPx(u.x, u.y);
  return { x: px + TILE / 2, y: py + TILE / 2 };
}
function unitByUid(uid) { return app.battle.units.find((u) => u.uid === uid); }

function playEvents(events) {
  for (const ev of events) app.anims.push({ ev, k: 0, dur: animDur(ev) });
}
function animDur(ev) {
  if (reducedMotion) return 0.01;
  switch (ev.type) {
    case 'move': return Math.max(0.25, ev.path.length * 0.13);
    case 'hit': return ev.blast ? 0.3 : 0.42;
    case 'miss': return 0.3;
    case 'blast': return 0.45;
    case 'death': return 0.55;
    case 'heal': return 0.4;
    case 'levelup': return 0.5;
    default: return 0.05;
  }
}

function stepAnims(dt) {
  if (!app.anims.length) return;
  const a = app.anims[0];
  const ev = a.ev;
  if (a.k === 0) startAnim(ev);
  a.k += dt / a.dur;
  updateAnim(ev, Math.min(1, a.k));
  if (a.k >= 1) {
    endAnim(ev);
    app.anims.shift();
  }
}

function startAnim(ev) {
  const b = app.battle;
  if (ev.type === 'move') {
    const u = unitByUid(ev.unit);
    if (u) app.animPos[u.uid] = { x: ev.path[0].x, y: ev.path[0].y };
  } else if (ev.type === 'hit') {
    const atk = unitByUid(ev.attacker), def = unitByUid(ev.defender);
    if (atk && def) {
      const ranged = atk.range[1] > 1 || ev.blast;
      if (ranged) {
        const p0 = unitPx(atk), p1 = unitPx(def);
        app.projectiles.push({ x0: p0.x, y0: p0.y - 8, x1: p1.x, y1: p1.y - 8, k: 0, color: atk.kind === 'mage' || atk.kind === 'hexer' ? '#c9a6ff' : '#ffe27a' });
      } else {
        app.animPos[atk.uid] = { x: atk.x + (def.x - atk.x) * 0.45, y: atk.y + (def.y - atk.y) * 0.45 };
      }
      sfx(ev.crit ? 'crit' : atk.range[1] > 1 ? 'bow' : 'hit');
      if (ev.crit) app.shake = 1;
    }
  } else if (ev.type === 'miss') {
    sfx('miss');
  } else if (ev.type === 'blast') {
    app.blasts.push({ x: ev.x, y: ev.y, k: 0 });
    sfx('blast');
    app.shake = Math.max(app.shake, 0.7);
  } else if (ev.type === 'heal') {
    sfx('heal');
  } else if (ev.type === 'death') {
    app.fading[ev.unit] = 1;
    sfx('death');
  } else if (ev.type === 'levelup') {
    sfx('levelup');
  } else if (ev.type === 'dash') {
    sfx('select');
  } else if (ev.type === 'round') {
    log(`— Round ${ev.round} —`);
  }
}

function updateAnim(ev, k) {
  if (ev.type === 'move') {
    const u = unitByUid(ev.unit);
    if (!u) return;
    const path = ev.path;
    const seg = Math.min(path.length - 1, Math.floor(k * (path.length - 1)));
    const frac = path.length > 1 ? k * (path.length - 1) - seg : 0;
    const a = path[seg], c = path[Math.min(path.length - 1, seg + 1)];
    app.animPos[u.uid] = { x: a.x + (c.x - a.x) * frac, y: a.y + (c.y - a.y) * frac };
    if (Math.floor(k * path.length * 3) !== updateAnim._s) { updateAnim._s = Math.floor(k * path.length * 3); sfx('step'); }
  } else if (ev.type === 'hit') {
    const def = unitByUid(ev.defender);
    if (def && k > 0.45) app.flash[def.uid] = 1;
    for (const p of app.projectiles) p.k = Math.min(1, k * 1.6);
  } else if (ev.type === 'blast') {
    for (const bl of app.blasts) bl.k = k;
  } else if (ev.type === 'death') {
    app.fading[ev.unit] = 1 - k;
  }
}

function endAnim(ev) {
  const b = app.battle;
  if (ev.type === 'move') {
    const u = unitByUid(ev.unit);
    if (u) delete app.animPos[u.uid];
  } else if (ev.type === 'hit') {
    const atk = unitByUid(ev.attacker), def = unitByUid(ev.defender);
    if (atk) delete app.animPos[atk.uid];
    app.projectiles = [];
    if (def) {
      const p = unitPx(def);
      app.floats.push({ x: p.x, y: p.y - 18, k: 0, text: ev.crit ? `-${ev.dmg} CRIT!` : `-${ev.dmg}`, color: ev.crit ? '#ffe27a' : '#ff8a7a', size: ev.crit ? 21 : 17 });
      log(`${atk ? atk.name : '?'} hits ${def.name} for ${ev.dmg}${ev.crit ? ' (CRIT)' : ''}${ev.counter ? ' (counter)' : ''}.`);
    }
    app.flash = {};
  } else if (ev.type === 'miss') {
    const def = unitByUid(ev.defender);
    if (def) {
      const p = unitPx(def);
      app.floats.push({ x: p.x, y: p.y - 18, k: 0, text: 'MISS', color: '#cfd6dd', size: 15 });
      log(`${unitByUid(ev.attacker)?.name || '?'} misses ${def.name}.`);
    }
  } else if (ev.type === 'blast') {
    app.blasts = [];
  } else if (ev.type === 'heal') {
    const def = unitByUid(ev.defender);
    if (def) {
      const p = unitPx(def);
      app.floats.push({ x: p.x, y: p.y - 18, k: 0, text: `+${ev.dmg}`, color: '#8ff29a', size: 17 });
      log(ev.fort ? `${def.name} recovers ${ev.dmg} HP on the fort.` : `${def.name} is healed for ${ev.dmg}.`);
    }
  } else if (ev.type === 'death') {
    const u = unitByUid(ev.unit);
    delete app.fading[ev.unit];
    if (u) log(`${u.name} has fallen!`);
  } else if (ev.type === 'levelup') {
    const u = unitByUid(ev.unit);
    if (u) {
      const p = unitPx(u);
      app.floats.push({ x: p.x, y: p.y - 22, k: 0, text: `LEVEL ${ev.level}!`, color: '#f2c14e', size: 18 });
      log(`${u.name} reaches level ${ev.level}!`);
    }
  } else if (ev.type === 'dash') {
    const u = unitByUid(ev.unit);
    if (u) log(`${u.name} dashes (+3 move)!`);
  }
  if (b && b.over && app.screen === 'battle' && app.mode !== 'busy') finishBattle();
}

// ---- Player actions ---------------------------------------------------
function tryMove(tile) {
  const b = app.battle, u = currentUnit();
  if (!u || u.side !== 'player' || app.mode !== 'move') return;
  const dest = app.reach && app.reach.get(tile.x + ',' + tile.y);
  if (!dest) return;
  const evs = b.moveUnit(u, dest);
  if (!evs) return;
  playEvents(evs);
  app.hasMoved = true;
  if (b.over) { finishBattle(); return; }
  app.mode = 'action';
  app.bannerText = `${u.name}: choose an action`;
  refreshHighlights();
}

function openTargeting(special) {
  const b = app.battle, u = currentUnit();
  if (!u) return;
  if (special && u.special && u.special.id === 'heal') {
    app.mode = 'healTarget';
    app.bannerText = `${u.name}: click a wounded ally within 3 tiles`;
    return;
  }
  if (special && u.special && u.special.id === 'dash') {
    if (u.cd > 0) return;
    u._bonusMov = 3;
    u.cd = u.special.cooldown;
    playEvents([{ type: 'dash', unit: u.uid }]);
    if (!app.hasMoved) { app.mode = 'move'; refreshHighlights(); }
    app.bannerText = `${u.name} dashes — move up to ${u.mov + 3} tiles`;
    return;
  }
  app.pendingSpecial = special;
  app.mode = 'target';
  app.bannerText = special ? `${u.name}: pick a target for ${u.special.name}` : `${u.name}: pick a target in the red tiles`;
  refreshHighlights();
}

function pickTarget(tile) {
  const b = app.battle, u = currentUnit();
  if (!u) return;
  if (app.mode === 'healTarget') {
    const ally = b.unitAt(tile.x, tile.y);
    if (ally && ally.side === 'player' && ally.hp < ally.maxHp) {
      playEvents(b.healUnit(u, ally));
      endCurrentActivation();
    }
    return;
  }
  if (app.mode !== 'target') return;
  const target = b.unitAt(tile.x, tile.y);
  if (!target || target.side !== 'enemy' || !b.inRangeBand(u, target)) return;
  const f = b.forecast(u, target, { power: app.pendingSpecial && u.special && u.special.id === 'power' });
  if (app.pendingSpecial && u.special && u.special.id === 'volley') f.dmg = Math.max(1, Math.round(f.dmg * 0.7)) * 2;
  if (app.pendingSpecial && u.special && u.special.id === 'fireball') { f.dmg = 6; f.counter = null; f.kills = f.dmg >= target.hp; }
  app.forecast = { attacker: u, defender: target, f, special: app.pendingSpecial };
  app.mode = 'forecast';
  sfx('select');
}

function confirmAttack() {
  const b = app.battle, u = currentUnit();
  if (!app.forecast || !u) return;
  const { defender, special } = app.forecast;
  app.forecast = null;
  playEvents(b.attack(u, defender, { special }));
  endCurrentActivation();
}

function cancelToAction() {
  app.forecast = null;
  app.pendingSpecial = false;
  app.mode = app.hasMoved ? 'action' : 'move';
  const u = currentUnit();
  if (u) app.bannerText = app.hasMoved ? `${u.name}: choose an action` : `▶ ${u.name} to act — click a blue tile to move`;
  refreshHighlights();
}

// ---- Buttons ------------------------------------------------------------
function battleButtons() {
  const u = currentUnit();
  const btns = [];
  if (app.screen !== 'battle' || !u || u.side !== 'player' || app.mode === 'busy' || app.battle.over) return btns;
  const y = 404;
  if (app.mode === 'forecast') {
    btns.push({ id: 'fight', label: '⚔ FIGHT!', x: 546, y, w: 194, h: 38, size: 16 });
    btns.push({ id: 'cancel', label: 'Cancel', x: 752, y, w: 194, h: 38 });
    return btns;
  }
  const targets = app.battle.targetsFrom(u, u);
  btns.push({ id: 'attack', label: '⚔ Attack', x: 546, y, w: 126, h: 38, disabled: targets.length === 0 });
  const sp = u.special;
  btns.push({ id: 'special', label: sp ? `★ ${sp.name}${u.cd > 0 ? ` (${u.cd})` : ''}` : '★ —', x: 680, y, w: 150, h: 38, size: 12.5, disabled: !sp || u.cd > 0 || (sp.id !== 'dash' && sp.id !== 'heal' && targets.length === 0) });
  btns.push({ id: 'wait', label: 'Wait', x: 838, y, w: 108, h: 38 });
  if (app.mode === 'target' || app.mode === 'healTarget') {
    btns.push({ id: 'cancel', label: 'Cancel', x: 546, y: y + 46, w: 194, h: 34 });
  }
  return btns;
}

function titleButtons() {
  const btns = [
    { id: 'new', label: '▶ NEW CAMPAIGN', x: 350, y: 322, w: 260, h: 44, size: 17 },
  ];
  if (loadCampaign()) btns.push({ id: 'continue', label: '↻ CONTINUE', x: 350, y: 376, w: 260, h: 40 });
  btns.push({ id: 'difficulty', label: `Difficulty: ${app.difficulty === 'hard' ? 'HARD' : 'NORMAL'}`, x: 380, y: 462, w: 200, h: 34, size: 13 });
  return btns;
}

function campButtons() {
  const btns = [];
  const done = app.campaign.mapIdx >= MAPS.length;
  btns.push({ id: 'fight', label: done ? '★ CAMPAIGN COMPLETE — SKIRMISH' : `⚔ FIGHT: ${MAPS[app.campaign.mapIdx].name}`, x: 660, y: 322, w: 280, h: 44, size: 13.5 });
  btns.push({ id: 'skirmish', label: '🎲 Seeded Skirmish', x: 660, y: 376, w: 280, h: 38 });
  btns.push({ id: 'title', label: 'Title', x: 660, y: 424, w: 130, h: 34, size: 13 });
  btns.push({ id: 'difficulty', label: app.campaign.difficulty === 'hard' ? 'HARD' : 'NORMAL', x: 810, y: 424, w: 130, h: 34, size: 13 });
  return btns;
}

function endButtons() {
  return [{ id: 'camp', label: app.battle.victory ? '▶ To Camp' : '↻ Back to Camp', x: 380, y: 470, w: 200, h: 42, size: 16 }];
}

function currentButtons() {
  if (app.screen === 'title') return titleButtons();
  if (app.screen === 'camp') return campButtons();
  if (app.screen === 'battle') return battleButtons();
  if (app.screen === 'end') return endButtons();
  return [];
}

function pressButton(id) {
  sfx('select');
  if (app.screen === 'title') {
    if (id === 'new') startCampaign();
    else if (id === 'continue') {
      app.campaign = loadCampaign();
      app.difficulty = app.campaign.difficulty;
      app.screen = 'camp';
    } else if (id === 'difficulty') {
      app.difficulty = app.difficulty === 'hard' ? 'normal' : 'hard';
    }
    return;
  }
  if (app.screen === 'camp') {
    if (id === 'fight') {
      healRosterAtCamp(app.campaign);
      const idx = Math.min(app.campaign.mapIdx, MAPS.length - 1);
      startBattle(app.campaign.mapIdx >= MAPS.length ? generateSkirmish(seed + app.campaign.skirmishWins * 7) : MAPS[idx], seed + idx * 131);
    } else if (id === 'skirmish') {
      healRosterAtCamp(app.campaign);
      startBattle(generateSkirmish(seed + app.campaign.skirmishWins * 7 + app.campaign.mapIdx * 13), seed + 999);
    } else if (id === 'title') app.screen = 'title';
    else if (id === 'difficulty') {
      app.campaign.difficulty = app.campaign.difficulty === 'hard' ? 'normal' : 'hard';
      saveCampaign();
    }
    return;
  }
  if (app.screen === 'end') {
    if (id === 'camp') { healRosterAtCamp(app.campaign); saveCampaign(); app.screen = 'camp'; }
    return;
  }
  if (app.screen === 'battle') {
    if (id === 'attack') openTargeting(false);
    else if (id === 'special') openTargeting(true);
    else if (id === 'wait') endCurrentActivation();
    else if (id === 'fight') confirmAttack();
    else if (id === 'cancel') cancelToAction();
  }
}

// ---- Input ---------------------------------------------------------------
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * VIEW_W / r.width, y: (e.clientY - r.top) * VIEW_H / r.height };
}

canvas.addEventListener('mousemove', (e) => {
  const p = canvasPos(e);
  app.mouse = p;
  app.hoverButton = null;
  for (const b of currentButtons()) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) app.hoverButton = b.id;
  }
  if (app.screen === 'battle' && app.battle) {
    const tile = pxToTile(p.x, p.y);
    if (app.battle.inBounds(tile.x, tile.y)) {
      app.cursor = tile;
      app.hoverUnit = app.battle.unitAt(tile.x, tile.y);
      if (app.mode === 'move' && app.reach) {
        const dest = app.reach.get(tile.x + ',' + tile.y);
        app.path = dest ? dest.path : null;
      }
    } else app.hoverUnit = null;
  }
});

canvas.addEventListener('click', (e) => {
  canvas.focus();
  const p = canvasPos(e);
  for (const b of currentButtons()) {
    if (!b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { pressButton(b.id); return; }
  }
  if (app.screen !== 'battle' || app.mode === 'busy' || app.anims.length) return;
  const tile = pxToTile(p.x, p.y);
  if (!app.battle.inBounds(tile.x, tile.y)) return;
  const u = currentUnit();
  if (!u || u.side !== 'player') return;
  if (app.mode === 'move') {
    const clicked = app.battle.unitAt(tile.x, tile.y);
    if (clicked && clicked.side === 'enemy') {
      // Clicking a foe in range from here attacks without moving.
      if (app.battle.inRangeBand(u, clicked)) { app.hasMoved = true; app.mode = 'action'; openTargeting(false); pickTarget(tile); }
      return;
    }
    tryMove(tile);
  } else if (app.mode === 'target' || app.mode === 'healTarget') {
    pickTarget(tile);
  } else if (app.mode === 'action') {
    const clicked = app.battle.unitAt(tile.x, tile.y);
    if (clicked && clicked.side === 'enemy' && app.battle.inRangeBand(u, clicked)) { openTargeting(false); pickTarget(tile); }
  }
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (app.screen === 'battle' && (app.mode === 'forecast' || app.mode === 'target' || app.mode === 'healTarget')) cancelToAction();
});

canvas.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'm') { setMuted(!isMuted()); return; }
  if (app.screen === 'title' && (k === 'enter' || k === ' ')) { pressButton('new'); return; }
  if (app.screen === 'end' && (k === 'enter' || k === ' ')) { pressButton('camp'); return; }
  if (app.screen !== 'battle' || !app.battle) return;
  const c = { ...app.cursor };
  if (k === 'arrowleft') c.x--; else if (k === 'arrowright') c.x++;
  else if (k === 'arrowup') c.y--; else if (k === 'arrowdown') c.y++;
  else if (k === 'enter') {
    if (app.mode === 'forecast') confirmAttack();
    else if (app.mode === 'move') tryMove(c);
    else if (app.mode === 'target' || app.mode === 'healTarget') pickTarget(c);
    return;
  } else if (k === 'escape') { cancelToAction(); return; }
  else if (k === ' ') { if (app.mode !== 'busy') endCurrentActivation(); e.preventDefault(); return; }
  else if (k === 's') { if (app.mode === 'move' || app.mode === 'action') openTargeting(true); return; }
  else if (k === 'a') { if (app.mode === 'move' || app.mode === 'action') openTargeting(false); return; }
  else return;
  if (app.battle.inBounds(c.x, c.y)) {
    app.cursor = c;
    app.hoverUnit = app.battle.unitAt(c.x, c.y);
    if (app.mode === 'move' && app.reach) {
      const dest = app.reach.get(c.x + ',' + c.y);
      app.path = dest ? dest.path : null;
    }
  }
  e.preventDefault();
});

// ---- Screenshot staging ---------------------------------------------------
function stageShot(name) {
  app.campaign = freshCampaign('normal');
  app.frozen = true;
  if (name === 'camp') {
    // Mid-campaign camp: two heroes levelled, map 3 next.
    app.campaign.mapIdx = 2;
    app.campaign.totalScore = 1740;
    app.campaign.roster[0].level = 3; app.campaign.roster[0].xp = 40;
    app.campaign.roster[1].level = 2; app.campaign.roster[1].xp = 65;
    app.campaign.roster[2].level = 2; app.campaign.roster[2].xp = 20;
    for (const r of app.campaign.roster) r.hp = statsOf(r).hp;
    app.screen = 'camp';
    return;
  }
  if (name === 'victory') {
    startBattle(MAPS[0], seed);
    let guard = 0;
    while (!app.battle.over && guard++ < 2000) {
      const u = app.battle.current();
      if (!u) break;
      if (u.side === 'player') bannerPolicyAct(app.battle, u);
      else app.battle.aiAct(u);
    }
    app.anims = []; app.fading = {}; app.floats = [];
    app.bannerText = app.battle.endReason;
    app.screen = 'end';
    app.campaign.totalScore += app.battle.score();
    app.campaign.mapIdx = 1;
    return;
  }
  // cover + forecast: stage a mid-battle moment on map 2.
  startBattle(MAPS[1], seed);
  const b = app.battle;
  // Advance one round with the real policy/AI so the frame is lived-in
  // but the party is still spread across the pines.
  let guard = 0;
  while (b.round < 2 && !b.over && guard++ < 200) {
    const u = b.current();
    if (!u) break;
    if (u.side === 'player') bannerPolicyAct(b, u);
    else b.aiAct(u);
  }
  app.anims = []; app.fading = {}; app.floats = []; app.flash = {};
  // Hand the turn to the Archer: her 2-3 range band draws the most
  // readable red ring over the blue move tiles.
  const actor = b.units.find((u) => u.kind === 'archer' && u.alive)
    || b.units.find((u) => u.kind === 'scout' && u.alive)
    || b.units.find((u) => u.side === 'player' && u.alive);
  actor.cd = 0;
  b.order = [actor, ...b.units.filter((u) => u.alive && u !== actor).sort((x, y) => y.spd - x.spd)];
  b.orderIdx = 0;
  app.mode = 'move';
  app.hasMoved = false;
  app.cursor = { x: actor.x, y: actor.y };
  refreshHighlights();
  // Path preview toward the nearest foe.
  const foes = b.units.filter((u) => u.side === 'enemy' && u.alive);
  if (foes.length && app.reach) {
    let bestDest = null;
    for (const dest of app.reach.values()) {
      const d = Math.min(...foes.map((f) => Math.abs(f.x - dest.x) + Math.abs(f.y - dest.y)));
      if (!bestDest || d < bestDest.d) bestDest = { dest, d };
    }
    if (bestDest) { app.path = bestDest.dest.path; app.cursor = { x: bestDest.dest.x, y: bestDest.dest.y }; }
  }
  app.bannerText = `▶ ${actor.name} to act — click a blue tile to move`;
  app.log = [`${MAPS[1].name}: ${MAPS[1].intro}`, 'Bram holds the pines.', 'Sella lines up a volley.'];
  if (name === 'forecast') {
    // Move the Knight next to a foe and open the forecast panel.
    const knight = b.units.find((u) => u.kind === 'knight' && u.alive) || actor;
    const foe = foes[0];
    if (foe) {
      const spots = [[foe.x - 1, foe.y], [foe.x + 1, foe.y], [foe.x, foe.y - 1], [foe.x, foe.y + 1]]
        .filter(([x, y]) => b.inBounds(x, y) && !b.unitAt(x, y) && Number.isFinite(b.terrainAt(x, y).cost));
      if (spots.length) { knight.x = spots[0][0]; knight.y = spots[0][1]; }
      b.order = [knight, ...b.units.filter((u) => u.alive && u !== knight).sort((x, y) => y.spd - x.spd)];
      b.orderIdx = 0;
      app.hasMoved = true;
      app.mode = 'target';
      refreshHighlights();
      pickTarget({ x: foe.x, y: foe.y });
      app.bannerText = `${knight.name} sizes up the ${foe.name}…`;
      app.cursor = { x: foe.x, y: foe.y };
    }
  }
  app.screen = 'battle';
}

// ---- Frame loop -------------------------------------------------------------
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  const t = now / 1000;
  if (!app.frozen) {
    stepAnims(dt);
    for (const f of app.floats) f.k += dt * 1.4;
    app.floats = app.floats.filter((f) => f.k < 1);
    if (app.shake > 0) app.shake = Math.max(0, app.shake - dt * 2.4);
    if (app.screen === 'battle' && app.battle && !app.battle.over && app.anims.length === 0) {
      const u = currentUnit();
      if (u && u.side === 'enemy') {
        app.aiTimer -= dt;
        if (app.aiTimer <= 0) {
          playEvents(app.battle.aiAct(u));
          if (app.battle.over) finishBattle();
          else {
            const next = currentUnit();
            if (next && next.side === 'enemy') { app.aiTimer = 0.45; app.bannerText = `▶ ${next.name} is moving…`; }
            else beginPlayerTurn();
          }
        }
      }
    }
  }
  app.buttons = currentButtons();
  const ui = {
    mode: app.mode, reach: app.reach, attackTiles: app.attackTiles, path: app.path,
    cursor: app.cursor, hoverUnit: app.hoverUnit, forecast: app.forecast,
    buttons: app.buttons, hoverButton: app.hoverButton, log: app.log,
    animPos: app.animPos, floats: app.floats, flash: app.flash, fading: app.fading,
    projectiles: app.projectiles, blasts: app.blasts, shake: app.shake,
    bannerText: app.bannerText, difficulty: app.difficulty,
  };
  if (app.screen === 'title') drawTitle(ctx, ui, t);
  else if (app.screen === 'camp') drawCamp(ctx, app.campaign, ui, t);
  else if (app.screen === 'battle') drawBattle(ctx, app.battle, ui, t);
  else if (app.screen === 'end') drawEnd(ctx, app.battle, app.campaign, ui, t);
  requestAnimationFrame(frame);
}

if (shot) stageShot(shot);
else if (params.get('map')) {
  app.campaign = freshCampaign('normal');
  startBattle(MAPS[Math.min(MAPS.length - 1, Math.max(0, Number(params.get('map')) || 0))], seed);
}
canvas.focus();
requestAnimationFrame(frame);
