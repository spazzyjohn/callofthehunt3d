import { OUTPOST_LOCATIONS, WORLD_REGIONS } from '../data/missions';
import { HabitatType, WorldRegion } from '../types/game';

export const WORLD_SIZE = 1280;
export const HALF_WORLD = WORLD_SIZE / 2;
export const PLAYABLE_RADIUS = 560;
export const WATER_LEVEL = -1.6;
export const LODGE_GROUND_Y = 2.6;
export const TRAINING_GROUND_Y = 3.2;
export const TRAINING_SPAWN = { x: -4, z: 306 };

export function isTrainingRangeArea(x: number, z: number): boolean {
  return x >= -44 && x <= 56 && z >= 292 && z <= 544;
}

function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * (valueNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.04;
    amp *= 0.48;
  }
  return val;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Distance to winding river spline
export function distanceToRiver(x: number, z: number): number {
  const riverZ = 128 + Math.sin(x * 0.014) * 38 + Math.cos(x * 0.007) * 22;
  return Math.abs(z - riverZ);
}

// Distance to dirt woodland trail loop
export function distanceToTrail(x: number, z: number): number {
  const dLakeTrail =
    Math.abs(z + x * 0.78 - 18) * (x > -10 && x < 130 && z > -110 && z < 45 ? 1 : 999);
  const r = Math.hypot(x + 25, z - 25);
  const ringTrail = Math.abs(r - 92 + Math.sin(Math.atan2(z - 25, x + 25) * 3) * 16);
  return Math.min(dLakeTrail, ringTrail);
}

// Deterministic pad heights for remote regional outposts so cabins sit flush on level earth
function outpostBaseHeight(outpostId: string): number {
  switch (outpostId) {
    case 'outpost_pines':
      return 6.8;
    case 'outpost_lake':
      return 1.8;
    case 'outpost_marsh':
      return 1.5;
    case 'outpost_ridge':
      return 20.5;
    default:
      return LODGE_GROUND_Y;
  }
}

