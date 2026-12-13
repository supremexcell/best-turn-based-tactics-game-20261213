// Ashen Banner — DOM-free tactics engine. Grid movement by Dijkstra
// over terrain costs, initiative turn order by SPD, seeded combat with
// counters and specials, a pathfinding enemy AI, XP and levels, and
// the campaign/save state. playtest.mjs drives this file headlessly.

import { Rng } from './random.js';
import { TERRAIN, CLASSES, ENEMIES, ROSTER_NAMES, MAPS, terrainGridOf, bannerTileOf, generateSkirmish } from './data.js';

export const XP_PER_LEVEL = 100;
const key = (x, y) => x + ',' + y;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function freshRoster() {
  return Object.keys(CLASSES).map((id) => ({
    id, name: ROSTER_NAMES[id], level: 1, xp: 0, hp: CLASSES[id].hp, alive: true,
  }));
}

export function statsOf(rosterEntry) {
  const base = CLASSES[rosterEntry.id];
  const lv = rosterEntry.level - 1;
  return {
    hp: base.hp + base.growth.hp * lv,
    atk: base.atk + base.growth.atk * lv,
    def: base.def + base.growth.def * lv,
    spd: base.spd + base.growth.spd * lv,
    mov: base.mov, hit: base.hit, crit: base.crit, range: base.range,
  };
}

export function gainXp(entry, amount) {
  if (!entry.alive) return 0;
  entry.xp += amount;
  let levels = 0;
  while (entry.xp >= XP_PER_LEVEL) {
    entry.xp -= XP_PER_LEVEL;
    entry.level++;
    levels++;
    entry.hp = Math.min(statsOf(entry).hp, entry.hp + CLASSES[entry.id].growth.hp);
  }
  return levels;
}

export class Battle {
  constructor(map, roster, { seed = 1, difficulty = 'normal' } = {}) {
    this.map = map;
    this.terrain = terrainGridOf(map);
    this.h = this.terrain.length;
    this.w = this.terrain[0].length;
    this.banner = bannerTileOf(map);
    this.rng = new Rng(seed);
    this.difficulty = difficulty;
    this.roster = roster;
    this.round = 1;
    this.over = false;
    this.victory = false;
    this.endReason = '';
    this.kills = 0;
    this.losses = 0;
    this.units = [];
    let uid = 1;
    for (const [cls, x, y] of map.players) {
      const entry = roster.find((r) => r.id === cls);
      if (!entry || !entry.alive) continue;
      const st = statsOf(entry);
      this.units.push({
        uid: uid++, side: 'player', kind: cls, name: entry.name, x, y,
        hp: Math.min(entry.hp, st.hp), maxHp: st.hp, atk: st.atk, def: st.def,
        spd: st.spd, mov: st.mov, hit: st.hit, crit: st.crit, range: st.range,
        special: CLASSES[cls].special, cd: 0, alive: true, entry,
      });
    }
    const hard = difficulty === 'hard';
    for (const [kind, x, y] of map.enemies) {
      const base = ENEMIES[kind];
      const hp = Math.round(base.hp * (hard ? 1.25 : 1));
      this.units.push({
        uid: uid++, side: 'enemy', kind, name: base.name, x, y,
        hp, maxHp: hp, atk: base.atk + (hard ? 1 : 0), def: base.def,
        spd: base.spd, mov: base.mov, hit: base.hit, crit: base.crit, range: base.range,
        special: base.special, cd: 0, alive: true, xpValue: base.xp, boss: !!base.boss,
      });
    }
    this.order = [];
    this.orderIdx = 0;
    this._buildOrder();
  }

  _buildOrder() {
    this.order = this.units.filter((u) => u.alive).sort((a, b) =>
      b.spd - a.spd || (a.side === b.side ? a.uid - b.uid : a.side === 'player' ? -1 : 1));
    this.orderIdx = 0;
  }

  current() {
    while (this.orderIdx < this.order.length && !this.order[this.orderIdx].alive) this.orderIdx++;
    return this.orderIdx < this.order.length ? this.order[this.orderIdx] : null;
  }

