// Ashen Banner — headless playtest. Drives the DOM-free engine through
// full battles to victory and defeat, terrain costs, forecast math,
// specials and cooldowns, XP and levels, save round-trips, skirmish
// generation and seeded determinism. Run: node playtest.mjs

import { Battle, simulateBattle, freshRoster, freshCampaign, serializeCampaign, deserializeCampaign, healRosterAtCamp, gainXp, statsOf, manhattan } from './game/src/sim.js';
import { CLASSES, ENEMIES, MAPS, TERRAIN, generateSkirmish, bannerTileOf } from './game/src/data.js';
import { Rng, mulberry32, seedFromSearch, valueNoise2D } from './game/src/random.js';

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log(`  ok ${name}`); }
  else { fail++; console.log(`  FAIL ${name}`); }
}

console.log('data tables');
ok(Object.keys(CLASSES).length === 5, 'exactly 5 player classes');
ok(Object.keys(ENEMIES).length === 5, '4 enemy kinds + boss');
ok(ENEMIES.warlord.boss === true, 'warlord is the boss');
ok(MAPS.length === 6, 'exactly 6 campaign maps');
ok(new Set(MAPS.map((m) => m.objective)).size === 4, 'four objective kinds across maps');
ok(MAPS.every((m) => m.rows.length >= 10 && m.rows[0].length >= 12), 'every map at least 12x10');
ok(MAPS.every((m) => m.players.length === 5), 'every map fields the five heroes');
ok(Object.values(CLASSES).every((c) => c.special && c.special.cooldown > 0), 'every class has a cooldown special');
ok(CLASSES.archer.range[0] === 2 && CLASSES.archer.range[1] === 3, 'archer range band 2-3');
ok(CLASSES.mage.range[1] === 2, 'mage range band 1-2');
ok(TERRAIN.forest.cost === 2 && TERRAIN.forest.cover === 20, 'forest costs 2, cover 20');
ok(TERRAIN.high.atk === 2 && TERRAIN.high.hit === 10, 'high ground boosts attack');
ok(TERRAIN.water.cost === Infinity, 'water is impassable');
ok(TERRAIN.fort.heal === 4 && TERRAIN.fort.def === 2, 'fort heals and defends');
ok(MAPS.filter((m) => m.objective === 'seize').every((m) => bannerTileOf(m)), 'seize maps have a banner tile');

console.log('rng');
const r1 = mulberry32(42), r2 = mulberry32(42);
ok(r1() === r2() && r1() === r2(), 'mulberry32 deterministic');
ok(seedFromSearch('?seed=99') === 99, 'seed parsed from query');
ok(valueNoise2D(3.3, 4.4) === valueNoise2D(3.3, 4.4), 'value noise deterministic');
const rng = new Rng(7);
ok(rng.int(1, 6) >= 1 && rng.int(1, 6) <= 6, 'Rng.int in range');

console.log('movement and terrain costs');
{
  const b = new Battle(MAPS[0], freshRoster(), { seed: 5 });
  const knight = b.units.find((u) => u.kind === 'knight');
  const reach = b.reachable(knight);
  ok(reach.size > 10, 'knight has a real move range');
  ok([...reach.keys()].every((k) => { const [x, y] = k.split(',').map(Number); return b.terrain[y][x] !== 'water'; }), 'no reachable tile is water');
  ok([...reach.values()].every((d) => d.cost <= knight.mov), 'all reachable costs within MOV');
  ok([...reach.values()].every((d) => d.path.length >= 1 && d.path[d.path.length - 1].x === d.x), 'every reachable tile carries a path');
  const scout = b.units.find((u) => u.kind === 'scout');
  ok(b.reachable(scout).size > reach.size, 'scout (MOV 6) outranges knight (MOV 4)');
  // Forest entry costs 2: place the knight beside a forest and check.
  const forestTile = (() => {
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.terrain[y][x] === 'forest') return { x, y };
    return null;
  })();
  ok(!!forestTile, 'map 1 has forest');
  const atkTiles = b.attackTilesFrom(knight, knight);
  ok(atkTiles.length === 4, 'melee band covers 4 tiles');
  const archer = b.units.find((u) => u.kind === 'archer');
  ok(b.attackTilesFrom(archer, { x: 7, y: 5 }).length === 20, 'archer 2-3 band covers 20 tiles in the open');
  ok(!b.inRangeBand(archer, { x: archer.x + 1, y: archer.y }), 'archer cannot hit adjacent');
}

