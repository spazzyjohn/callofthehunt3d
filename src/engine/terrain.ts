import { OUTPOST_LOCATIONS, WORLD_REGIONS } from '../data/missions';
import { HabitatType, WorldRegion } from '../types/game';

export const WORLD_SIZE = 3600;
export const HALF_WORLD = WORLD_SIZE / 2;
export const PLAYABLE_RADIUS = 1620;
export const WATER_LEVEL = -1.6;
export const LODGE_GROUND_Y = 2.6;
export const TRAINING_GROUND_Y = 2.8;

// New biome landmark anchors
export const SAVANNA_CENTER = { x: 1060, z: -140 };
export const SAVANNA_OASIS_CENTER = { x: 1085, z: -165 };
export const HIGH_ALPS_CENTER = { x: -760, z: -1040 };
export const ALPS_TARN_CENTER = { x: -715, z: -925 };
export const SWAMP_CENTER = { x: -320, z: 1060 };
export const TRAINING_ISLAND_CENTER = { x: 590, z: 700 };
export const TRAINING_SPAWN = { x: 586, z: 817 };
export const HARBOUR_BAY_CENTER = { x: 18, z: 128 };
export const HARBOUR_GROUND_Y = WATER_LEVEL + 2.05;
export const HARBOUR_DOCK_POS = { x: 18, z: 100 };
export const HARBOUR_SHOP_POS = { x: 7, z: 91 };

export function isTrainingRangeArea(x: number, z: number): boolean {
  return x >= 510 && x <= 675 && z >= 525 && z <= 865;
}

export function isTrainingBayArea(x: number, z: number): boolean {
  return Math.hypot((x - 590) * 0.9, (z - 700) * 0.72) < 285;
}

export function isHarbourArea(x: number, z: number): boolean {
  return x >= -12 && x <= 44 && z >= 76 && z <= 166;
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

// Shared scenic drinking ponds (small intimate shorelines where wildlife gather to drink)
export interface DrinkingPond {
  name: string;
  cx: number;
  cz: number;
  radius: number;
  sx: number;
  sz: number;
}

export const DRINKING_PONDS: DrinkingPond[] = [
  { name: 'Woodland Duckpond', cx: -58, cz: -58, radius: 26, sx: 1.05, sz: 0.92 },
  { name: 'Meadow Duckpond', cx: 58, cz: 52, radius: 24, sx: 0.95, sz: 1.1 },
  { name: 'Lodge View Pond', cx: -48, cz: 44, radius: 21, sx: 1.0, sz: 0.94 },
  { name: 'Briar Creek Pond', cx: -132, cz: -22, radius: 22, sx: 1.08, sz: 0.9 },
  { name: 'Prairie Tarn', cx: 610, cz: -140, radius: 46, sx: 0.9, sz: 1.1 },
  { name: 'Savanna Scrub Pool', cx: 995, cz: -52, radius: 24, sx: 1.02, sz: 0.95 },
  { name: 'Savanna Oasis', cx: SAVANNA_OASIS_CENTER.x, cz: SAVANNA_OASIS_CENTER.z, radius: 66, sx: 0.88, sz: 1.08 },
  { name: 'Alps Glacial Tarn', cx: ALPS_TARN_CENTER.x, cz: ALPS_TARN_CENTER.z, radius: 56, sx: 0.92, sz: 1.15 },
];

// River half-width: extra wide right outside the starter lodge & harbour bay, tapering gently upstream/downstream
export function riverHalfWidthAt(x: number): number {
  const lodgeWide = 1 - smoothstep(95, 290, Math.abs(x + 8));
  return 23 + lodgeWide * 10.5;
}

// Distance to winding river spline
export function distanceToRiver(x: number, z: number): number {
  const riverZ = 128 + Math.sin(x * 0.014) * 38 + Math.cos(x * 0.007) * 22;
  return Math.abs(z - riverZ);
}

// Shared Arched Timber Truss Bridge over Mossbrook River (exact perpendicular crossing & high boat clearance)
export const BRIDGE_CENTER_X = -25;
export const BRIDGE_CENTER_Z =
  128 + Math.sin(BRIDGE_CENTER_X * 0.014) * 38 + Math.cos(BRIDGE_CENTER_X * 0.007) * 22;
const BRIDGE_RIVER_SLOPE =
  Math.cos(BRIDGE_CENTER_X * 0.014) * 38 * 0.014 - Math.sin(BRIDGE_CENTER_X * 0.007) * 22 * 0.007;
export const BRIDGE_YAW = -Math.atan2(BRIDGE_RIVER_SLOPE, 1);
export const BRIDGE_HALF_LEN = 34;
export const BRIDGE_HALF_WIDTH = 3.1;
export const BRIDGE_CLEAR_PEAK_Y = WATER_LEVEL + 4.95;

export function getBridgeWorldPoint(lx: number, lz: number): [number, number] {
  const c = Math.cos(BRIDGE_YAW);
  const s = Math.sin(BRIDGE_YAW);
  return [BRIDGE_CENTER_X + lx * c + lz * s, BRIDGE_CENTER_Z - lx * s + lz * c];
}

export function getBridgeLocalCoords(x: number, z: number): { lx: number; lz: number } {
  const dx = x - BRIDGE_CENTER_X;
  const dz = z - BRIDGE_CENTER_Z;
  const c = Math.cos(BRIDGE_YAW);
  const s = Math.sin(BRIDGE_YAW);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c,
  };
}

