// Ashen Banner — seeded randomness. Every battle roll flows from one
// mulberry32 stream so a seed plus the same inputs always replays the
// same fight. Value noise (hand-rolled, simplex-style lattice hash)
// decorates terrain tiles without any external asset.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  constructor(seed = 1) {
    this.seed = seed >>> 0;
    this.next = mulberry32(this.seed);
    this.calls = 0;
  }
  float() { this.calls++; return this.next(); }
  int(lo, hi) { return lo + Math.floor(this.float() * (hi - lo + 1)); }
  chance(pct) { return this.float() * 100 < pct; }
  pick(arr) { return arr[Math.floor(this.float() * arr.length)]; }
}

export function seedFromSearch(search) {
  const m = /[?&]seed=(\d+)/.exec(search || '');
  return m ? Number(m[1]) >>> 0 : 20261213;
}

function latticeHash(ix, iy) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

// Deterministic 2D value noise in [0,1): smooth interpolation of hashed
// lattice points. Used for grass tufts, stone speckle and water shimmer.
export function valueNoise2D(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const a = latticeHash(ix, iy), b = latticeHash(ix + 1, iy);
  const c = latticeHash(ix, iy + 1), d = latticeHash(ix + 1, iy + 1);
  const u = smooth(fx), v = smooth(fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