  unitAt(x, y) { return this.units.find((u) => u.alive && u.x === x && u.y === y) || null; }
  terrainAt(x, y) { return TERRAIN[this.terrain[y][x]]; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }

  // Dijkstra over terrain entry costs. Units block: enemies block
  // passage entirely, allies may be passed but not stopped on.
  reachable(unit, bonusMov = 0) {
    const budget = unit.mov + bonusMov;
    const dist = new Map([[key(unit.x, unit.y), 0]]);
    const prev = new Map();
    const frontier = [{ x: unit.x, y: unit.y, d: 0 }];
    while (frontier.length) {
      let bi = 0;
      for (let i = 1; i < frontier.length; i++) if (frontier[i].d < frontier[bi].d) bi = i;
      const cur = frontier.splice(bi, 1)[0];
      if (cur.d > dist.get(key(cur.x, cur.y))) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx, ny = cur.y + dy;
        if (!this.inBounds(nx, ny)) continue;
        const cost = this.terrainAt(nx, ny).cost;
        if (!Number.isFinite(cost)) continue;
        const occ = this.unitAt(nx, ny);
        if (occ && occ.side !== unit.side) continue;
        const nd = cur.d + cost;
        if (nd > budget) continue;
        const k = key(nx, ny);
        if (nd < (dist.get(k) ?? Infinity)) {
          dist.set(k, nd);
          prev.set(k, key(cur.x, cur.y));
          frontier.push({ x: nx, y: ny, d: nd });
        }
      }
    }
    const out = new Map();
    for (const [k, d] of dist) {
      const [x, y] = k.split(',').map(Number);
      const occ = this.unitAt(x, y);
      if (occ && occ !== unit) continue;
      const path = [];
      let ck = k;
      while (ck) { const [px, py] = ck.split(',').map(Number); path.unshift({ x: px, y: py }); ck = prev.get(ck); }
      out.set(k, { x, y, cost: d, path });
    }
    return out;
  }

  // Tiles the unit could attack from a given tile (its range band).
  attackTilesFrom(unit, from) {
    const out = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const d = Math.abs(x - from.x) + Math.abs(y - from.y);
      if (d >= unit.range[0] && d <= unit.range[1]) out.push({ x, y });
    }
    return out;
  }

  targetsFrom(unit, from) {
    return this.attackTilesFrom(unit, from)
      .map((t) => this.unitAt(t.x, t.y))
      .filter((u) => u && u.side !== unit.side);
  }

  inRangeBand(attacker, defender, from = attacker) {
    const d = manhattan(from, defender);
    return d >= attacker.range[0] && d <= attacker.range[1];
  }

  // Pure forecast math — shared by the UI panel, the AI and the tests.
  forecast(attacker, defender, { power = false, from = attacker } = {}) {
    const aTer = this.terrainAt(from.x, from.y);
    const dTer = this.terrainAt(defender.x, defender.y);
    const hit = Math.max(30, Math.min(100, attacker.hit + aTer.hit - dTer.cover + (power ? 15 : 0)));
    const dmg = Math.max(1, attacker.atk + aTer.atk + (power ? 4 : 0) - defender.def - dTer.def);
    const critDmg = Math.floor(dmg * 1.5);
    let counter = null;
    if (defender.hp > dmg && this.inRangeBand(defender, attacker, defender)) {
      const cTer = this.terrainAt(defender.x, defender.y);
      const aDefTer = this.terrainAt(from.x, from.y);
      counter = {
        dmg: Math.max(1, defender.atk + cTer.atk - attacker.def - aDefTer.def),
        hit: Math.max(30, Math.min(100, defender.hit + cTer.hit - aDefTer.cover)),
        crit: defender.crit,
      };
    }
    return { dmg, critDmg, hit, crit: attacker.crit, counter, kills: dmg >= defender.hp };
  }

  _strike(attacker, defender, events, { power = false, dmgScale = 1, counter = false } = {}) {
    const f = this.forecast(attacker, defender, { power });
    const hitRoll = this.rng.float() * 100;
    if (hitRoll >= f.hit) {
      events.push({ type: 'miss', attacker: attacker.uid, defender: defender.uid, counter });
      return 0;
    }
    const crit = this.rng.float() * 100 < f.crit;
    let dmg = crit ? f.critDmg : f.dmg;
    dmg = Math.max(1, Math.round(dmg * dmgScale));
    defender.hp -= dmg;
    events.push({ type: 'hit', attacker: attacker.uid, defender: defender.uid, dmg, crit, counter });
    if (defender.hp <= 0 && defender.alive) {
      defender.alive = false;
      defender.hp = 0;
      events.push({ type: 'death', unit: defender.uid });
      if (defender.side === 'enemy') this.kills++; else this.losses++;
      if (attacker.side === 'player' && attacker.entry) {
        const lv = gainXp(attacker.entry, defender.xpValue || 30);
        if (lv) events.push({ type: 'levelup', unit: attacker.uid, level: attacker.entry.level });
      }
    } else if (attacker.side === 'player' && attacker.entry) {
      const lv = gainXp(attacker.entry, 10);
      if (lv) events.push({ type: 'levelup', unit: attacker.uid, level: attacker.entry.level });
    }
    return dmg;
  }

  // Resolve one attack (or special). Returns an event list the renderer
  // animates; state is already final when this returns.
  attack(attacker, defender, { special = false } = {}) {
    const events = [];
    const sid = special && attacker.special ? attacker.special.id : null;
    if (sid === 'volley') {
      this._strike(attacker, defender, events, { dmgScale: 0.7 });
      if (defender.alive) this._strike(attacker, defender, events, { dmgScale: 0.7 });
    } else if (sid === 'fireball') {
      events.push({ type: 'blast', x: defender.x, y: defender.y, attacker: attacker.uid });
      const base = attacker.kind === 'hexer' ? 5 : 6;
      for (const u of this.units.filter((v) => v.alive && Math.abs(v.x - defender.x) <= 1 && Math.abs(v.y - defender.y) <= 1)) {
        if (u.side === attacker.side) continue;
        u.hp -= base;
        events.push({ type: 'hit', attacker: attacker.uid, defender: u.uid, dmg: base, crit: false, blast: true });
        if (u.hp <= 0 && u.alive) {
          u.alive = false; u.hp = 0;
          events.push({ type: 'death', unit: u.uid });
          if (u.side === 'enemy') this.kills++; else this.losses++;
          if (attacker.side === 'player' && attacker.entry) gainXp(attacker.entry, u.xpValue || 30);
        }
      }
    } else if (sid === 'cleave') {
      events.push({ type: 'blast', x: attacker.x, y: attacker.y, attacker: attacker.uid });
      for (const u of this.units.filter((v) => v.alive && v.side !== attacker.side && manhattan(v, attacker) === 1)) {
        this._strike(attacker, u, events, {});
      }
    } else {
      this._strike(attacker, defender, events, { power: sid === 'power' });
      if (defender.alive && !special && this.inRangeBand(defender, attacker, defender)) {
        this._strike(defender, attacker, events, { counter: true });
      }
    }
    if (sid) attacker.cd = attacker.special.cooldown;
    this._checkEnd(events);
    return events;
  }

  healUnit(cleric, ally) {
    const amount = 11;
    const healed = Math.min(amount, ally.maxHp - ally.hp);
    ally.hp += healed;
    cleric.cd = cleric.special.cooldown;
    const events = [{ type: 'heal', attacker: cleric.uid, defender: ally.uid, dmg: healed }];
    if (cleric.entry) {
      const lv = gainXp(cleric.entry, 12);
      if (lv) events.push({ type: 'levelup', unit: cleric.uid, level: cleric.entry.level });
    }
    return events;
  }

  moveUnit(unit, tile) {
    const reach = this.reachable(unit, unit._bonusMov || 0);
    const dest = reach.get(key(tile.x, tile.y));
    if (!dest) return null;
    const path = dest.path;
    unit.x = tile.x; unit.y = tile.y;
    unit._bonusMov = 0;
    const events = [{ type: 'move', unit: unit.uid, path }];
    this._checkEnd(events);
    return events;
  }

  // Begin the current unit's activation: fort healing + cooldown tick.
  beginActivation() {
    const u = this.current();
    if (!u) return [];
    const events = [];
    const ter = this.terrainAt(u.x, u.y);
    if (ter.heal > 0 && u.hp < u.maxHp) {
      const healed = Math.min(ter.heal, u.maxHp - u.hp);
      u.hp += healed;
      events.push({ type: 'heal', attacker: u.uid, defender: u.uid, dmg: healed, fort: true });
    }
    return events;
  }

  endActivation() {
    const u = this.current();
    if (u && u.cd > 0) u.cd--;
    this.orderIdx++;
    if (!this.current()) {
      this.round++;
      this._buildOrder();
      const events = [{ type: 'round', round: this.round }];
      this._checkEnd(events);
      return events;
    }
    return [];
  }

  _checkEnd(events = []) {
    if (this.over) return;
    const playersAlive = this.units.some((u) => u.side === 'player' && u.alive);
    const enemiesAlive = this.units.some((u) => u.side === 'enemy' && u.alive);
    if (!playersAlive) return this._finish(false, 'The banner has fallen.', events);
    const obj = this.map.objective;
    if (obj === 'rout' && !enemiesAlive) return this._finish(true, 'The ashen host is routed!', events);
    if (obj === 'boss' && !this.units.some((u) => u.boss && u.alive)) return this._finish(true, 'The Warlord has fallen!', events);
    if (obj === 'seize' && this.banner && this.units.some((u) => u.side === 'player' && u.alive && u.x === this.banner.x && u.y === this.banner.y)) {
      return this._finish(true, 'The banner flies over the fort!', events);
    }
    if (obj === 'survive' && this.round > (this.map.surviveRounds || 6)) {
      return this._finish(true, 'Relief has arrived — you held!', events);
    }
    if (this.round > 40) return this._finish(false, 'The ash closes in. Retreat!', events);
  }

  _finish(victory, reason, events) {
    this.over = true;
    this.victory = victory;
    this.endReason = reason;
    events.push({ type: 'end', victory, reason });
    for (const u of this.units) {
      if (u.side === 'player' && u.entry) {
        u.entry.hp = u.alive ? u.hp : 1;
        if (!u.alive) u.entry.alive = false;
      }
    }
  }

  score() {
    const par = this.map.par || 8;
    const s = 1000 + Math.max(0, (par - this.round)) * 60 - this.losses * 150 + this.kills * 40 - Math.max(0, this.round - par) * 25;
    return Math.max(0, s);
  }

  rank() {
    const s = this.score();
    if (!this.victory) return '—';
    if (s >= 1050 && this.losses === 0) return 'S';
    if (s >= 850) return 'A';
    if (s >= 600) return 'B';
    return 'C';
  }

  // Shortest terrain-path distance to the nearest target tile,
  // ignoring unit occupancy. Advance decisions score destinations by
  // this field so units route around rivers instead of stalling on
  // the bank the way raw Manhattan distance would.
  pathDistanceField(targets) {
    const dist = new Map();
    const frontier = [];
    for (const t of targets) { dist.set(key(t.x, t.y), 0); frontier.push({ x: t.x, y: t.y, d: 0 }); }
    while (frontier.length) {
      let bi = 0;
      for (let i = 1; i < frontier.length; i++) if (frontier[i].d < frontier[bi].d) bi = i;
      const cur = frontier.splice(bi, 1)[0];
      if (cur.d > dist.get(key(cur.x, cur.y))) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx, ny = cur.y + dy;
        if (!this.inBounds(nx, ny)) continue;
        const cost = this.terrainAt(nx, ny).cost;
        if (!Number.isFinite(cost)) continue;
        const nd = cur.d + cost;
        const k = key(nx, ny);
        if (nd < (dist.get(k) ?? Infinity)) { dist.set(k, nd); frontier.push({ x: nx, y: ny, d: nd }); }
      }
    }
    return dist;
  }

  // ---- Enemy AI -----------------------------------------------------
  // Score every (destination, target) pair by expected damage, kill
  // value and focus on wounded foes; prefer specials when they pay.
  // With no attack available, advance on the nearest foe.
  aiPlan(unit) {
    const reach = this.reachable(unit);
    const foes = this.units.filter((u) => u.side !== unit.side && u.alive);
    let best = null;
    const consider = (plan) => { if (!best || plan.score > best.score) best = plan; };
    for (const dest of reach.values()) {
      const from = { x: dest.x, y: dest.y };
      const ter = this.terrainAt(dest.x, dest.y);
      const groundBonus = ter.def * 2 + ter.cover * 0.05;
      // Fireball: blast value from this tile.
      if (unit.special && unit.special.id === 'fireball' && unit.cd === 0) {
        for (const t of this.targetsFrom(unit, from)) {
          const caught = foes.filter((f) => Math.abs(f.x - t.x) <= 1 && Math.abs(f.y - t.y) <= 1).length;
          if (caught >= 2) consider({ dest, target: t, special: true, score: 40 + caught * 18 + groundBonus });
        }
      }
      // Cleave: value counts adjacent foes after the move.
      if (unit.special && unit.special.id === 'cleave' && unit.cd === 0) {
        const adj = foes.filter((f) => manhattan(f, from) === 1);
        if (adj.length >= 2) consider({ dest, target: adj[0], special: true, score: 45 + adj.length * 15 + groundBonus });
      }
      for (const t of this.targetsFrom(unit, from)) {
        const f = this.forecast(unit, t, { from });
        let score = f.dmg * (f.hit / 100) * 3 + groundBonus;
        if (f.kills) score += 45;
        score += (1 - t.hp / t.maxHp) * 14; // focus the wounded
        if (f.counter) score -= f.counter.dmg * (f.counter.hit / 100) * 1.2;
        consider({ dest, target: t, special: false, score });
        if (unit.special && unit.special.id === 'power' && unit.cd === 0) {
          const fp = this.forecast(unit, t, { from, power: true });
          let ps = fp.dmg * (fp.hit / 100) * 3 + groundBonus;
          if (fp.kills) ps += 48;
          ps += (1 - t.hp / t.maxHp) * 14;
          consider({ dest, target: t, special: true, score: ps });
        }
      }
    }
    if (best) return best;
    // No attack in reach: advance along real paths toward the foes.
    const field = this.pathDistanceField(foes);
    let advance = null;
    for (const dest of reach.values()) {
      const d = field.get(key(dest.x, dest.y)) ?? 999;
      const score = -d * 4 + this.terrainAt(dest.x, dest.y).def * 2;
      if (!advance || score > advance.score) advance = { dest, target: null, special: false, score };
    }
    return advance;
  }

  aiAct(unit) {
    const events = [...this.beginActivation()];
    const plan = this.aiPlan(unit);
    if (plan && plan.dest && (plan.dest.x !== unit.x || plan.dest.y !== unit.y)) {
      events.push(...(this.moveUnit(unit, plan.dest) || []));
    }
    if (this.over) return events;
    if (plan && plan.target && plan.target.alive && this.inRangeBand(unit, plan.target)) {
      events.push(...this.attack(unit, plan.target, { special: plan.special }));
    }
    events.push(...this.endActivation());
    return events;
  }
}