let cachedBridgeEndNegY: number | null = null;
let cachedBridgeEndPosY: number | null = null;

export function getBridgeArchY(lz: number): number {
  if (cachedBridgeEndNegY === null || cachedBridgeEndPosY === null) {
    const [nx, nz] = getBridgeWorldPoint(0, -BRIDGE_HALF_LEN);
    const [px, pz] = getBridgeWorldPoint(0, BRIDGE_HALF_LEN);
    cachedBridgeEndNegY = groundHeightAt(nx, nz);
    cachedBridgeEndPosY = groundHeightAt(px, pz);
  }
  const u = Math.max(-1, Math.min(1, lz / BRIDGE_HALF_LEN));
  const baseLine = cachedBridgeEndNegY * (0.5 - u * 0.5) + cachedBridgeEndPosY * (0.5 + u * 0.5);
  const archBlend = Math.pow(Math.cos(u * Math.PI * 0.5), 1.25);
  const targetPeak = Math.max(baseLine + 1.15, BRIDGE_CLEAR_PEAK_Y);
  return baseLine + (targetPeak - baseLine) * archBlend;
}

export function getBridgeDeckYAt(x: number, z: number): number | null {
  const { lx, lz } = getBridgeLocalCoords(x, z);
  if (Math.abs(lx) <= BRIDGE_HALF_WIDTH && Math.abs(lz) <= BRIDGE_HALF_LEN + 0.6) {
    return getBridgeArchY(lz);
  }
  return null;
}