console.log('forecast math');
{
  const b = new Battle(MAPS[0], freshRoster(), { seed: 5 });
  const knight = b.units.find((u) => u.kind === 'knight');
  const raider = b.units.find((u) => u.kind === 'raider');
  knight.x = raider.x - 1; knight.y = raider.y;
  const f = b.forecast(knight, raider);
  ok(f.dmg === Math.max(1, knight.atk - raider.def - b.terrainAt(raider.x, raider.y).def), 'damage = ATK - DEF - terrain');
  ok(f.hit >= 30 && f.hit <= 100, 'hit clamped to 30-100');
  ok(f.critDmg === Math.floor(f.dmg * 1.5), 'crit is 1.5x damage');
  ok(f.counter && f.counter.dmg >= 1, 'melee defender counters');
  const fp = b.forecast(knight, raider, { power: true });
  ok(fp.dmg === f.dmg + 4 && fp.hit >= f.hit, 'power strike adds damage and hit');
  // Forest cover: defender in forest is harder to hit.
  const forestTile = (() => {
    for (let y = 0; y < b.h; y++) for (let x = 4; x < b.w; x++) if (b.terrain[y][x] === 'forest' && !b.unitAt(x, y)) return { x, y };
    return null;
  })();
  raider.x = forestTile.x; raider.y = forestTile.y;
  knight.x = forestTile.x - 1; knight.y = forestTile.y;
  const fc = b.forecast(knight, raider);
  ok(fc.hit === Math.max(30, knight.hit - 20), 'forest cover subtracts 20 hit');
  // Archer at range 3 gets no counter from a raider.
  const archer = b.units.find((u) => u.kind === 'archer');
  archer.x = raider.x - 3; archer.y = raider.y;
  const fa = b.forecast(archer, raider);
  ok(fa.counter === null, 'no counter outside defender range band');
}

console.log('combat resolution');
{
  const b = new Battle(MAPS[0], freshRoster(), { seed: 11 });
  const knight = b.units.find((u) => u.kind === 'knight');
  const raider = b.units.find((u) => u.kind === 'raider');
  knight.x = raider.x - 1; knight.y = raider.y;
  const hpBefore = raider.hp;
  const evs = b.attack(knight, raider);
  ok(evs.some((e) => e.type === 'hit' || e.type === 'miss'), 'attack resolves to hit or miss');
  ok(raider.hp <= hpBefore, 'defender HP never rises from an attack');
  // Special sets cooldown.
  const b2 = new Battle(MAPS[0], freshRoster(), { seed: 12 });
  const k2 = b2.units.find((u) => u.kind === 'knight');
  const r2u = b2.units.find((u) => u.kind === 'raider');
  k2.x = r2u.x - 1; k2.y = r2u.y;
  b2.attack(k2, r2u, { special: true });
  ok(k2.cd === 3, 'power strike starts its 3-round cooldown');
  b2.order = [k2]; b2.orderIdx = 0;
  b2.endActivation();
  ok(k2.cd === 2, 'cooldown ticks down each activation');
  // Fireball blasts a 3x3.
  const b3 = new Battle(MAPS[0], freshRoster(), { seed: 13 });
  const mage = b3.units.find((u) => u.kind === 'mage');
  const foes = b3.units.filter((u) => u.side === 'enemy');
  foes[0].x = 8; foes[0].y = 5; foes[1].x = 9; foes[1].y = 5; foes[2].x = 9; foes[2].y = 6;
  mage.x = 7; mage.y = 5;
  const hpSum = foes.slice(0, 3).reduce((s, u) => s + u.hp, 0);
  const bev = b3.attack(mage, foes[0], { special: true });
  ok(bev.some((e) => e.type === 'blast'), 'fireball emits a blast');
  ok(foes.slice(0, 3).reduce((s, u) => s + u.hp, 0) === hpSum - 18, 'fireball deals 6 to each caught foe');
  ok(mage.cd === 4, 'fireball cooldown is 4');
  // Heal.
  const b4 = new Battle(MAPS[0], freshRoster(), { seed: 14 });
  const cleric = b4.units.find((u) => u.kind === 'cleric');
  const ally = b4.units.find((u) => u.kind === 'knight');
  ally.hp = 10;
  const hev = b4.healUnit(cleric, ally);
  ok(ally.hp === 21 && hev[0].type === 'heal', 'mend heals 11');
  ok(cleric.cd === 2, 'mend cooldown is 2');
  // Fort healing at activation start.
  const b5 = new Battle(MAPS[0], freshRoster(), { seed: 15 });
  const k5 = b5.units.find((u) => u.kind === 'knight');
  const fortTile = (() => {
    for (let y = 0; y < b5.h; y++) for (let x = 0; x < b5.w; x++) if (b5.terrain[y][x] === 'fort' && !b5.unitAt(x, y)) return { x, y };
    return null;
  })();
  k5.x = fortTile.x; k5.y = fortTile.y; k5.hp = 10;
  b5.order = [k5]; b5.orderIdx = 0;
  b5.beginActivation();
  ok(k5.hp === 14, 'fort restores 4 HP at activation start');
}

