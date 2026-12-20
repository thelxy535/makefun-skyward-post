// world.js — the golden archipelago: seeded heightfield islands, the home
// runway strip, the harbour village, lighthouse, pines and drifting clouds.
// Everything is deterministic: the same seed always grows the same islands,
// so screenshots and sorties are reproducible.

export const WORLD = {
  seaLevel: 0,
  runway: { x: 0, z: 0, headingDeg: 0, length: 980, width: 64, elevation: 14 },
  village: { x: 430, z: 260 },
  lighthouse: { x: -620, z: -760 },
};

// Island bumps: centre, radius, peak height. The home island is first.
const ISLANDS = [
  { x: 60, z: 240, r: 1500, h: 118 },
  { x: -2100, z: -1500, r: 1250, h: 210 },
  { x: 2300, z: -1900, r: 1400, h: 260 },
  { x: -2600, z: 1500, r: 1150, h: 170 },
  { x: 2700, z: 1300, r: 1300, h: 190 },
  { x: 200, z: -3300, r: 1500, h: 300 },
  { x: -900, z: 3200, r: 1200, h: 150 },
  { x: 3600, z: -300, r: 900, h: 140 },
  { x: -3800, z: -400, r: 950, h: 160 },
  { x: 1200, z: 2600, r: 800, h: 110 },
  { x: -1500, z: -3000, r: 850, h: 180 },
];

// Small deterministic hash -> [0,1). Used for noise and scatter.
export function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

// Value noise at a given lattice scale, bilinearly smoothed.
export function valueNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = smooth(gx - ix), fz = smooth(gz - iz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

// Raw island height before the runway plateau is carved in.
function islandHeight(x, z) {
  let h = -26;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d2 = (dx * dx + dz * dz) / (isl.r * isl.r);
    if (d2 > 4) continue;
    const fall = Math.exp(-d2 * 1.55);
    const rough = 0.72 + 0.55 * valueNoise(x + isl.x, z - isl.z, 520)
      + 0.22 * valueNoise(x, z, 150);
    h = Math.max(h, isl.h * fall * rough - 24 * (1 - fall));
  }
  return h;
}

// Distance from a point to the runway centreline segment.
export function runwayDistance(x, z) {
  const r = WORLD.runway;
  const half = r.length / 2;
  const along = Math.max(-half, Math.min(half, z - r.z));
  const dx = x - r.x, dz = z - (r.z + along);
  return Math.hypot(dx, dz);
}

export function onRunway(x, z, margin = 0) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) <= r.width / 2 + margin
    && Math.abs(z - r.z) <= r.length / 2 + margin;
}

// Terrain height in metres. The runway plateau and the village shelf are
// flattened so the strip sits level on its island.
export function heightAt(x, z) {
  let h = islandHeight(x, z);
  // The home island keeps a solid shoulder: no inland lakes by the strip.
  const homeD = Math.hypot(x - 60, z - 240);
  h = Math.max(h, 30 * Math.exp(-((homeD / 1180) ** 2)) - 5);
  const rd = runwayDistance(x, z);
  if (rd < 460) {
    const t = smooth(Math.max(0, Math.min(1, (rd - 90) / 370)));
    h = WORLD.runway.elevation * (1 - t) + h * t;
  }
  const vd = Math.hypot(x - WORLD.village.x, z - WORLD.village.z);
  if (vd < 330) {
    const t = smooth(Math.max(0, Math.min(1, (vd - 120) / 210)));
    h = 20 * (1 - t) + h * t;
  }
  return h;
}

// Surface colour for a terrain cell, by height, slope and a little noise.
export function terrainColour(x, z, h, slope, palette) {
  const n = valueNoise(x * 1.7, z * 1.7, 90);
  if (h < -7) return mix(palette.deepSea, palette.sea, Math.min(1, (h + 26) / 19) * (0.55 + 0.6 * n));
  if (h < 0.6) return mix(palette.sea, palette.shallow, 0.35 + 0.6 * n);
  if (h < 5) return mix(palette.sand, palette.shallow, 0.18 * n);
  if (slope > 0.85) return mix(palette.rock, palette.cliff, Math.min(1, slope - 0.7));
  if (h > 165) return mix(palette.rock, palette.peak, Math.min(1, (h - 165) / 90));
  const grass = mix(palette.grassLow, palette.grassHigh, Math.min(1, h / 130));
  const field = valueNoise(x + 900, z - 700, 430);
  if (h < 58 && slope < 0.4 && field > 0.62) {
    return mix(grass, [206, 178, 96], Math.min(0.75, (field - 0.62) * 2.4));
  }
  if (h < 58 && slope < 0.4 && field < 0.3) {
    return mix(grass, [150, 196, 104], Math.min(0.6, (0.3 - field) * 2.2));
  }
  return mix(grass, palette.scrub, 0.4 * n);
}

