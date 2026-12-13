// Ashen Banner — static game data: terrain rules, the five banner
// classes, the ashen enemy host, and six hand-authored campaign maps
// plus the seeded skirmish generator. Pure data + tiny pure helpers;
// the battle engine in sim.js consumes this file.

import { Rng } from './random.js';

// Terrain legend: cost = movement points to enter (Infinity = blocked),
// cover = hit chance subtracted from attacks against a unit standing
// here, def = flat damage reduction, atk = damage bonus when attacking
// FROM this tile, hit = accuracy bonus when attacking from here,
// heal = HP restored when a unit begins its activation here.
export const TERRAIN = {
  plain:    { name: 'Plain',       cost: 1, cover: 0,  def: 0, atk: 0, hit: 0,  heal: 0, glyph: '.' },
  forest:   { name: 'Forest',      cost: 2, cover: 20, def: 1, atk: 0, hit: 0,  heal: 0, glyph: 'F' },
  high:     { name: 'High Ground', cost: 2, cover: 0,  def: 0, atk: 2, hit: 10, heal: 0, glyph: 'H' },
  water:    { name: 'Water',       cost: Infinity, cover: 0, def: 0, atk: 0, hit: 0, heal: 0, glyph: 'W' },
  mountain: { name: 'Mountain',    cost: 3, cover: 10, def: 2, atk: 1, hit: 5,  heal: 0, glyph: 'M' },
  fort:     { name: 'Fort',        cost: 1, cover: 10, def: 2, atk: 0, hit: 0,  heal: 4, glyph: 'T' },
};

const GLYPH_TO_TERRAIN = { '.': 'plain', F: 'forest', H: 'high', W: 'water', M: 'mountain', T: 'fort', B: 'fort' };

// The five banner classes. range is [min, max] Manhattan distance.
// special: { id, name, cooldown (rounds), blurb }.
export const CLASSES = {
  knight: {
    id: 'knight', name: 'Knight', hp: 27, atk: 8, def: 5, spd: 4, mov: 4,
    hit: 90, crit: 10, range: [1, 1], color: '#4f8ff7', dark: '#2c5db0',
    weapon: 'blade', growth: { hp: 3, atk: 1, def: 1, spd: 0 },
    special: { id: 'power', name: 'Power Strike', cooldown: 3, blurb: '+4 damage, +15 hit' },
  },
  archer: {
    id: 'archer', name: 'Archer', hp: 19, atk: 7, def: 2, spd: 6, mov: 4,
    hit: 86, crit: 15, range: [2, 3], color: '#58c472', dark: '#2f7d45',
    weapon: 'bow', growth: { hp: 2, atk: 1, def: 0, spd: 1 },
    special: { id: 'volley', name: 'Volley', cooldown: 3, blurb: 'Strike twice at 70% damage' },
  },
  mage: {
    id: 'mage', name: 'Mage', hp: 17, atk: 9, def: 1, spd: 5, mov: 4,
    hit: 82, crit: 10, range: [1, 2], color: '#b07fe8', dark: '#6d3fb0',
    weapon: 'staff', growth: { hp: 2, atk: 1, def: 0, spd: 0 },
    special: { id: 'fireball', name: 'Fireball', cooldown: 4, blurb: '3x3 blast, 6 damage' },
  },
  cleric: {
    id: 'cleric', name: 'Cleric', hp: 19, atk: 5, def: 3, spd: 5, mov: 4,
    hit: 86, crit: 5, range: [1, 1], color: '#f2d06b', dark: '#b08c26',
    weapon: 'mace', growth: { hp: 2, atk: 0, def: 1, spd: 0 },
    special: { id: 'heal', name: 'Mend', cooldown: 2, blurb: 'Heal an ally 11 HP (range 3)' },
  },
  scout: {
    id: 'scout', name: 'Scout', hp: 21, atk: 6, def: 3, spd: 8, mov: 6,
    hit: 95, crit: 20, range: [1, 1], color: '#f2994f', dark: '#b05f26',
    weapon: 'dagger', growth: { hp: 2, atk: 1, def: 0, spd: 1 },
    special: { id: 'dash', name: 'Dash', cooldown: 3, blurb: '+3 movement this turn' },
  },
};

export const ROSTER_NAMES = {
  knight: 'Bram', archer: 'Sella', mage: 'Ondine', cleric: 'Pell', scout: 'Wren',
};