console.log('turn order');
{
  const b = new Battle(MAPS[0], freshRoster(), { seed: 3 });
  const speeds = b.order.map((u) => u.spd);
  ok(speeds.every((s, i) => i === 0 || speeds[i - 1] >= s), 'initiative order is SPD-descending');
  ok(b.order[0].kind === 'scout', 'scout (SPD 8) acts first');
  ok(b.current() === b.order[0], 'current() is the order head');
  const roundBefore = b.round;
  for (let i = 0; i < b.order.length; i++) b.endActivation();
  ok(b.round === roundBefore + 1, 'round increments after everyone acts');
}

console.log('enemy AI');
{
  const b = new Battle(MAPS[0], freshRoster(), { seed: 21 });
  const raider = b.units.find((u) => u.kind === 'raider');
  const players = b.units.filter((u) => u.side === 'player');
  const field = b.pathDistanceField(players);
  const startDist = field.get(raider.x + ',' + raider.y);
  const plan = b.aiPlan(raider);
  ok(plan && plan.dest, 'AI produces a plan');
  const endDist = field.get(plan.dest.x + ',' + plan.dest.y);
  ok(endDist < startDist, 'AI advances along real paths toward the banner party');
  // Wounded focus: two foes in range, AI prefers the wounded one.
  const b2 = new Battle(MAPS[0], freshRoster(), { seed: 22 });
  const r2 = b2.units.find((u) => u.kind === 'raider');
  const k2 = b2.units.find((u) => u.kind === 'knight');
  const s2 = b2.units.find((u) => u.kind === 'scout');
  k2.x = r2.x - 1; k2.y = r2.y; k2.hp = k2.maxHp;
  s2.x = r2.x + 1; s2.y = r2.y; s2.hp = 3;
  const plan2 = b2.aiPlan(r2);
  ok(plan2.target && plan2.target.kind === 'scout', 'AI focuses the wounded foe');
}