export function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

export function css(c, alpha = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;
}

// Lighting palettes: dawn gold, bright canyon noon, lamplit dusk.
export const PALETTES = {
  dawn: {
    skyTop: [62, 96, 168], skyMid: [238, 154, 102], skyLow: [255, 205, 140],
    sun: [255, 226, 160], fog: [246, 183, 130],
    deepSea: [24, 78, 110], sea: [38, 118, 148], shallow: [96, 184, 178],
    sand: [238, 205, 150], grassLow: [92, 158, 74], grassHigh: [58, 122, 66],
    scrub: [140, 160, 78], rock: [128, 112, 98], cliff: [104, 90, 82], peak: [232, 222, 208],
    cloud: [255, 228, 205],
  },
  noon: {
    skyTop: [52, 116, 196], skyMid: [140, 196, 232], skyLow: [214, 238, 248],
    sun: [255, 248, 214], fog: [190, 220, 238],
    deepSea: [18, 82, 128], sea: [30, 128, 172], shallow: [92, 200, 196],
    sand: [244, 218, 164], grassLow: [84, 166, 78], grassHigh: [46, 128, 64],
    scrub: [150, 172, 84], rock: [136, 120, 104], cliff: [110, 96, 88], peak: [238, 234, 222],
    cloud: [255, 255, 255],
  },
  dusk: {
    skyTop: [38, 42, 92], skyMid: [150, 74, 104], skyLow: [248, 138, 84],
    sun: [255, 178, 110], fog: [196, 116, 110],
    deepSea: [20, 44, 78], sea: [34, 74, 110], shallow: [70, 124, 140],
    sand: [206, 164, 122], grassLow: [62, 110, 62], grassHigh: [40, 88, 54],
    scrub: [104, 118, 66], rock: [104, 90, 86], cliff: [84, 72, 72], peak: [206, 190, 186],
    cloud: [238, 180, 178],
  },
};

// Scatter: pines on green slopes, houses in the village, clouds aloft.
// Built once from the heightfield so nothing floats or sinks.
function buildScatter() {
  const pines = [];
  for (let i = 0; i < 2600 && pines.length < 900; i++) {
    const x = (hash2(i, 7717) - 0.5) * 8600;
    const z = (hash2(3313, i) - 0.5) * 8600;
    const h = heightAt(x, z);
    if (h < 9 || h > 140 || onRunway(x, z, 130)) continue;
    if (Math.hypot(x - WORLD.village.x, z - WORLD.village.z) < 210) continue;
    pines.push({ x, z, h, s: 0.75 + hash2(i, 99) * 0.9, lean: (hash2(i, 55) - 0.5) * 0.14 });
  }
  const houses = [];
  const roofTones = [[196, 84, 60], [172, 70, 58], [210, 110, 66], [150, 84, 70]];
  for (let i = 0; i < 46; i++) {
    const ang = hash2(i, 4242) * Math.PI * 2;
    const rad = 30 + hash2(8181, i) * 185;
    const x = WORLD.village.x + Math.cos(ang) * rad;
    const z = WORLD.village.z + Math.sin(ang) * rad * 0.82;
    houses.push({
      x, z, h: heightAt(x, z), w: 12 + hash2(i, 7) * 10, d: 11 + hash2(i, 8) * 8,
      tall: 7 + hash2(i, 9) * 6, rot: (hash2(i, 10) - 0.5) * 0.9,
      roof: roofTones[i % roofTones.length],
      wall: [242 - (i % 5) * 9, 228 - (i % 4) * 8, 196 - (i % 3) * 10],
    });
  }
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({
      x: (hash2(i, 6001) - 0.5) * 11000,
      z: (hash2(6002, i) - 0.5) * 11000,
      y: 540 + hash2(i, 6003) * 340,
      s: 95 + hash2(i, 6004) * 185,
      drift: 2.2 + hash2(i, 6005) * 3.2,
    });
  }
  return { pines, houses, clouds };
}

export const SCATTER = buildScatter();
export const ISLAND_CENTRES = ISLANDS.map((i) => ({ x: i.x, z: i.z, r: i.r }));