export function groundHeightAt(x: number, z: number): number {
  // Base rolling hills
  let h = 3.4 + fbm(x * 0.0046 + 4.1, z * 0.0046 - 2.3, 4) * 11.5;
  h += fbm(x * 0.017, z * 0.017, 2) * 1.85;

  // Cragstone Ridge (Southeast mountains: center 215, 215)
  const dRidge = Math.hypot(x - 215, z - 215);
  if (dRidge < 215) {
    const ridgeWeight = 1 - smoothstep(32, 215, dRidge);
    const n = fbm(x * 0.011, z * 0.011, 3);
    const crag = Math.sqrt(n * n + 0.04) * 26;
    h += ridgeWeight * (21 + crag);
  }

  // Frostpeak Heights (Northwest high alpine crag & snowline: center -275, -275)
  const dFrost = Math.hypot(x + 275, z + 275);
  if (dFrost < 165) {
    const frostWeight = 1 - smoothstep(25, 165, dFrost);
    const nF = fbm(x * 0.013 + 3.1, z * 0.013 - 1.7, 3);
    const alpine = Math.sqrt(nF * nF + 0.04) * 21;
    h += frostWeight * (24 + alpine);
  }

  // Whispering Pines gentle rise (Northwest forest: center -195, -125)
  const dPines = Math.hypot(x + 195, z + 125);
  if (dPines < 165) {
    const w = 1 - smoothstep(28, 165, dPines);
    h += w * 6.5;
  }

  // Heron Lake basin (Northeast: center 175, -145)
  const dLake = Math.hypot((x - 175) * 0.86, (z + 145) * 1.06);
  if (dLake < 98) {
    const lakeFactor = 1 - smoothstep(38, 98, dLake);
    h = h * (1 - lakeFactor) + (WATER_LEVEL - 3.8) * lakeFactor;
  }

  // Woodland Duckpond (near Lodge NW trail: center -58, -58)
  const dPond1 = Math.hypot((x + 58) * 1.05, (z + 58) * 0.92);
  if (dPond1 < 28) {
    const pondFactor = 1 - smoothstep(10, 28, dPond1);
    h = h * (1 - pondFactor) + (WATER_LEVEL - 1.4) * pondFactor;
  }

  // Meadow Duckpond (near Mossbrook South-East: center 58, 52)
  const dPond2 = Math.hypot((x - 58) * 0.95, (z - 52) * 1.1);
  if (dPond2 < 26) {
    const pondFactor = 1 - smoothstep(9, 26, dPond2);
    h = h * (1 - pondFactor) + (WATER_LEVEL - 1.3) * pondFactor;
  }

  // Ashwood Marsh low basin & marsh duckpond (North: center 25, -315)
  const dMarsh = Math.hypot(x - 25, z + 315);
  if (dMarsh < 95) {
    const marshFactor = 1 - smoothstep(24, 95, dMarsh);
    const pondCore = dMarsh < 34 ? -1.05 * (1 - smoothstep(14, 34, dMarsh)) : 0.28;
    const targetMarsh = WATER_LEVEL + pondCore + fbm(x * 0.04, z * 0.04, 2) * 0.55;
    h = h * (1 - marshFactor) + targetMarsh * marshFactor;
  }

  // Mossbrook River channel (cutting across south meadow)
  if (x > -420 && x < 380) {
    const rDist = distanceToRiver(x, z);
    if (rDist < 19) {
      const riverFactor = 1 - smoothstep(5.0, 19, rDist);
      h = h * (1 - riverFactor) + (WATER_LEVEL - 1.65) * riverFactor;
    }
  }

  // Silverpine Lodge flat clearing (center 0, 0)
  const dLodge = Math.hypot(x, z);
  if (dLodge < 40) {
    const lodgeFactor = 1 - smoothstep(19, 40, dLodge);
    h = h * (1 - lodgeFactor) + LODGE_GROUND_Y * lodgeFactor;
  }

  // Flat clearing pads for the 4 regional Quick-Travel Outposts
  for (const op of OUTPOST_LOCATIONS) {
    if (op.id === 'outpost_lodge') continue;
    const dOp = Math.hypot(x - op.x, z - op.z);
    if (dOp < 20) {
      const f = 1 - smoothstep(8.5, 20, dOp);
      h = h * (1 - f) + outpostBaseHeight(op.id) * f;
    }
  }

  // Training Grounds Shooting Range & Clay Pigeon Terrace (x: -36..48, z: 298..536)
  if (x > -52 && x < 64 && z > 286 && z < 548) {
    const dx = x < -32 ? -32 - x : x > 48 ? x - 48 : 0;
    const dz = z < 298 ? 298 - z : z > 532 ? z - 532 : 0;
    const edgeDist = Math.hypot(dx, dz);
    if (edgeDist < 16) {
      const f = 1 - smoothstep(0, 16, edgeDist);
      h = h * (1 - f) + TRAINING_GROUND_Y * f;
    }
    // Natural earthen backstop berm behind the 220m target line (z: 534..544)
    if (x > -34 && x < 24 && z >= 532 && z <= 545) {
      const berm = Math.sin(Math.min(1, Math.max(0, (z - 532) / 13)) * Math.PI);
      h += berm * 4.4;
    }
  }

  // Natural outer mountain perimeter ring (> 515m)
  const dOrigin = Math.hypot(x, z);
  if (dOrigin > 510) {
    const rimFactor = smoothstep(510, 625, dOrigin);
    h += rimFactor * (48 + Math.abs(fbm(x * 0.018, z * 0.018, 2)) * 24);
  }

  return h;
}

export function groundNormalAt(x: number, z: number): [number, number, number] {
  const e = 0.7;
  const hL = groundHeightAt(x - e, z);
  const hR = groundHeightAt(x + e, z);
  const hD = groundHeightAt(x, z - e);
  const hU = groundHeightAt(x, z + e);
  const nx = hL - hR;
  const ny = 2 * e;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function isWaterAt(x: number, z: number): boolean {
  return groundHeightAt(x, z) < WATER_LEVEL - 0.15;
}

export function getSurfaceTypeAt(x: number, z: number): 'water' | 'mud' | 'rock' | 'grass' | 'wood' {
  if (Math.abs(x) < 15 && z > -10 && z < 11) return 'wood';
  const y = groundHeightAt(x, z);
  if (y < WATER_LEVEL + 0.12) return 'water';
  const [, ny] = groundNormalAt(x, z);
  if (ny < 0.82 || y > 19) return 'rock';
  if (distanceToTrail(x, z) < 2.8 || Math.hypot(x - 25, z + 315) < 62) return 'mud';
  return 'grass';
}

export function getHabitatAt(x: number, z: number): HabitatType {
  if (Math.hypot(x - 175, z + 145) < 115) return 'lake';
  if (Math.hypot(x - 25, z + 315) < 108) return 'marsh';
  if (
    Math.hypot(x - 215, z - 215) < 150 ||
    Math.hypot(x + 275, z + 275) < 120 ||
    groundHeightAt(x, z) > 17
  ) {
    return 'mountain';
  }
  if (Math.hypot(x + 195, z + 125) < 155 || (x < -40 && z < 55)) return 'forest';
  return 'meadow';
}

export function getRegionAt(x: number, z: number): WorldRegion | null {
  for (const r of WORLD_REGIONS) {
    if (Math.hypot(x - r.centerX, z - r.centerZ) <= r.radius) {
      return r;
    }
  }
  return null;
}