// Distance to dirt woodland trail loop & lodge-to-harbour marina spur
export function distanceToTrail(x: number, z: number): number {
  const dLakeTrail =
    Math.abs(z + x * 0.78 - 18) * (x > -10 && x < 130 && z > -110 && z < 45 ? 1 : 999);
  const dHarbourRoad = z >= 13 && z <= 95 ? Math.abs(x - (z - 13) * 0.08) : 999;
  const r = Math.hypot(x + 25, z - 25);
  const ringTrail = Math.abs(r - 92 + Math.sin(Math.atan2(z - 25, x + 25) * 3) * 16);
  return Math.min(dLakeTrail, dHarbourRoad, ringTrail);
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
    case 'outpost_prairie':
      return 4.2;
    case 'outpost_canyon':
      return 14.5;
    case 'outpost_basin':
      return 7.5;
    case 'outpost_training':
      return TRAINING_GROUND_Y;
    case 'outpost_savanna':
      return 4.6;
    case 'outpost_alps':
      return 26.5;
    case 'outpost_swamp':
      return WATER_LEVEL + 1.85;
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

  // Heron Lake basin (Northeast: center 175, -145) with sheltered Duck Island Bay at (168, -142)
  const dLake = Math.hypot((x - 175) * 0.86, (z + 145) * 1.06);
  if (dLake < 98) {
    const lakeFactor = 1 - smoothstep(38, 98, dLake);
    h = h * (1 - lakeFactor) + (WATER_LEVEL - 3.8) * lakeFactor;

    // Duck Island Bay crest (navigable boat water all around it, gently wadeable shore)
    const dDuckIsl = Math.hypot(x - 168, z + 142) + fbm(x * 0.06, z * 0.06, 2) * 2.2;
    if (dDuckIsl < 22) {
      const islF = 1 - smoothstep(7.5, 22, dDuckIsl);
      const duckCrest = WATER_LEVEL + 1.18 + fbm(x * 0.09, z * 0.09, 2) * 0.16;
      h = h * (1 - islF) + duckCrest * islF;
    }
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

  // Lodge View Pond (intimate drinking pond SW of starter lodge: center -48, 44)
  const dPond3 = Math.hypot((x + 48) * 1.0, (z - 44) * 0.94);
  if (dPond3 < 23) {
    const pondFactor = 1 - smoothstep(8, 23, dPond3);
    h = h * (1 - pondFactor) + (WATER_LEVEL - 1.35) * pondFactor;
  }

  // Briar Creek Pond (quiet west meadow watering hole: center -132, -22)
  const dPond4 = Math.hypot((x + 132) * 1.08, (z + 22) * 0.9);
  if (dPond4 < 25) {
    const pondFactor = 1 - smoothstep(9, 25, dPond4);
    h = h * (1 - pondFactor) + (WATER_LEVEL - 1.45) * pondFactor;
  }

  // Savanna Scrub Pool (smaller drinking hole near Golden Savanna outpost: 995, -52)
  const dPond5 = Math.hypot((x - 995) * 1.02, (z + 52) * 0.95);
  if (dPond5 < 27) {
    const pondFactor = 1 - smoothstep(10, 27, dPond5);
    h = h * (1 - pondFactor) + (WATER_LEVEL - 1.55) * pondFactor;
  }

  // Ashwood Marsh low basin & marsh duckpond (North: center 25, -315)
  const dMarsh = Math.hypot(x - 25, z + 315);
  if (dMarsh < 95) {
    const marshFactor = 1 - smoothstep(24, 95, dMarsh);
    const pondCore = dMarsh < 34 ? -1.05 * (1 - smoothstep(14, 34, dMarsh)) : 0.28;
    const targetMarsh = WATER_LEVEL + pondCore + fbm(x * 0.04, z * 0.04, 2) * 0.55;
    h = h * (1 - marshFactor) + targetMarsh * marshFactor;
  }

  // Sunlit Prairie gently rolling golden grasslands plateau (East: center 580, 40)
  const dPrairie = Math.hypot((x - 580) * 0.85, (z - 40) * 0.92);
  if (dPrairie < 280) {
    const pw = 1 - smoothstep(65, 280, dPrairie);
    const rolling = 4.2 + fbm(x * 0.005, z * 0.005, 3) * 3.8;
    h = h * (1 - pw * 0.82) + rolling * (pw * 0.82);
  }

  // Sunlit Prairie Tarn / Oasis Pond (610, -140)
  const dTarn = Math.hypot((x - 610) * 0.9, (z + 140) * 1.1);
  if (dTarn < 48) {
    const tarnF = 1 - smoothstep(14, 48, dTarn);
    h = h * (1 - tarnF) + (WATER_LEVEL - 2.4) * tarnF;
  }

  // Crimson Canyon terraced red-rock bluffs (Southwest: center -540, 520)
  const dCanyon = Math.hypot(x + 540, z - 520);
  if (dCanyon < 280) {
    const cw = 1 - smoothstep(40, 280, dCanyon);
    const nC = fbm(x * 0.009 + 7.2, z * 0.009 - 4.1, 3);
    const mesa = Math.round((Math.sqrt(nC * nC + 0.06) * 28) / 4.2) * 4.2;
    h += cw * (12 + mesa);
  }

  // Grizzly Basin sheltered deep conifer valley (Northwest far: center -640, -480)
  const dBasin = Math.hypot(x + 640, z + 480);
  if (dBasin < 260) {
    const bw = 1 - smoothstep(45, 260, dBasin);
    const rim = smoothstep(110, 235, dBasin) * 16;
    h = h * (1 - bw * 0.6) + (7.5 + rim + fbm(x * 0.012, z * 0.012, 2) * 3.2) * (bw * 0.6);
  }

  // Clover Hollow sunlit rolling northeast woods (520, -560)
  const dClover = Math.hypot(x - 520, z + 560);
  if (dClover < 260) {
    const clw = 1 - smoothstep(45, 260, dClover);
    h += clw * (4.5 + fbm(x * 0.008, z * 0.008, 2) * 4.2);
  }

  // ===== NEW BIOME 1: GOLDEN SAVANNA (East sandy plains, gentle dunes & oasis watering hole) =====
  const dSavanna = Math.hypot((x - SAVANNA_CENTER.x) * 0.88, (z - SAVANNA_CENTER.z) * 0.94);
  if (dSavanna < 380) {
    const sw = 1 - smoothstep(130, 380, dSavanna);
    const dune = Math.sin(x * 0.011 + z * 0.008) * 1.65 + fbm(x * 0.006, z * 0.006, 3) * 3.1;
    const savannaBase = 4.4 + dune;
    h = h * (1 - sw * 0.88) + savannaBase * (sw * 0.88);
    // Low dry kopje rocky outcrops on eastern rim
    const dKopje = Math.hypot(x - 1245, z + 45);
    if (dKopje < 75) {
      const kw = 1 - smoothstep(18, 75, dKopje);
      h += kw * (10.5 + fbm(x * 0.03, z * 0.03, 2) * 4.0);
    }
  }
  // Golden Savanna Oasis Watering Hole (1085, -165)
  const dOasis = Math.hypot((x - SAVANNA_OASIS_CENTER.x) * 0.88, (z - SAVANNA_OASIS_CENTER.z) * 1.08);
  if (dOasis < 68) {
    const ow = 1 - smoothstep(22, 68, dOasis);
    h = h * (1 - ow) + (WATER_LEVEL - 2.6) * ow;
  }

  // ===== NEW BIOME 2: HIGH ALPS (Dramatic towering craggy glaciated peaks + glacial tarn) =====
  const dAlps = Math.hypot((x - HIGH_ALPS_CENTER.x) * 0.9, (z - HIGH_ALPS_CENTER.z) * 0.95);
  if (dAlps < 395) {
    const aw = 1 - smoothstep(55, 395, dAlps);
    const ridgeA = Math.abs(fbm(x * 0.0075 + 2.4, z * 0.0075 - 1.9, 4));
    const ridgeB = Math.abs(fbm(x * 0.015 - 5.2, z * 0.015 + 3.1, 3));
    const sharpPeak = Math.pow(Math.max(0, 1 - ridgeA * 1.45), 1.6) * 58 + (1 - ridgeB) * 18;
    const twinPeak1 = Math.max(0, 1 - Math.hypot(x + 835, z + 1110) / 170);
    const twinPeak2 = Math.max(0, 1 - Math.hypot(x + 695, z + 1090) / 150);
    const summitBoost = (twinPeak1 * twinPeak1 * 48 + twinPeak2 * twinPeak2 * 38);
    h += aw * (26 + sharpPeak * 0.72 + summitBoost);
  }
  // Alpine Glacial Tarn (emerald meltwater lake tucked below the main cliffs)
  const dTarnAlps = Math.hypot((x - ALPS_TARN_CENTER.x) * 0.92, (z - ALPS_TARN_CENTER.z) * 1.15);
  if (dTarnAlps < 58) {
    const tw = 1 - smoothstep(18, 58, dTarnAlps);
    h = h * (1 - tw) + (WATER_LEVEL - 2.9) * tw;
  }

  // ===== NEW BIOME 3: EVERGLADES SWAMP (Wide braided bayou water channels + mossy hammocks) =====
  const dSwamp = Math.hypot((x - SWAMP_CENTER.x) * 0.88, (z - SWAMP_CENTER.z) * 0.92);
  if (dSwamp < 385) {
    const swpW = 1 - smoothstep(155, 385, dSwamp);
    const braided = Math.sin(x * 0.022 + fbm(x * 0.009, z * 0.009, 2) * 3.4) * Math.cos(z * 0.02 + fbm(x * 0.008 + 4.1, z * 0.008, 2) * 3.2);
    // Low hammock islands rise gently above water (~+0.8 to +1.8m), dark braided sloughs dip cleanly below WATER_LEVEL (~-1.1 to -2.2m)
    const swampBed =
      braided > 0.16
        ? WATER_LEVEL + 0.55 + (braided - 0.16) * 2.15 + fbm(x * 0.04, z * 0.04, 2) * 0.25
        : WATER_LEVEL - 1.35 + braided * 1.45;
    h = h * (1 - swpW * 0.94) + swampBed * (swpW * 0.94);

    // Keep Bayou Cypress Landing trail approach mostly wadeable/dry
    const dLandingApproach = Math.hypot(x + 210, z - 880);
    if (dLandingApproach < 36) {
      const lw = 1 - smoothstep(14, 36, dLandingApproach);
      h = h * (1 - lw) + (WATER_LEVEL + 1.65) * lw;
    }
  }

  // Mossbrook River channel (wider & grander outside starter lodge / harbour bay!)
  if (x > -880 && x < 780) {
    const rDist = distanceToRiver(x, z);
    const rw = riverHalfWidthAt(x);
    if (rDist < rw) {
      const riverFactor = 1 - smoothstep(rw * 0.34, rw, rDist);
      h = h * (1 - riverFactor) + (WATER_LEVEL - 1.95) * riverFactor;
    }
  }

  // Mossbrook Mini Harbour Cove ("Inside Bay") & Boat/Motor Yard off starter lodge river
  if (x > -18 && x < 50 && z > 72 && z < 172) {
    // 1. Flat dry marina yard & trail apron along the north cove bank
    const dxYard = x < -4 ? -4 - x : x > 33 ? x - 33 : 0;
    const dzYard = z < 83 ? 83 - z : z > 99 ? z - 99 : 0;
    const yardDist = Math.hypot(dxYard, dzYard);
    if (yardDist < 14) {
      const yf = 1 - smoothstep(0, 14, yardDist);
      h = h * (1 - yf) + HARBOUR_GROUND_Y * yf;
    }

    // 2. Sheltered horseshoe Inside Bay connecting directly south into Mossbrook River
    const dBay = Math.hypot((x - HARBOUR_BAY_CENTER.x) / 19.5, (z - HARBOUR_BAY_CENTER.z) / 27.5);
    if (dBay < 1.38) {
      const bayF = 1 - smoothstep(0.68, 1.38, dBay);
      const bayBed = WATER_LEVEL - 2.35;
      h = h * (1 - bayF) + bayBed * bayF;
    }

    // 3. Gently sloped gravel boat launch slipway on East cove flank (x: 25..31, z: 96..113)
    if (x >= 23.5 && x <= 32.5 && z >= 95 && z <= 115) {
      const wx = 1 - smoothstep(2.5, 4.5, Math.abs(x - 28));
      const tRamp = smoothstep(96, 113, z);
      const rampY = HARBOUR_GROUND_Y * (1 - tRamp) + (WATER_LEVEL - 1.45) * tRamp;
      h = h * (1 - wx) + rampY * wx;
    }
  }

  // Silverpine Lodge flat clearing (center 0, 0)
  const dLodge = Math.hypot(x, z);
  if (dLodge < 40) {
    const lodgeFactor = 1 - smoothstep(19, 40, dLodge);
    h = h * (1 - lodgeFactor) + LODGE_GROUND_Y * lodgeFactor;
  }

  // Flat clearing pads for the regional Quick-Travel Outposts
  for (const op of OUTPOST_LOCATIONS) {
    if (op.id === 'outpost_lodge' || op.id === 'outpost_training') continue;
    const isAlpsOutpost = op.id === 'outpost_alps';
    const outerR = isAlpsOutpost ? 38 : 20;
    const innerR = isAlpsOutpost ? 13 : 8.5;
    const dOp = Math.hypot(x - op.x, z - op.z);
    if (dOp < outerR) {
      const f = 1 - smoothstep(innerR, outerR, dOp);
      h = h * (1 - f) + outpostBaseHeight(op.id) * f;
    }
  }

  // Offshore Pinecrest Bay & Training Range Island (x ~ 590, z ~ 700, completely surrounded by open water)
  const bayDist = Math.hypot((x - 590) * 0.88, (z - 700) * 0.72);
  const inIslandCore = x >= 522 && x <= 658 && z >= 542 && z <= 848;
  const dxIsl = x < 538 ? 538 - x : x > 642 ? x - 642 : 0;
  const dzIsl = z < 556 ? 556 - z : z > 834 ? z - 834 : 0;
  const islEdgeDist = Math.hypot(dxIsl, dzIsl) + fbm(x * 0.035, z * 0.035, 2) * 4.5;

  if (bayDist < 310) {
    const bayW = 1 - smoothstep(170, 310, bayDist);
    // Deep channel separating island cleanly from mainland
    const seaBed = WATER_LEVEL - 4.4 + fbm(x * 0.02, z * 0.02, 2) * 0.6;
    h = h * (1 - bayW) + seaBed * bayW;
  }

  if (islEdgeDist < 34 || inIslandCore) {
    const islRise = 1 - smoothstep(4, 34, Math.max(0, islEdgeDist));
    h = h * (1 - islRise) + TRAINING_GROUND_Y * islRise;
    // Earthen backstop berm behind the 250m North target line (z: 546..558)
    if (x > 538 && x < 626 && z >= 546 && z <= 560) {
      const berm = Math.sin(Math.min(1, Math.max(0, (z - 546) / 14)) * Math.PI);
      h += berm * 4.8;
    }
  }

  // Natural outer mountain perimeter ring (> 1520m), opening into coastal bay behind Training Island
  const dOrigin = Math.hypot(x, z);
  if (dOrigin > 1520 && bayDist >= 260) {
    const bayEase = smoothstep(260, 340, bayDist);
    const rimFactor = smoothstep(1520, 1740, dOrigin) * bayEase;
    h += rimFactor * (68 + Math.abs(fbm(x * 0.015, z * 0.015, 2)) * 34);
  }

  // Prevent random dry mountain/valley pockets from dipping below WATER_LEVEL
  // and creating invisible water barriers where no water surface exists.
  if (!isDesignatedWaterBasin(x, z) && h < WATER_LEVEL + 0.45) {
    h = WATER_LEVEL + 0.45;
  }

  return h;
}

/**
 * True only inside intentionally carved lakes, ponds, marshes, river channel, or Pinecrest Bay.
 * Ensures terrain pockets in mountains never masquerade as invisible water.
 */
export function isDesignatedWaterBasin(x: number, z: number): boolean {
  // Heron Lake
  if (Math.abs(x - 175) < 115 && Math.abs(z + 145) < 94) {
    const dx = (x - 175) * 0.86;
    const dz = (z + 145) * 1.06;
    if (dx * dx + dz * dz < 9604) return true;
  }

  // Woodland Duckpond
  if (Math.abs(x + 58) < 28 && Math.abs(z + 58) < 32) {
    const dx = (x + 58) * 1.05;
    const dz = (z + 58) * 0.92;
    if (dx * dx + dz * dz < 784) return true;
  }

  // Meadow Duckpond
  if (Math.abs(x - 58) < 29 && Math.abs(z - 52) < 25) {
    const dx = (x - 58) * 0.95;
    const dz = (z - 52) * 1.1;
    if (dx * dx + dz * dz < 676) return true;
  }

  // Ashwood Marsh
  if (Math.abs(x - 25) < 95 && Math.abs(z + 315) < 95) {
    const dx = x - 25;
    const dz = z + 315;
    if (dx * dx + dz * dz < 9025) return true;
  }

  // Sunlit Prairie Tarn
  if (Math.abs(x - 610) < 55 && Math.abs(z + 140) < 45) {
    const dx = (x - 610) * 0.9;
    const dz = (z + 140) * 1.1;
    if (dx * dx + dz * dz < 2304) return true;
  }

  // Lodge View Pond (-48, 44)
  if (Math.abs(x + 48) < 26 && Math.abs(z - 44) < 26) {
    const dx = (x + 48) * 1.0;
    const dz = (z - 44) * 0.94;
    if (dx * dx + dz * dz < 576) return true;
  }

  // Briar Creek Pond (-132, -22)
  if (Math.abs(x + 132) < 28 && Math.abs(z + 22) < 28) {
    const dx = (x + 132) * 1.08;
    const dz = (z + 22) * 0.9;
    if (dx * dx + dz * dz < 676) return true;
  }

  // Savanna Scrub Pool (995, -52)
  if (Math.abs(x - 995) < 30 && Math.abs(z + 52) < 30) {
    const dx = (x - 995) * 1.02;
    const dz = (z + 52) * 0.95;
    if (dx * dx + dz * dz < 784) return true;
  }

  // Mossbrook River channel (wider outside starter lodge & harbour bay!)
  if (x > -880 && x < 780 && z > 32 && z < 224 && distanceToRiver(x, z) < riverHalfWidthAt(x) + 1.5) return true;

  // Mossbrook Mini Harbour Inside Bay Cove
  if (x > -9 && x < 45 && z > 94 && z < 166) {
    const dx = (x - HARBOUR_BAY_CENTER.x) / 19.5;
    const dz = (z - HARBOUR_BAY_CENTER.z) / 27.5;
    if (dx * dx + dz * dz < 1.85) return true;
  }

  // Offshore Pinecrest Bay & Training Range waters
  if (x > 235 && x < 945 && z > 265 && z < 1135) {
    const dx = (x - 590) * 0.88;
    const dz = (z - 700) * 0.72;
    if (dx * dx + dz * dz < 96100) return true;
  }

  // Golden Savanna Oasis Watering Hole
  if (Math.abs(x - SAVANNA_OASIS_CENTER.x) < 78 && Math.abs(z - SAVANNA_OASIS_CENTER.z) < 65) {
    const dx = (x - SAVANNA_OASIS_CENTER.x) * 0.88;
    const dz = (z - SAVANNA_OASIS_CENTER.z) * 1.08;
    if (dx * dx + dz * dz < 4624) return true;
  }

  // High Alps Glacial Tarn
  if (Math.abs(x - ALPS_TARN_CENTER.x) < 64 && Math.abs(z - ALPS_TARN_CENTER.z) < 52) {
    const dx = (x - ALPS_TARN_CENTER.x) * 0.92;
    const dz = (z - ALPS_TARN_CENTER.z) * 1.15;
    if (dx * dx + dz * dz < 3364) return true;
  }

  // Everglades Bayou braided swamp water basin
  if (Math.abs(x - SWAMP_CENTER.x) < 420 && Math.abs(z - SWAMP_CENTER.z) < 410) {
    const dx = (x - SWAMP_CENTER.x) * 0.88;
    const dz = (z - SWAMP_CENTER.z) * 0.92;
    if (dx * dx + dz * dz < 144400) return true;
  }

  return false;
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
  return isDesignatedWaterBasin(x, z) && groundHeightAt(x, z) < WATER_LEVEL - 0.15;
}

export function getSurfaceTypeAt(x: number, z: number): 'water' | 'mud' | 'rock' | 'grass' | 'wood' {
  if (Math.abs(x) < 15 && z > -10 && z < 11) return 'wood';
  const y = groundHeightAt(x, z);
  if (y < WATER_LEVEL + 0.12) return 'water';
  const [, ny] = groundNormalAt(x, z);
  if (ny < 0.82 || y > 22) return 'rock';
  if (
    distanceToTrail(x, z) < 2.8 ||
    Math.hypot(x - 25, z + 315) < 62 ||
    Math.hypot((x - SAVANNA_CENTER.x) * 0.88, (z - SAVANNA_CENTER.z) * 0.94) < 280 ||
    Math.hypot((x - SWAMP_CENTER.x) * 0.88, (z - SWAMP_CENTER.z) * 0.92) < 260
  ) {
    return 'mud';
  }
  return 'grass';
}

export function getHabitatAt(x: number, z: number): HabitatType {
  if (Math.hypot((x - SWAMP_CENTER.x) * 0.88, (z - SWAMP_CENTER.z) * 0.92) < 330) return 'swamp';
  if (Math.hypot((x - SAVANNA_CENTER.x) * 0.88, (z - SAVANNA_CENTER.z) * 0.94) < 335) return 'savanna';
  if (Math.hypot((x - HIGH_ALPS_CENTER.x) * 0.9, (z - HIGH_ALPS_CENTER.z) * 0.95) < 335) return 'alpine';
  if (Math.hypot(x - 175, z + 145) < 130 || Math.hypot(x - 610, z + 140) < 55) return 'lake';
  if (Math.hypot(x - 25, z + 315) < 130) return 'marsh';
  if (
    Math.hypot(x - 215, z - 215) < 170 ||
    Math.hypot(x + 275, z + 275) < 140 ||
    Math.hypot(x + 540, z - 520) < 250 ||
    groundHeightAt(x, z) > 17
  ) {
    return 'mountain';
  }
  if (
    Math.hypot(x + 195, z + 125) < 175 ||
    Math.hypot(x + 640, z + 480) < 240 ||
    Math.hypot(x - 520, z + 560) < 240 ||
    (x < -40 && z < 55)
  ) {
    return 'forest';
  }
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