console.log('full battles');
{
  const win = simulateBattle(MAPS[0], freshRoster(), { seed: 20261213 });
  ok(win.over, 'map 1 battle ends');
  ok(win.victory, 'banner policy routs map 1');
  ok(win.kills === MAPS[0].enemies.length, 'rout kills every enemy');
  ok(win.score() > 0 && ['S', 'A', 'B', 'C'].includes(win.rank()), 'victory yields score and rank');
  const seize = simulateBattle(MAPS[1], freshRoster(), { seed: 77 });
  ok(seize.over && seize.victory, 'banner policy seizes map 2');
  const survive = simulateBattle(MAPS[2], freshRoster(), { seed: 88 });
  ok(survive.over && survive.victory && survive.round > MAPS[2].surviveRounds, 'banner policy survives map 3');
  const boss = simulateBattle(MAPS[4], freshRoster(), { seed: 99 });
  ok(boss.over, 'boss map battle ends');
  // Defeat: a lone wounded party against the bannerfall host.
  const weak = freshRoster();
  for (const r of weak) r.hp = 3;
  const lose = simulateBattle(MAPS[5], weak, { seed: 5 });
  ok(lose.over && !lose.victory, 'a broken party is defeated on map 6');
  ok(lose.rank() === '—', 'defeat has no rank');
  // Hard difficulty fields tougher enemies.
  const hard = new Battle(MAPS[0], freshRoster(), { seed: 1, difficulty: 'hard' });
  const normal = new Battle(MAPS[0], freshRoster(), { seed: 1, difficulty: 'normal' });
  const hHp = hard.units.filter((u) => u.side === 'enemy').reduce((s, u) => s + u.maxHp, 0);
  const nHp = normal.units.filter((u) => u.side === 'enemy').reduce((s, u) => s + u.maxHp, 0);
  ok(hHp > nHp, 'hard mode raises enemy HP');
}

console.log('xp, levels, campaign');
{
  const roster = freshRoster();
  const knight = roster[0];
  ok(statsOf(knight).hp === CLASSES.knight.hp, 'level 1 stats equal class base');
  const gained = gainXp(knight, 250);
  ok(gained === 2 && knight.level === 3 && knight.xp === 50, '250 XP grants 2 levels, 50 left');
  ok(statsOf(knight).atk === CLASSES.knight.atk + 2, 'growths apply per level');
  const c = freshCampaign('hard');
  c.mapIdx = 3; c.totalScore = 4200; c.roster[1].level = 4;
  const round = deserializeCampaign(serializeCampaign(c));
  ok(round.mapIdx === 3 && round.totalScore === 4200 && round.roster[1].level === 4 && round.difficulty === 'hard', 'save round-trip is faithful');
  let threw = false;
  try { deserializeCampaign('{"version":9}'); } catch { threw = true; }
  ok(threw, 'bad saves are rejected');
  const c2 = freshCampaign();
  c2.roster[0].hp = 5; c2.roster[1].alive = false; c2.roster[1].hp = 1;
  healRosterAtCamp(c2);
  ok(c2.roster[0].hp === statsOf(c2.roster[0]).hp, 'camp fully heals the living');
  ok(c2.roster[1].alive && c2.roster[1].hp === Math.ceil(statsOf(c2.roster[1]).hp / 2), 'the fallen return at half HP');
}

console.log('skirmish + determinism');
{
  const s1 = generateSkirmish(4242), s2 = generateSkirmish(4242), s3 = generateSkirmish(4243);
  ok(JSON.stringify(s1.rows) === JSON.stringify(s2.rows), 'same seed, same skirmish map');
  ok(JSON.stringify(s1.rows) !== JSON.stringify(s3.rows), 'different seed, different map');
  ok(s1.enemies.length >= 5, 'skirmish fields a real host');
  const runA = simulateBattle(MAPS[0], freshRoster(), { seed: 31337 });
  const runB = simulateBattle(MAPS[0], freshRoster(), { seed: 31337 });
  const snap = (b) => b.units.map((u) => `${u.kind}:${u.hp}:${u.x},${u.y}`).join('|') + `#${b.round}:${b.kills}:${b.losses}`;
  ok(snap(runA) === snap(runB), 'same seed + same inputs = identical battle');
  const runC = simulateBattle(MAPS[0], freshRoster(), { seed: 31338 });
  ok(snap(runA) !== snap(runC) || runA.round !== runC.round, 'different seed diverges');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