// The ashen host: four enemy kinds plus the Warlord boss.
export const ENEMIES = {
  raider: {
    id: 'raider', name: 'Raider', hp: 18, atk: 6, def: 2, spd: 5, mov: 4,
    hit: 82, crit: 8, range: [1, 1], color: '#c94f4f', dark: '#7d2626', weapon: 'blade',
    special: null, xp: 30,
  },
  slinger: {
    id: 'slinger', name: 'Slinger', hp: 14, atk: 6, def: 1, spd: 6, mov: 4,
    hit: 80, crit: 10, range: [2, 2], color: '#d97b4f', dark: '#8a4426', weapon: 'bow',
    special: null, xp: 30,
  },
  brute: {
    id: 'brute', name: 'Brute', hp: 30, atk: 8, def: 4, spd: 3, mov: 3,
    hit: 78, crit: 8, range: [1, 1], color: '#a84fd0', dark: '#5f2c7d', weapon: 'mace',
    special: { id: 'power', name: 'Crush', cooldown: 3, blurb: '+4 damage' }, xp: 45,
  },
  hexer: {
    id: 'hexer', name: 'Hexer', hp: 15, atk: 8, def: 1, spd: 5, mov: 4,
    hit: 80, crit: 10, range: [1, 2], color: '#4fd0c9', dark: '#2c7d78', weapon: 'staff',
    special: { id: 'fireball', name: 'Hexblast', cooldown: 4, blurb: '3x3 blast, 5 damage' }, xp: 45,
  },
  warlord: {
    id: 'warlord', name: 'Ashen Warlord', hp: 42, atk: 10, def: 4, spd: 5, mov: 4,
    hit: 86, crit: 12, range: [1, 1], color: '#e8e3d8', dark: '#8a2c2c', weapon: 'blade',
    special: { id: 'cleave', name: 'Cleave', cooldown: 3, blurb: 'Hits every adjacent foe' }, xp: 120, boss: true,
  },
};

// Campaign maps. rows: terrain glyphs; B marks the banner tile (a fort
// that wins seize maps). players/enemies: [kind, x, y].
export const MAPS = [
  {
    id: 'ember-ford', name: '1. Ember Ford', objective: 'rout', par: 6,
    intro: 'Raiders hold the ford. Rout the ashen host!',
    rows: [
      '..............',
      '.FF....WW...F.',
      '.FF....WW.....',
      '....H.WW..FF..',
      '..T...WW......',
      '......W...H...',
      '.F....WW......',
      '....FFWW..T...',
      '..H...WW......',
      '.FF...WW...FF.',
      '..............',
    ],
    players: [['knight', 1, 5], ['archer', 1, 4], ['mage', 1, 6], ['cleric', 0, 5], ['scout', 2, 5]],
    enemies: [['raider', 11, 4], ['raider', 12, 6], ['slinger', 12, 3], ['raider', 10, 7], ['slinger', 11, 8]],
  },
  {
    id: 'pinewatch', name: '2. Pinewatch', objective: 'seize', par: 7,
    intro: 'Seize the banner fort beyond the pines!',
    rows: [
      '....FFF.......',
      '.FF.FFF..H....',
      '.FF...F.......',
      '....F..FF..T..',
      '.H..F.....F...',
      '.....FF.......',
      '..F.....FF....',
      '..F..H.....F..',
      '....FFF...B...',
      '.FF.......FF..',
      '..............',
    ],
    players: [['knight', 1, 5], ['archer', 0, 4], ['mage', 0, 6], ['cleric', 1, 4], ['scout', 1, 6]],
    enemies: [['raider', 8, 4], ['slinger', 9, 6], ['raider', 11, 7], ['brute', 11, 8], ['slinger', 12, 5], ['raider', 7, 2]],
  },
  {
    id: 'ashen-hold', name: '3. Ashen Hold', objective: 'survive', surviveRounds: 6, par: 6,
    intro: 'Hold the fort for 6 rounds until relief arrives!',
    rows: [
      '..............',
      '..MM....FF....',
      '..MM..........',
      '....T....H....',
      '.FF....FF.....',
      '.....TT.......',
      '.FF....FF.....',
      '....T....H....',
      '..MM..........',
      '..MM....FF....',
      '..............',
    ],
    players: [['knight', 6, 5], ['archer', 5, 5], ['mage', 7, 5], ['cleric', 6, 4], ['scout', 6, 6]],
    enemies: [['raider', 12, 2], ['raider', 12, 8], ['slinger', 13, 5], ['brute', 11, 5], ['raider', 1, 1], ['raider', 1, 9], ['hexer', 12, 4]],
  },
  {
    id: 'cinder-gate', name: '4. Cinder Gate', objective: 'rout', par: 8,
    intro: 'Break the gate guard. Use the high ground!',
    rows: [
      '.....MM.......',
      '.FF..MM..H....',
      '.FF..MM.......',
      '.....MM..FF...',
      '..H..MM.......',
      '.....WW...T...',
      '..H..WW.......',
      '.....MM..FF...',
      '.FF..MM.......',
      '.FF..MM..H....',
      '.....MM.......',
    ],
    players: [['knight', 1, 5], ['archer', 1, 3], ['mage', 1, 7], ['cleric', 0, 5], ['scout', 2, 5]],
    enemies: [['brute', 8, 5], ['raider', 9, 3], ['raider', 9, 7], ['hexer', 11, 5], ['slinger', 11, 2], ['slinger', 11, 8], ['raider', 12, 5]],
  },
  {
    id: 'warlords-march', name: "5. Warlord's March", objective: 'boss', par: 8,
    intro: 'Defeat the Ashen Warlord himself!',
    rows: [
      '..............',
      '.FF...HH...FF.',
      '.FF........FF.',
      '....F....F....',
      '..H.....T.....',
      '.....FF.......',
      '..H.....T.....',
      '....F....F....',
      '.FF........FF.',
      '.FF...HH...FF.',
      '..............',
    ],
    players: [['knight', 1, 5], ['archer', 0, 4], ['mage', 0, 6], ['cleric', 1, 4], ['scout', 1, 6]],
    enemies: [['warlord', 12, 5], ['brute', 11, 4], ['brute', 11, 6], ['hexer', 12, 3], ['slinger', 12, 7], ['raider', 9, 5]],
  },
  {
    id: 'bannerfall', name: '6. Bannerfall', objective: 'seize', par: 9,
    intro: 'Raise the banner on the last fort. End the ash!',
    rows: [
      '..FF......FF..',
      '.FFFF.MM.FFFF.',
      '.F....MM....F.',
      '...H..MM..H...',
      '..FF..WW..FF..',
      '......WW...B..',
      '..FF..WW..FF..',
      '...H..MM..H...',
      '.F....MM....F.',
      '.FFFF.MM.FFFF.',
      '..FF......FF..',
    ],
    players: [['knight', 1, 5], ['archer', 1, 4], ['mage', 1, 6], ['cleric', 0, 5], ['scout', 2, 5]],
    enemies: [['warlord', 11, 5], ['hexer', 10, 3], ['hexer', 10, 7], ['brute', 9, 5], ['slinger', 12, 4], ['slinger', 12, 6], ['raider', 8, 2], ['raider', 8, 8]],
  },
];