// A greedy banner policy for headless playtests: heal when useful,
// take kills, else advance on the nearest foe and strike.
export function bannerPolicyAct(battle, unit) {
  const events = [...battle.beginActivation()];
  if (unit.special && unit.special.id === 'heal' && unit.cd === 0) {
    const reach = battle.reachable(unit);
    let bestHeal = null;
    for (const dest of reach.values()) {
      for (const ally of battle.units.filter((u) => u.side === 'player' && u.alive && u.hp < u.maxHp - 3)) {
        if (manhattan(dest, ally) <= 3 && (!bestHeal || ally.hp / ally.maxHp < bestHeal.ally.hp / bestHeal.ally.maxHp)) {
          bestHeal = { dest, ally };
        }
      }
    }
    if (bestHeal) {
      if (bestHeal.dest.x !== unit.x || bestHeal.dest.y !== unit.y) events.push(...(battle.moveUnit(unit, bestHeal.dest) || []));
      events.push(...battle.healUnit(unit, bestHeal.ally));
      events.push(...battle.endActivation());
      return events;
    }
  }
  if (unit.special && unit.special.id === 'dash' && unit.cd === 0) {
    unit._bonusMov = 3;
    unit.cd = unit.special.cooldown;
    events.push({ type: 'dash', unit: unit.uid });
  }
  const reach = battle.reachable(unit, unit._bonusMov || 0);
  let best = null;
  for (const dest of reach.values()) {
    for (const t of battle.targetsFrom(unit, dest)) {
      const useSpecial = unit.cd === 0 && unit.special && ['power', 'volley', 'fireball'].includes(unit.special.id);
      const f = battle.forecast(unit, t, { from: dest, power: useSpecial && unit.special.id === 'power' });
      let score = f.dmg * (f.hit / 100) * 3 + (f.kills ? 50 : 0) + (1 - t.hp / t.maxHp) * 12;
      if (useSpecial && unit.special.id === 'fireball') {
        const caught = battle.units.filter((u) => u.side === 'enemy' && u.alive && Math.abs(u.x - t.x) <= 1 && Math.abs(u.y - t.y) <= 1).length;
        score += caught * 10;
      }
      if (!best || score > best.score) best = { dest, target: t, special: useSpecial, score };
    }
  }
  // Seize maps: step onto the banner when reachable.
  if (battle.map.objective === 'seize' && battle.banner) {
    const b = reach.get(key(battle.banner.x, battle.banner.y));
    if (b) {
      events.push(...(battle.moveUnit(unit, b) || []));
      if (!battle.over) events.push(...battle.endActivation());
      return events;
    }
  }
  if (best) {
    if (best.dest.x !== unit.x || best.dest.y !== unit.y) events.push(...(battle.moveUnit(unit, best.dest) || []));
    if (!battle.over && best.target.alive) events.push(...battle.attack(unit, best.target, { special: best.special }));
    if (!battle.over) events.push(...battle.endActivation());
    return events;
  }
  const foes = battle.units.filter((u) => u.side === 'enemy' && u.alive);
  const goals = battle.map.objective === 'seize' && battle.banner ? [battle.banner] : foes;
  if (goals.length) {
    const field = battle.pathDistanceField(goals);
    let adv = null;
    for (const dest of reach.values()) {
      const d = field.get(key(dest.x, dest.y)) ?? 999;
      if (!adv || d < adv.d) adv = { dest, d };
    }
    if (adv && (adv.dest.x !== unit.x || adv.dest.y !== unit.y)) events.push(...(battle.moveUnit(unit, adv.dest) || []));
  }
  if (!battle.over) events.push(...battle.endActivation());
  return events;
}

// Drive a whole battle headlessly: banner policy vs AI until it ends.
export function simulateBattle(map, roster, opts = {}) {
  const battle = new Battle(map, roster, opts);
  let guard = 0;
  while (!battle.over && guard++ < 3000) {
    const u = battle.current();
    if (!u) break;
    if (u.side === 'player') bannerPolicyAct(battle, u);
    else battle.aiAct(u);
  }
  return battle;
}

// ---- Campaign state -------------------------------------------------
export function freshCampaign(difficulty = 'normal') {
  return { version: 1, difficulty, mapIdx: 0, roster: freshRoster(), totalScore: 0, skirmishWins: 0 };
}

export function serializeCampaign(c) { return JSON.stringify(c); }

export function deserializeCampaign(text) {
  const c = JSON.parse(text);
  if (!c || c.version !== 1 || !Array.isArray(c.roster)) throw new Error('bad save');
  return c;
}

export function healRosterAtCamp(campaign) {
  for (const r of campaign.roster) {
    if (r.alive) r.hp = statsOf(r).hp;
    else { r.alive = true; r.hp = Math.ceil(statsOf(r).hp / 2); } // the fallen return at half strength
  }
}

export { MAPS, generateSkirmish };