export function terrainGridOf(map) {
  return map.rows.map((row) => [...row].map((g) => GLYPH_TO_TERRAIN[g] || 'plain'));
}

export function bannerTileOf(map) {
  for (let y = 0; y < map.rows.length; y++) {
    const x = map.rows[y].indexOf('B');
    if (x >= 0) return { x, y };
  }
  return null;
}

export function objectiveText(map) {
  if (map.objective === 'rout') return 'Rout: defeat every enemy';
  if (map.objective === 'seize') return 'Seize: move a unit onto the banner fort';
  if (map.objective === 'survive') return `Survive: hold out ${map.surviveRounds} rounds`;
  if (map.objective === 'boss') return 'Defeat the Ashen Warlord';
  return map.objective;
}

// Seeded skirmish map: mirrored-ish scatter of terrain, banner party on
// the west edge, an ashen host scaled by the seed on the east.
export function generateSkirmish(seed) {
  const rng = new Rng(seed);
  const W = 14, H = 11;
  const grid = Array.from({ length: H }, () => Array(W).fill('.'));
  const scatter = (glyph, n) => {
    for (let i = 0; i < n; i++) {
      const x = rng.int(3, W - 4), y = rng.int(0, H - 1);
      grid[y][x] = glyph;
    }
  };
  scatter('F', rng.int(10, 16));
  scatter('H', rng.int(3, 6));
  scatter('M', rng.int(2, 4));
  scatter('T', 2);
  const riverX = rng.int(6, 7);
  for (let y = 0; y < H; y++) if (rng.chance(70)) grid[y][riverX] = 'W';
  grid[rng.int(0, H - 1)][riverX] = '.';
  const rows = grid.map((r) => r.join(''));
  const kinds = ['raider', 'slinger', 'raider', 'brute', 'hexer', 'raider', 'slinger'];
  const n = rng.int(5, 7);
  const enemies = [];
  const used = new Set();
  for (let i = 0; i < n; i++) {
    let x, y, key;
    do { x = rng.int(9, 13); y = rng.int(0, H - 1); key = x + ',' + y; } while (used.has(key));
    used.add(key);
    enemies.push([kinds[i % kinds.length], x, y]);
  }
  return {
    id: 'skirmish', name: 'Skirmish', objective: 'rout', par: 8,
    intro: 'A seeded skirmish. Rout the ashen host!',
    rows,
    players: [['knight', 1, 5], ['archer', 0, 4], ['mage', 0, 6], ['cleric', 1, 4], ['scout', 1, 6]],
    enemies,
  };
}
