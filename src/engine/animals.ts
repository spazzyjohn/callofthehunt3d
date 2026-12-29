import * as THREE from 'three';
import { SPECIES_MAP } from '../data/species';
import {
  AnatomicalZone,
  AnimalBehaviorState,
  FurVariation,
  SpeciesId,
  TaxidermyPose,
} from '../types/game';
import { groundHeightAt } from './terrain';

export interface AnimalSkeletonRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  neckUpper: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  tail: THREE.Group;
  tailTip: THREE.Group;
  earL: THREE.Group;
  earR: THREE.Group;
  wingL: THREE.Group;
  wingOuterL: THREE.Group;
  wingR: THREE.Group;
  wingOuterR: THREE.Group;
  legFL: THREE.Group;
  kneeFL: THREE.Group;
  ankleFL: THREE.Group;
  legFR: THREE.Group;
  kneeFR: THREE.Group;
  ankleFR: THREE.Group;
  legBL: THREE.Group;
  kneeBL: THREE.Group;
  ankleBL: THREE.Group;
  legBR: THREE.Group;
  kneeBR: THREE.Group;
  ankleBR: THREE.Group;
  hitMeshes: { mesh: THREE.Object3D; zone: AnatomicalZone }[];
  setXrayMode: (enabled: boolean, hitZones?: AnatomicalZone[]) => void;
  setCastShadow: (cast: boolean) => void;
  applyAnimation: (
    state: AnimalBehaviorState,
    phase: number,
    dt: number,
    headLookYaw: number,
    headLookPitch: number,
    isWounded?: boolean
  ) => void;
  applyTaxidermyPose: (pose: TaxidermyPose, headOnly?: boolean) => void;
}

export interface RagdollNode {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  radius: number;
}

export interface ArticulatedRagdoll {
  active: boolean;
  settled: boolean;
  timer: number;
  chest: RagdollNode;
  pelvis: RagdollNode;
  head: RagdollNode;
  footFL: RagdollNode;
  footFR: RagdollNode;
  footBL: RagdollNode;
  footBR: RagdollNode;
  bodyLength: number;
  legLength: number;
  update: (dt: number, rig: AnimalSkeletonRig) => void;
}

interface LoftRing {
  x?: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  topPinch?: number;
  bottomFlat?: number;
}

const GEOM_CACHE = new Map<string, THREE.BufferGeometry>();
const MAT_CACHE = new Map<string, THREE.MeshPhysicalMaterial>();
const ANIMAL_QUALITY_MATS: { mat: THREE.MeshPhysicalMaterial; isFeather: boolean; baseRoughness: number }[] = [];
let currentAnimalQuality: 'low' | 'medium' | 'high' | 'ultra' = 'high';

export interface AnimalPbrTexturePack {
  furDetail: THREE.Texture;
  furNormal: THREE.Texture;
  furRoughness: THREE.Texture;
  featherDetail: THREE.Texture;
  featherNormal: THREE.Texture;
  antlerNormal: THREE.Texture;
}

let activePbrPack: AnimalPbrTexturePack | null = null;

const SHARED_EYE_MAT = new THREE.MeshStandardMaterial({
  color: 0x0b0a09,
  roughness: 0.06,
  metalness: 0.42,
  flatShading: false,
});
const SHARED_AMBER_EYE_MAT = new THREE.MeshStandardMaterial({
  color: 0xb97c1e,
  roughness: 0.1,
  metalness: 0.25,
  flatShading: false,
});
const SHARED_NOSE_MAT = new THREE.MeshStandardMaterial({
  color: 0x1a1514,
  roughness: 0.2,
  metalness: 0.08,
  flatShading: false,
});
const SHARED_HOOF_MAT = new THREE.MeshStandardMaterial({
  color: 0x221d1a,
  roughness: 0.42,
  metalness: 0.08,
  flatShading: false,
});
const SHARED_ANTLER_MAT = new THREE.MeshStandardMaterial({
  color: 0xc8b89b,
  roughness: 0.56,
  metalness: 0.03,
  normalScale: new THREE.Vector2(0.85, 0.85),
  flatShading: false,
});
const SHARED_ANTLER_BURR_MAT = new THREE.MeshStandardMaterial({
  color: 0x5d4b37,
  roughness: 0.82,
  metalness: 0.02,
  normalScale: new THREE.Vector2(1.15, 1.15),
  flatShading: false,
});
const SHARED_HORN_MAT = new THREE.MeshStandardMaterial({
  color: 0x524538,
  roughness: 0.48,
  metalness: 0.05,
  normalScale: new THREE.Vector2(1.05, 1.05),
  flatShading: false,
});
const SHARED_BLACK_HORN_MAT = new THREE.MeshStandardMaterial({
  color: 0x221d1a,
  roughness: 0.44,
  metalness: 0.08,
  normalScale: new THREE.Vector2(0.9, 0.9),
  flatShading: false,
});
const SHARED_BEAK_GOLD_MAT = new THREE.MeshStandardMaterial({
  color: 0xdca529,
  roughness: 0.36,
  metalness: 0.06,
  flatShading: false,
});
const SHARED_TUSK_MAT = new THREE.MeshStandardMaterial({
  color: 0xede5d0,
  roughness: 0.32,
  metalness: 0.06,
  flatShading: false,
});

export function setAnimalPbrTextures(pack: AnimalPbrTexturePack): void {
  activePbrPack = pack;
  SHARED_ANTLER_MAT.normalMap = pack.antlerNormal;
  SHARED_ANTLER_MAT.needsUpdate = true;
  SHARED_ANTLER_BURR_MAT.normalMap = pack.antlerNormal;
  SHARED_ANTLER_BURR_MAT.needsUpdate = true;
  SHARED_HORN_MAT.normalMap = pack.antlerNormal;
  SHARED_HORN_MAT.needsUpdate = true;
  SHARED_BLACK_HORN_MAT.normalMap = pack.antlerNormal;
  SHARED_BLACK_HORN_MAT.needsUpdate = true;

  for (const entry of ANIMAL_QUALITY_MATS) {
    entry.mat.map = entry.isFeather ? pack.featherDetail : pack.furDetail;
    entry.mat.normalMap = entry.isFeather ? pack.featherNormal : pack.furNormal;
    entry.mat.roughnessMap = entry.isFeather ? null : pack.furRoughness;
    entry.mat.needsUpdate = true;
  }
}

const XRAY_BODY_MAT = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.FrontSide,
  uniforms: {
    uRimColor: { value: new THREE.Color(0x38bdf8) },
    uCoreColor: { value: new THREE.Color(0x0b2538) },
  },
  vertexShader: `
    varying vec3 vViewNormal;
    varying vec3 vViewPos;
    void main() {
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      vViewPos = -mvPos.xyz;
      vViewNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: `
    uniform vec3 uRimColor;
    uniform vec3 uCoreColor;
    varying vec3 vViewNormal;
    varying vec3 vViewPos;
    void main() {
      vec3 N = normalize(vViewNormal);
      vec3 V = normalize(vViewPos);
      float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
      float fresnel = pow(1.0 - ndv, 1.85);
      vec3 col = mix(uCoreColor, uRimColor, fresnel * 0.92);
      float alpha = mix(0.08, 0.56, fresnel);
      gl_FragColor = vec4(col, alpha);
    }
  `,
});

const XRAY_BONE_MAT = new THREE.MeshBasicMaterial({
  color: 0xdbe7f0,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
});

export function setAnimalMaterialsQuality(quality: 'low' | 'medium' | 'high' | 'ultra'): void {
  currentAnimalQuality = quality;
  const normalAmt = quality === 'ultra' ? 1.1 : quality === 'high' ? 0.9 : quality === 'medium' ? 0.6 : 0.0;
  const sheenAmt = quality === 'ultra' ? 0.42 : quality === 'high' ? 0.3 : quality === 'medium' ? 0.14 : 0.0;
  for (const entry of ANIMAL_QUALITY_MATS) {
    entry.mat.flatShading = false;
    entry.mat.roughness = quality === 'low' ? Math.max(0.84, entry.baseRoughness) : entry.baseRoughness;
    entry.mat.normalScale.set(normalAmt * (entry.isFeather ? 1.15 : 1.0), normalAmt * (entry.isFeather ? 1.15 : 1.0));
    entry.mat.sheen = entry.isFeather ? sheenAmt * 0.45 : sheenAmt;
    entry.mat.needsUpdate = true;
  }
}

function getFacetedMat(
  hex: string,
  roughness = 0.8,
  shadeShift = 0,
  isFeather = false
): THREE.MeshPhysicalMaterial {
  const key = `${hex}_${roughness.toFixed(2)}_${shadeShift.toFixed(2)}_${isFeather ? 'fth' : 'fur'}`;
  const cached = MAT_CACHE.get(key);
  if (cached) return cached;
  const col = new THREE.Color(hex);
  if (shadeShift !== 0) {
    col.offsetHSL(0, shadeShift * 0.04, shadeShift);
  }
  const sheenCol = col.clone().lerp(new THREE.Color(0xf6ecd8), 0.45);
  const normalAmt =
    currentAnimalQuality === 'ultra' ? 1.1 : currentAnimalQuality === 'high' ? 0.9 : currentAnimalQuality === 'medium' ? 0.6 : 0.0;
  const sheenAmt =
    currentAnimalQuality === 'ultra' ? 0.42 : currentAnimalQuality === 'high' ? 0.3 : currentAnimalQuality === 'medium' ? 0.14 : 0.0;

  const mat = new THREE.MeshPhysicalMaterial({
    color: col,
    map: activePbrPack ? (isFeather ? activePbrPack.featherDetail : activePbrPack.furDetail) : null,
    normalMap: activePbrPack ? (isFeather ? activePbrPack.featherNormal : activePbrPack.furNormal) : null,
    normalScale: new THREE.Vector2(normalAmt * (isFeather ? 1.15 : 1.0), normalAmt * (isFeather ? 1.15 : 1.0)),
    roughnessMap: activePbrPack && !isFeather ? activePbrPack.furRoughness : null,
    roughness: currentAnimalQuality === 'low' ? Math.max(0.84, roughness) : roughness,
    metalness: 0.02,
    sheen: isFeather ? sheenAmt * 0.45 : sheenAmt,
    sheenRoughness: isFeather ? 0.55 : 0.72,
    sheenColor: sheenCol,
    flatShading: false,
  });
  MAT_CACHE.set(key, mat);
  ANIMAL_QUALITY_MATS.push({ mat, isFeather, baseRoughness: roughness });
  return mat;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function catmullRomScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function resampleLoftRings(rings: LoftRing[], isXray: boolean): LoftRing[] {
  if (isXray || rings.length < 2) return rings;
  const out: LoftRing[] = [];
  if (rings.length === 2) {
    const a = rings[0];
    const b = rings[1];
    const steps = 4;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      // Gentle convex mid-belly bulge so 2-ring lofts (tails/beaks/feet) read organic instead of cone frustums
      const swell = 1.0 + Math.sin(t * Math.PI) * 0.07;
      out.push({
        x: THREE.MathUtils.lerp(a.x ?? 0, b.x ?? 0, t),
        y: THREE.MathUtils.lerp(a.y, b.y, t),
        z: THREE.MathUtils.lerp(a.z, b.z, t),
        rx: Math.max(0.0005, THREE.MathUtils.lerp(a.rx, b.rx, t) * swell),
        ry: Math.max(0.0005, THREE.MathUtils.lerp(a.ry, b.ry, t) * swell),
        topPinch: THREE.MathUtils.lerp(a.topPinch ?? 1, b.topPinch ?? 1, t),
        bottomFlat: THREE.MathUtils.lerp(a.bottomFlat ?? 1, b.bottomFlat ?? 1, t),
      });
    }
    return out;
  }
  const subPerSeg = rings.length >= 5 ? 2 : 3;
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[Math.max(0, i - 1)];
    const r1 = rings[i];
    const r2 = rings[i + 1];
    const r3 = rings[Math.min(rings.length - 1, i + 2)];
    for (let s = 0; s < subPerSeg; s++) {
      const t = s / subPerSeg;
      out.push({
        x: catmullRomScalar(r0.x ?? 0, r1.x ?? 0, r2.x ?? 0, r3.x ?? 0, t),
        y: catmullRomScalar(r0.y, r1.y, r2.y, r3.y, t),
        z: catmullRomScalar(r0.z, r1.z, r2.z, r3.z, t),
        rx: Math.max(0.0005, catmullRomScalar(r0.rx, r1.rx, r2.rx, r3.rx, t)),
        ry: Math.max(0.0005, catmullRomScalar(r0.ry, r1.ry, r2.ry, r3.ry, t)),
        topPinch: THREE.MathUtils.clamp(
          catmullRomScalar(r0.topPinch ?? 1, r1.topPinch ?? 1, r2.topPinch ?? 1, r3.topPinch ?? 1, t),
          0.35,
          1.35
        ),
        bottomFlat: THREE.MathUtils.clamp(
          catmullRomScalar(r0.bottomFlat ?? 1, r1.bottomFlat ?? 1, r2.bottomFlat ?? 1, r3.bottomFlat ?? 1, t),
          0.35,
          1.35
        ),
      });
    }
  }
  out.push(rings[rings.length - 1]);
  return out;
}

/**
 * Builds a smooth indexed organic loft along an interpolated Catmull-Rom sequence of cross-section rings,
 * with seamless cylindrical UVs for PBR fur/feather textures and isolated end-cap normals.
 */
function buildSculptedLoft(
  cacheKey: string,
  rings: LoftRing[],
  sides = 10,
  capStart = true,
  capEnd = true
): THREE.BufferGeometry {
  const existing = GEOM_CACHE.get(cacheKey);
  if (existing) return existing;

  const isXray = cacheKey.startsWith('xb_') || cacheKey.includes('xray');
  const smoothRings = resampleLoftRings(rings, isXray);
  const useSides = isXray ? Math.max(8, sides) : Math.max(16, Math.round(sides * 1.45));
  const rowLen = useSides + 1;

  // Measure arc length along centerline for non-stretched UV v-coordinates
  const vCoords: number[] = [0];
  let totalLen = 0;
  for (let r = 1; r < smoothRings.length; r++) {
    const prev = smoothRings[r - 1];
    const cur = smoothRings[r];
    totalLen += Math.hypot((cur.x ?? 0) - (prev.x ?? 0), cur.y - prev.y, cur.z - prev.z);
    vCoords.push(totalLen);
  }
  const avgR =
    smoothRings.reduce((acc, r) => acc + (r.rx + r.ry) * 0.5, 0) / Math.max(1, smoothRings.length);
  const vScale = Math.max(0.2, totalLen) > 0.001 ? 1 / Math.max(0.15, avgR * 3.8) : 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < smoothRings.length; r++) {
    const ring = smoothRings[r];
    const pinch = ring.topPinch ?? 1.0;
    const flatBot = ring.bottomFlat ?? 1.0;
    const cx = ring.x ?? 0;
    const vUv = vCoords[r] * vScale;
    for (let i = 0; i <= useSides; i++) {
      const uUv = i / useSides;
      const ang = uUv * Math.PI * 2;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);
      let px = sinA * ring.rx;
      let py = cosA * ring.ry;
      if (cosA > 0.15 && pinch !== 1.0) {
        const w = (cosA - 0.15) / 0.85;
        px *= THREE.MathUtils.lerp(1.0, pinch, w * w * (3 - 2 * w));
      }
      if (cosA < -0.15 && flatBot !== 1.0) {
        const w = (-cosA - 0.15) / 0.85;
        py *= THREE.MathUtils.lerp(1.0, flatBot, w * w * (3 - 2 * w));
      }
      positions.push(cx + px, ring.y + py, ring.z);
      uvs.push(uUv, vUv);
    }
  }

  for (let r = 0; r < smoothRings.length - 1; r++) {
    const rA = r * rowLen;
    const rB = (r + 1) * rowLen;
    for (let i = 0; i < useSides; i++) {
      const a = rA + i;
      const b = rA + i + 1;
      const c = rB + i + 1;
      const d = rB + i;
      indices.push(a, d, c, a, c, b);
    }
  }

  // Isolated vertex cap fans so flat cap normals never pinch or crease organic body silhouettes
  if (capStart && smoothRings.length > 0) {
    const r0 = smoothRings[0];
    const cx = r0.x ?? 0;
    const centerIdx = positions.length / 3;
    positions.push(cx, r0.y, r0.z);
    uvs.push(0.5, 0.5);
    const rimStart = positions.length / 3;
    for (let i = 0; i <= useSides; i++) {
      const src = i * 3;
      positions.push(positions[src], positions[src + 1], positions[src + 2]);
      const a = (i / useSides) * Math.PI * 2;
      uvs.push(0.5 + Math.sin(a) * 0.45, 0.5 + Math.cos(a) * 0.45);
    }
    for (let i = 0; i < useSides; i++) {
      indices.push(centerIdx, rimStart + i, rimStart + i + 1);
    }
  }

  if (capEnd && smoothRings.length > 0) {
    const rl = smoothRings[smoothRings.length - 1];
    const cx = rl.x ?? 0;
    const baseOffset = (smoothRings.length - 1) * rowLen;
    const centerIdx = positions.length / 3;
    positions.push(cx, rl.y, rl.z);
    uvs.push(0.5, 0.5);
    const rimStart = positions.length / 3;
    for (let i = 0; i <= useSides; i++) {
      const src = (baseOffset + i) * 3;
      positions.push(positions[src], positions[src + 1], positions[src + 2]);
      const a = (i / useSides) * Math.PI * 2;
      uvs.push(0.5 + Math.sin(a) * 0.45, 0.5 + Math.cos(a) * 0.45);
    }
    for (let i = 0; i < useSides; i++) {
      indices.push(centerIdx, rimStart + i + 1, rimStart + i);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  GEOM_CACHE.set(cacheKey, geom);
  return geom;
}

/**
 * Builds a smooth anatomical muscular limb segment from y=0 to y=-length with seamless UVs.
 */
function buildLimbGeom(
  cacheKey: string,
  topRx: number,
  topRz: number,
  botRx: number,
  botRz: number,
  length: number,
  sides = 10
): THREE.BufferGeometry {
  const existing = GEOM_CACHE.get(cacheKey);
  if (existing) return existing;

  const isXray = cacheKey.startsWith('xb_');
  const useSides = isXray ? Math.max(8, sides) : Math.max(14, Math.round(sides * 1.4));
  const rowLen = useSides + 1;

  // Anatomical 7-ring muscle taper: soft shoulder/hip collar, thick upper belly, tendon taper, rounded condyle
  const profile: [number, number, number][] = [
    [0.03, 0.94, 0.96],
    [-0.08, 1.04, 1.08],
    [-0.28, 1.08, 1.12],
    [-0.5, 1.02, 1.05],
    [-0.72, 0.95, 0.98],
    [-0.9, 0.98, 1.01],
    [-1.0, 0.95, 0.97],
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const avgR = Math.max(0.015, (topRx + topRz + botRx + botRz) * 0.25);

  for (let r = 0; r < profile.length; r++) {
    const [tY, mx, mz] = profile[r];
    const lerpT = Math.max(0, Math.min(1, -tY));
    const rx = THREE.MathUtils.lerp(topRx, botRx, lerpT) * mx;
    const rz = THREE.MathUtils.lerp(topRz, botRz, lerpT) * mz;
    const py = tY * length;
    const vUv = (lerpT * length) / (avgR * 3.8);
    for (let i = 0; i <= useSides; i++) {
      const uUv = i / useSides;
      const a = uUv * Math.PI * 2;
      positions.push(Math.sin(a) * rx, py, Math.cos(a) * rz);
      uvs.push(uUv, vUv);
    }
  }

  for (let r = 0; r < profile.length - 1; r++) {
    const rA = r * rowLen;
    const rB = (r + 1) * rowLen;
    for (let i = 0; i < useSides; i++) {
      indices.push(rA + i, rB + i, rB + i + 1, rA + i, rB + i + 1, rA + i + 1);
    }
  }

  // Isolated top & bottom caps
  const topC = positions.length / 3;
  positions.push(0, 0.03 * length, 0);
  uvs.push(0.5, 0.5);
  const topRim = positions.length / 3;
  for (let i = 0; i <= useSides; i++) {
    const sIdx = i * 3;
    positions.push(positions[sIdx], positions[sIdx + 1], positions[sIdx + 2]);
    uvs.push(0.5, 0.5);
  }
  for (let i = 0; i < useSides; i++) {
    indices.push(topC, topRim + i + 1, topRim + i);
  }

  const botBase = (profile.length - 1) * rowLen;
  const botC = positions.length / 3;
  positions.push(0, -length, 0);
  uvs.push(0.5, 0.5);
  const botRim = positions.length / 3;
  for (let i = 0; i <= useSides; i++) {
    const sIdx = (botBase + i) * 3;
    positions.push(positions[sIdx], positions[sIdx + 1], positions[sIdx + 2]);
    uvs.push(0.5, 0.5);
  }
  for (let i = 0; i < useSides; i++) {
    indices.push(botC, botRim + i, botRim + i + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  GEOM_CACHE.set(cacheKey, geom);
  return geom;
}

function buildFacetedTubeCurve(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  sides = 8
): THREE.BufferGeometry {
  const useSides = Math.max(10, sides + 2);
  const rowLen = useSides + 1;
  const resampled: THREE.Vector3[] =
    points.length >= 2
      ? new THREE.CatmullRomCurve3(points).getPoints(Math.max(10, points.length * 3))
      : points;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  let lastNormal = new THREE.Vector3(1, 0, 0);

  for (let idx = 0; idx < resampled.length; idx++) {
    const p = resampled[idx];
    if (idx === 0) tangent.copy(resampled[1]).sub(p).normalize();
    else if (idx === resampled.length - 1) tangent.copy(p).sub(resampled[idx - 1]).normalize();
    else tangent.copy(resampled[idx + 1]).sub(resampled[idx - 1]).normalize();

    if (idx === 0) {
      const ref = Math.abs(tangent.dot(up)) > 0.92 ? new THREE.Vector3(1, 0, 0) : up;
      normal.crossVectors(tangent, ref).normalize();
    } else {
      // Parallel-transport frame prevents sudden twisting along curving horns/antlers
      normal.copy(lastNormal).addScaledVector(tangent, -lastNormal.dot(tangent));
      if (normal.lengthSq() < 1e-4) {
        const ref = Math.abs(tangent.dot(up)) > 0.92 ? new THREE.Vector3(1, 0, 0) : up;
        normal.crossVectors(tangent, ref);
      }
      normal.normalize();
    }
    lastNormal.copy(normal);
    binormal.crossVectors(tangent, normal).normalize();

    const t = idx / Math.max(1, resampled.length - 1);
    const radius = THREE.MathUtils.lerp(rStart, rEnd, t);
    for (let s = 0; s <= useSides; s++) {
      const uUv = s / useSides;
      const a = uUv * Math.PI * 2;
      positions.push(
        p.x + (normal.x * Math.cos(a) + binormal.x * Math.sin(a)) * radius,
        p.y + (normal.y * Math.cos(a) + binormal.y * Math.sin(a)) * radius,
        p.z + (normal.z * Math.cos(a) + binormal.z * Math.sin(a)) * radius
      );
      uvs.push(uUv, t * 2.4);
    }
  }

  for (let r = 0; r < resampled.length - 1; r++) {
    const rA = r * rowLen;
    const rB = (r + 1) * rowLen;
    for (let s = 0; s < useSides; s++) {
      indices.push(rA + s, rB + s, rB + s + 1, rA + s, rB + s + 1, rA + s + 1);
    }
  }

  const endP = resampled[resampled.length - 1];
  const endBase = (resampled.length - 1) * rowLen;
  const endC = positions.length / 3;
  positions.push(endP.x, endP.y, endP.z);
  uvs.push(0.5, 1);
  for (let s = 0; s < useSides; s++) {
    indices.push(endC, endBase + s, endBase + s + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function buildAntlerSet(
  speciesId: SpeciesId,
  antlerSeed: number,
  scale: number,
  s: number
): THREE.Group {
  const group = new THREE.Group();
  const rnd = seededRand(antlerSeed);
  const tineJitter = (amt = 0.08) => (rnd() - 0.5) * amt;

  const createHalf = (side: -1 | 1): THREE.Group => {
    const sideGrp = new THREE.Group();

    const burr = new THREE.Mesh(
      buildSculptedLoft(`antler_burr_${speciesId}`, [
        { y: -0.008 * s, z: 0, rx: 0.032 * s, ry: 0.032 * s },
        { y: 0.016 * s, z: 0, rx: 0.027 * s, ry: 0.027 * s },
      ], 8),
      SHARED_ANTLER_BURR_MAT
    );
    burr.position.set(side * 0.052 * s, 0, -0.008 * s);
    sideGrp.add(burr);

    const addBeam = (pts: THREE.Vector3[], r0: number, r1: number) => {
      const m = new THREE.Mesh(buildFacetedTubeCurve(pts, r0, r1, 7), SHARED_ANTLER_MAT);
      sideGrp.add(m);
    };

    if (speciesId === 'muntjac') {
      addBeam(
        [
          new THREE.Vector3(side * 0.04 * s, 0, -0.02 * s),
          new THREE.Vector3(side * 0.06 * s, 0.09 * s, -0.04 * s),
          new THREE.Vector3(side * 0.05 * s, 0.16 * s, -0.07 * s),
        ],
        0.015 * s,
        0.005 * s
      );
      return sideGrp;
    }

    if (speciesId === 'roe_deer') {
      addBeam(
        [
          new THREE.Vector3(side * 0.045 * s, 0, 0),
          new THREE.Vector3(side * 0.07 * s, 0.12 * s, -0.02 * s),
          new THREE.Vector3(side * 0.08 * s, 0.25 * s, 0.01 * s),
          new THREE.Vector3(side * 0.06 * s, 0.34 * s, -0.02 * s),
        ],
        0.019 * s,
        0.005 * s
      );
      addBeam(
        [
          new THREE.Vector3(side * 0.072 * s, 0.15 * s, 0),
          new THREE.Vector3(side * 0.05 * s, 0.24 * s, 0.08 * s),
        ],
        0.011 * s,
        0.004 * s
      );
      addBeam(
        [
          new THREE.Vector3(side * 0.078 * s, 0.22 * s, -0.01 * s),
          new THREE.Vector3(side * 0.1 * s, 0.31 * s, -0.06 * s),
        ],
        0.01 * s,
        0.004 * s
      );
      return sideGrp;
    }

    if (speciesId === 'white_tailed_deer') {
      addBeam(
        [
          new THREE.Vector3(side * 0.05 * s, 0, -0.01 * s),
          new THREE.Vector3(side * (0.14 + tineJitter(0.03)) * s, 0.14 * s, -0.07 * s),
          new THREE.Vector3(side * 0.22 * s, 0.26 * s, 0.04 * s),
          new THREE.Vector3(side * 0.18 * s, 0.31 * s, 0.21 * s),
          new THREE.Vector3(side * 0.1 * s, 0.32 * s, 0.32 * s),
        ],
        0.022 * s,
        0.006 * s
      );
      // Iconic vertical tines rising off forward-swept main beam
      [0.14, 0.24, 0.32].forEach((tz, idx) => {
        const bx = side * (0.21 - idx * 0.03) * s;
        const by = (0.24 + idx * 0.035) * s;
        const bz = (tz - 0.1) * s;
        addBeam(
          [
            new THREE.Vector3(bx, by, bz),
            new THREE.Vector3(bx * 0.94, by + (0.18 - idx * 0.03) * s, bz + 0.02 * s),
          ],
          0.013 * s,
          0.004 * s
        );
      });
      // Brow tine
      addBeam(
        [
          new THREE.Vector3(side * 0.09 * s, 0.08 * s, -0.04 * s),
          new THREE.Vector3(side * 0.07 * s, 0.18 * s, 0.03 * s),
        ],
        0.012 * s,
        0.004 * s
      );
      return sideGrp;
    }

    if (speciesId === 'moose') {
      // Massive outward stalks expanding into sculpted angular palmate paddles
      addBeam(
        [
          new THREE.Vector3(side * 0.07 * s, 0, -0.01 * s),
          new THREE.Vector3(side * 0.26 * s, 0.06 * s, -0.04 * s),
          new THREE.Vector3(side * 0.44 * s, 0.16 * s, -0.02 * s),
        ],
        0.032 * s,
        0.024 * s
      );
      const palm = new THREE.Mesh(
        buildSculptedLoft(
          `moose_palm_${side}`,
          [
            { y: 0.08 * s, z: -0.04 * s, rx: 0.12 * s, ry: 0.025 * s },
            { y: 0.19 * s, z: 0.01 * s, rx: 0.24 * s, ry: 0.028 * s },
            { y: 0.29 * s, z: 0.06 * s, rx: 0.22 * s, ry: 0.022 * s },
            { y: 0.36 * s, z: -0.02 * s, rx: 0.12 * s, ry: 0.016 * s },
          ],
          6
        ),
        SHARED_ANTLER_MAT
      );
      palm.position.set(side * 0.46 * s, 0.04 * s, 0);
      palm.rotation.set(0.22, side * 0.38, -side * 0.36);
      sideGrp.add(palm);

      for (let t = 0; t < 6; t++) {
        const a = -0.7 + (t / 5) * 1.45;
        const tx = side * (0.42 + Math.cos(a) * 0.18) * s;
        const ty = (0.28 + Math.sin(a) * 0.06 + (t % 2) * 0.03) * s;
        const tz = (0.12 - t * 0.048) * s;
        addBeam(
          [
            new THREE.Vector3(tx, ty - 0.04 * s, tz),
            new THREE.Vector3(tx + side * 0.06 * s, ty + 0.12 * s, tz + 0.05 * s),
          ],
          0.014 * s,
          0.004 * s
        );
      }
      return sideGrp;
    }

    if (speciesId === 'fallow_deer') {
      addBeam(
        [
          new THREE.Vector3(side * 0.05 * s, 0, 0),
          new THREE.Vector3(side * 0.14 * s, 0.16 * s, -0.06 * s),
          new THREE.Vector3(side * 0.24 * s, 0.36 * s, -0.09 * s),
        ],
        0.02 * s,
        0.014 * s
      );
      const blade = new THREE.Mesh(
        buildSculptedLoft(
          `fallow_palm_${side}`,
          [
            { y: 0.26 * s, z: -0.08 * s, rx: 0.045 * s, ry: 0.014 * s },
            { y: 0.4 * s, z: -0.1 * s, rx: 0.11 * s, ry: 0.015 * s },
            { y: 0.52 * s, z: -0.08 * s, rx: 0.075 * s, ry: 0.012 * s },
          ],
          6
        ),
        SHARED_ANTLER_MAT
      );
      blade.position.x = side * 0.22 * s;
      blade.rotation.y = side * 0.35;
      blade.rotation.z = -side * 0.24;
      sideGrp.add(blade);
      return sideGrp;
    }

    // Sweeping branching rack: Red Deer, Elk, Reindeer, Sika Deer
    const reach =
      speciesId === 'elk'
        ? 1.32
        : speciesId === 'reindeer'
        ? 1.18
        : speciesId === 'red_deer'
        ? 1.12
        : 0.88;
    const beamPts = [
      new THREE.Vector3(side * 0.055 * s, 0, 0),
      new THREE.Vector3(side * 0.15 * s, 0.16 * reach * s, -0.11 * reach * s),
      new THREE.Vector3(side * 0.26 * s, 0.35 * reach * s, -0.25 * reach * s),
      new THREE.Vector3(side * (0.29 + tineJitter()) * s, 0.55 * reach * s, -0.32 * reach * s),
      new THREE.Vector3(side * 0.22 * s, 0.72 * reach * s, -0.22 * reach * s),
    ];
    addBeam(beamPts, 0.025 * s, 0.006 * s);

    // Brow & Bez tines sweeping cleanly forward
    addBeam(
      [
        new THREE.Vector3(side * 0.09 * s, 0.08 * reach * s, -0.04 * s),
        new THREE.Vector3(side * 0.08 * s, 0.14 * reach * s, 0.12 * reach * s),
        new THREE.Vector3(side * 0.06 * s, 0.24 * reach * s, 0.19 * reach * s),
      ],
      0.014 * s,
      0.004 * s
    );
    addBeam(
      [
        new THREE.Vector3(side * 0.18 * s, 0.22 * reach * s, -0.14 * reach * s),
        new THREE.Vector3(side * 0.22 * s, 0.38 * reach * s, 0.02 * reach * s),
      ],
      0.013 * s,
      0.004 * s
    );
    addBeam(
      [
        new THREE.Vector3(side * 0.27 * s, 0.44 * reach * s, -0.27 * reach * s),
        new THREE.Vector3(side * 0.34 * s, 0.62 * reach * s, -0.1 * reach * s),
      ],
      0.012 * s,
      0.004 * s
    );
    if (speciesId === 'red_deer' || speciesId === 'elk') {
      // Royal crown forks
      addBeam(
        [
          new THREE.Vector3(side * 0.25 * s, 0.62 * reach * s, -0.28 * reach * s),
          new THREE.Vector3(side * 0.36 * s, 0.77 * reach * s, -0.34 * reach * s),
        ],
        0.01 * s,
        0.004 * s
      );
    }
    return sideGrp;
  };

  group.add(createHalf(-1), createHalf(1));
  group.scale.setScalar(THREE.MathUtils.clamp(scale, 0.72, 1.35));
  return group;
}

function buildHornsSet(speciesId: SpeciesId, antlerScale: number, gender: 'Male' | 'Female', s: number): THREE.Group {
  const group = new THREE.Group();
  const gScale = gender === 'Male' ? 1.0 : speciesId === 'bighorn_sheep' ? 0.38 : 0.76;

  const createHorn = (side: -1 | 1): THREE.Mesh => {
    if (speciesId === 'bighorn_sheep') {
      const pts: THREE.Vector3[] = [];
      const steps = 10;
      const maxAng = gender === 'Male' ? Math.PI * 1.48 : Math.PI * 0.62;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const a = t * maxAng;
        const sx = side * (0.065 + Math.sin(a * 0.6) * 0.145 * gScale) * s;
        const sy = (0.02 + Math.sin(a) * 0.16 * gScale - (a > Math.PI ? (a - Math.PI) * 0.08 * gScale : 0)) * s;
        const sz = (-0.01 - Math.sin(a * 0.85) * 0.22 * gScale + Math.max(0, -Math.cos(a)) * 0.18 * gScale) * s;
        pts.push(new THREE.Vector3(sx, sy, sz));
      }
      return new THREE.Mesh(
        buildFacetedTubeCurve(pts, 0.056 * gScale * s, 0.01 * s, 8),
        SHARED_HORN_MAT
      );
    }
    if (speciesId === 'mountain_goat') {
      const pts = [
        new THREE.Vector3(side * 0.042 * s, 0, -0.01 * s),
        new THREE.Vector3(side * 0.055 * gScale * s, 0.095 * gScale * s, -0.025 * s),
        new THREE.Vector3(side * 0.068 * gScale * s, 0.18 * gScale * s, -0.075 * s),
        new THREE.Vector3(side * 0.072 * gScale * s, 0.22 * gScale * s, -0.14 * s),
      ];
      return new THREE.Mesh(
        buildFacetedTubeCurve(pts, 0.022 * gScale * s, 0.004 * s, 7),
        SHARED_BLACK_HORN_MAT
      );
    }
    if (speciesId === 'pronghorn') {
      const pts = [
        new THREE.Vector3(side * 0.052 * s, 0, 0),
        new THREE.Vector3(side * 0.075 * gScale * s, 0.11 * gScale * s, -0.01 * s),
        new THREE.Vector3(side * 0.095 * gScale * s, 0.21 * gScale * s, -0.03 * s),
        new THREE.Vector3(side * 0.058 * gScale * s, 0.26 * gScale * s, -0.09 * s),
      ];
      return new THREE.Mesh(
        buildFacetedTubeCurve(pts, 0.026 * gScale * s, 0.005 * s, 7),
        SHARED_BLACK_HORN_MAT
      );
    }
    // American Bison thick upward & inward curved dark horns
    const pts = [
      new THREE.Vector3(side * 0.09 * s, 0, 0),
      new THREE.Vector3(side * 0.17 * gScale * s, 0.04 * gScale * s, 0.01 * s),
      new THREE.Vector3(side * 0.21 * gScale * s, 0.13 * gScale * s, 0.03 * s),
      new THREE.Vector3(side * 0.16 * gScale * s, 0.23 * gScale * s, 0.04 * s),
    ];
    return new THREE.Mesh(
      buildFacetedTubeCurve(pts, 0.036 * gScale * s, 0.007 * s, 8),
      SHARED_BLACK_HORN_MAT
    );
  };

  group.add(createHorn(-1), createHorn(1));
  group.scale.setScalar(THREE.MathUtils.clamp(antlerScale, 0.78, 1.32));
  return group;
}

export function buildArticulatedAnimal(
  speciesId: SpeciesId,
  gender: 'Male' | 'Female',
  fur: FurVariation,
  antlerSeed: number,
  antlerScale: number,
  _spottedFurMap?: THREE.Texture,
  disableShadows = false
): AnimalSkeletonRig {
  const spec = SPECIES_MAP[speciesId];
  const s = spec.bodyScale * (gender === 'Male' ? 1.04 : 0.94);

  const root = new THREE.Group();
  const hips = new THREE.Group();
  const spine = new THREE.Group();
  const chest = new THREE.Group();
  const neck = new THREE.Group();
  const neckUpper = new THREE.Group();
  const head = new THREE.Group();
  const jaw = new THREE.Group();
  const tail = new THREE.Group();
  const tailTip = new THREE.Group();
  const earL = new THREE.Group();
  const earR = new THREE.Group();
  const wingL = new THREE.Group();
  const wingOuterL = new THREE.Group();
  const wingR = new THREE.Group();
  const wingOuterR = new THREE.Group();
  const legFL = new THREE.Group();
  const kneeFL = new THREE.Group();
  const ankleFL = new THREE.Group();
  const legFR = new THREE.Group();
  const kneeFR = new THREE.Group();
  const ankleFR = new THREE.Group();
  const legBL = new THREE.Group();
  const kneeBL = new THREE.Group();
  const ankleBL = new THREE.Group();
  const legBR = new THREE.Group();
  const kneeBR = new THREE.Group();
  const ankleBR = new THREE.Group();

  const isBird = spec.category === 'bird';
  // Smooth organic PBR fur (mammals) or scalloped plumage feathers (birds)
  const primaryMat = getFacetedMat(fur.primaryHex, isBird ? 0.72 : 0.8, 0, isBird);
  const backMat = getFacetedMat(fur.primaryHex, isBird ? 0.74 : 0.82, -0.055, isBird);
  const secondaryMat = getFacetedMat(fur.secondaryHex, isBird ? 0.75 : 0.83, 0, isBird);
  const bellyMat = getFacetedMat(fur.bellyHex, isBird ? 0.74 : 0.84, 0.02, isBird);
  const accentMat = getFacetedMat(fur.accentHex || fur.bellyHex, isBird ? 0.7 : 0.79, 0, isBird);

  const isDeer = spec.category === 'deer';
  const isBison = speciesId === 'bison';
  const isBear = speciesId === 'brown_bear' || speciesId === 'black_bear';
  const isCougar = speciesId === 'mountain_lion' || speciesId === 'bobcat';
  const isBighorn =
    speciesId === 'bighorn_sheep' || speciesId === 'mountain_goat' || speciesId === 'pronghorn';
  const isWolfOrFox =
    speciesId === 'grey_wolf' ||
    speciesId === 'red_fox' ||
    speciesId === 'arctic_fox' ||
    speciesId === 'coyote';
  const isBoar = speciesId === 'wild_boar';
  const isRabbitOrHare = speciesId === 'rabbit' || speciesId === 'european_hare';
  const isBadgerOrMarten = speciesId === 'european_badger' || speciesId === 'pine_marten';
  const isPlantigrade = isBear || isBadgerOrMarten || isRabbitOrHare;

  const hitMeshes: { mesh: THREE.Object3D; zone: AnatomicalZone }[] = [];
  const allVisMeshes: { mesh: THREE.Mesh; origMat: THREE.Material | THREE.Material[] }[] = [];
  const organMeshes: { mesh: THREE.Mesh; zone: AnatomicalZone; xrayMat: THREE.MeshBasicMaterial }[] = [];
  const xrayOnlyMeshes: THREE.Object3D[] = [];

  const regVis = (mesh: THREE.Mesh, zone: AnatomicalZone, castShadow = !disableShadows) => {
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    allVisMeshes.push({ mesh, origMat: mesh.material });
    hitMeshes.push({ mesh, zone });
    return mesh;
  };

  const addXrayBone = (
    parent: THREE.Object3D,
    geom: THREE.BufferGeometry,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0]
  ) => {
    const m = new THREE.Mesh(geom, XRAY_BONE_MAT);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.visible = false;
    m.renderOrder = 22;
    parent.add(m);
    xrayOnlyMeshes.push(m);
    return m;
  };

  const addOrgan = (
    parent: THREE.Object3D,
    geom: THREE.BufferGeometry,
    pos: [number, number, number],
    zone: AnatomicalZone,
    colorHex: number,
    rot: [number, number, number] = [0, 0, 0]
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      visible: false,
      depthTest: false,
      transparent: true,
      opacity: 0.92,
    });
    const m = new THREE.Mesh(geom, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.renderOrder = 35;
    parent.add(m);
    hitMeshes.push({ mesh: m, zone });
    organMeshes.push({ mesh: m, zone, xrayMat: mat });
    return m;
  };

  // Sculpted taxidermy shoulder-cut collar hidden until wall-plaque mode
  let bustCollar: THREE.Mesh | null = null;

  if (isBird) {
    // =========================================================================
    // STYLIZED SCULPTED LOW-POLY BIRDS (Duck, Goose, Pheasant, Pigeon, Eagle)
    // =========================================================================
    const isGoose = speciesId === 'canada_goose' || speciesId === 'snow_goose';
    const isPheasant = speciesId === 'pheasant';
    const isTurkey = speciesId === 'wild_turkey';
    const isEagle = speciesId === 'golden_eagle';
    const isDuck = speciesId === 'mallard_duck';

    const standH = isGoose ? 0.42 * s : isTurkey ? 0.44 * s : isEagle ? 0.36 * s : 0.25 * s;
    hips.position.set(0, standH, 0);
    hips.userData.baseY = standH;
    root.add(hips);
    hips.add(spine);
    spine.add(chest);
    chest.position.set(0, 0.04 * s, 0.14 * s);

    const torsoLen = isGoose ? 0.38 * s : isEagle ? 0.34 * s : 0.27 * s;
    const torsoW = isGoose ? 0.16 * s : isEagle ? 0.15 * s : 0.13 * s;
    const torsoGeom = buildSculptedLoft(
      `bird_torso_v3_${speciesId}`,
      [
        { y: -0.02 * s, z: -torsoLen * 0.64, rx: torsoW * 0.36, ry: torsoW * 0.34 },
        { y: -0.008 * s, z: -torsoLen * 0.38, rx: torsoW * 0.72, ry: torsoW * 0.6, bottomFlat: 0.9 },
        { y: 0.004 * s, z: -torsoLen * 0.08, rx: torsoW * 0.95, ry: torsoW * 0.8, bottomFlat: 0.88, topPinch: 0.88 },
        { y: 0.016 * s, z: torsoLen * 0.18, rx: torsoW * 0.99, ry: torsoW * 0.88, topPinch: 0.85 },
        { y: 0.028 * s, z: torsoLen * 0.42, rx: torsoW * 0.82, ry: torsoW * 0.78, topPinch: 0.84 },
        { y: 0.044 * s, z: torsoLen * 0.6, rx: torsoW * 0.56, ry: torsoW * 0.6 },
      ],
      14
    );
    const torsoMesh = regVis(new THREE.Mesh(torsoGeom, primaryMat), 'lungs');
    torsoMesh.position.set(0, 0, -0.06 * s);
    chest.add(torsoMesh);

    // Rich dorsal mantle plumage along bird back
    const mantleGeom = buildSculptedLoft(
      `bird_mantle_v3_${speciesId}`,
      [
        { y: torsoW * 0.46, z: -torsoLen * 0.42, rx: torsoW * 0.42, ry: torsoW * 0.16, topPinch: 0.75 },
        { y: torsoW * 0.62, z: -torsoLen * 0.02, rx: torsoW * 0.64, ry: torsoW * 0.22, topPinch: 0.72 },
        { y: torsoW * 0.58, z: torsoLen * 0.32, rx: torsoW * 0.52, ry: torsoW * 0.18, topPinch: 0.75 },
      ],
      10
    );
    const mantleMesh = regVis(new THREE.Mesh(mantleGeom, backMat), 'lungs');
    mantleMesh.position.set(0, 0.01 * s, -0.06 * s);
    chest.add(mantleMesh);

    const keelGeom = buildSculptedLoft(
      `bird_keel_v3_${speciesId}`,
      [
        { y: -torsoW * 0.45, z: -torsoLen * 0.32, rx: torsoW * 0.52, ry: torsoW * 0.3 },
        { y: -torsoW * 0.56, z: torsoLen * 0.06, rx: torsoW * 0.78, ry: torsoW * 0.45 },
        { y: -torsoW * 0.46, z: torsoLen * 0.34, rx: torsoW * 0.68, ry: torsoW * 0.38 },
        { y: -torsoW * 0.3, z: torsoLen * 0.52, rx: torsoW * 0.46, ry: torsoW * 0.28 },
      ],
      12
    );
    const keelMat = isPheasant ? secondaryMat : isDuck && gender === 'Male' ? accentMat : bellyMat;
    chest.add(regVis(new THREE.Mesh(keelGeom, keelMat), 'heart'));

    // Organs & Avian Sternum/Spine inside bird chest for X-Ray
    addXrayBone(
      chest,
      buildSculptedLoft(`xray_bird_keel_${speciesId}`, [
        { y: -torsoW * 0.2, z: -torsoLen * 0.26, rx: 0.012 * s, ry: 0.018 * s },
        { y: -torsoW * 0.28, z: torsoLen * 0.14, rx: 0.014 * s, ry: 0.032 * s },
        { y: -torsoW * 0.14, z: torsoLen * 0.38, rx: 0.01 * s, ry: 0.016 * s },
      ], 6),
      [0, 0, -0.02 * s]
    );
    addXrayBone(
      chest,
      buildSculptedLoft(`xray_bird_spine_${speciesId}`, [
        { y: 0.045 * s, z: -torsoLen * 0.42, rx: 0.014 * s, ry: 0.014 * s },
        { y: 0.055 * s, z: torsoLen * 0.36, rx: 0.016 * s, ry: 0.016 * s },
      ], 6),
      [0, 0, -0.04 * s]
    );
    addOrgan(
      chest,
      buildSculptedLoft(`org_bird_heart_v2_${speciesId}`, [
        { y: -0.008 * s, z: -0.035 * s, rx: 0.026 * s, ry: 0.028 * s },
        { y: 0.004 * s, z: 0.005 * s, rx: 0.042 * s, ry: 0.044 * s },
        { y: 0.012 * s, z: 0.038 * s, rx: 0.024 * s, ry: 0.024 * s },
      ], 8),
      [0, -0.01 * s, 0.06 * s],
      'heart',
      0xe11d48
    );
    for (const side of [-1, 1] as const) {
      addOrgan(
        chest,
        buildSculptedLoft(`org_bird_lung_v2_${speciesId}_${side}`, [
          { y: 0, z: -0.065 * s, rx: 0.028 * s, ry: 0.026 * s },
          { y: 0.006 * s, z: -0.005 * s, rx: 0.038 * s, ry: 0.036 * s },
          { y: 0.002 * s, z: 0.048 * s, rx: 0.026 * s, ry: 0.028 * s },
        ], 8),
        [side * 0.034 * s, 0.024 * s, 0],
        'lungs',
        0xf472b6
      );
    }

    // Tail Fan
    tail.position.set(0, 0.02 * s, -torsoLen * 0.52);
    hips.add(tail);
    const tailLen = isPheasant ? 0.62 * s : isTurkey ? 0.42 * s : isEagle ? 0.36 * s : 0.22 * s;
    const tailW = isPheasant ? 0.055 * s : isTurkey ? 0.26 * s : isEagle ? 0.14 * s : 0.09 * s;
    const tailGeom = buildSculptedLoft(
      `bird_tail_v3_${speciesId}`,
      [
        { y: 0, z: 0, rx: tailW * 0.45, ry: 0.018 * s },
        { y: isTurkey ? 0.12 * s : 0.012 * s, z: -tailLen * 0.38, rx: tailW * 0.85, ry: 0.015 * s },
        { y: isTurkey ? 0.22 * s : 0.018 * s, z: -tailLen * 0.72, rx: isPheasant ? tailW * 0.55 : tailW * 1.12, ry: 0.011 * s },
        { y: isTurkey ? 0.28 * s : 0.02 * s, z: -tailLen, rx: isPheasant ? tailW * 0.2 : tailW * 1.24, ry: 0.008 * s },
      ],
      10
    );
    const tailMesh = regVis(new THREE.Mesh(tailGeom, isGoose || isEagle || isTurkey ? secondaryMat : backMat), 'flesh');
    tail.add(tailMesh);

    // Neck & Head
    const neckLen = isGoose ? 0.38 * s : isDuck ? 0.17 * s : isEagle ? 0.15 * s : 0.14 * s;
    neck.position.set(0, 0.05 * s, torsoLen * 0.45);
    chest.add(neck);
    neck.add(neckUpper);
    neckUpper.position.set(0, neckLen * 0.52, 0.02 * s);

    const neckGeom = buildSculptedLoft(
      `bird_neck_v3_${speciesId}`,
      [
        { y: -0.01 * s, z: -0.01 * s, rx: 0.068 * s, ry: 0.068 * s },
        { y: neckLen * 0.32, z: 0.01 * s, rx: 0.054 * s, ry: 0.054 * s },
        { y: neckLen * 0.65, z: 0.026 * s, rx: 0.047 * s, ry: 0.047 * s },
        { y: neckLen, z: 0.045 * s, rx: 0.043 * s, ry: 0.043 * s },
      ],
      12
    );
    const neckMat = isGoose || (isDuck && gender === 'Male') || isPheasant ? secondaryMat : primaryMat;
    neck.add(regVis(new THREE.Mesh(neckGeom, neckMat), 'neck'));

    if (isDuck && gender === 'Male') {
      const collar = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            'duck_collar_v3',
            [
              { y: 0, z: 0, rx: 0.055 * s, ry: 0.055 * s },
              { y: 0.022 * s, z: 0, rx: 0.053 * s, ry: 0.053 * s },
            ],
            12
          ),
          getFacetedMat('#f2efe8', 0.78)
        ),
        'neck'
      );
      collar.position.set(0, neckLen * 0.28, 0.01 * s);
      neck.add(collar);
    }

    head.position.set(0, neckLen * 0.5, 0.025 * s);
    neckUpper.add(head);

    const skullGeom = buildSculptedLoft(
      `bird_head_v3_${speciesId}`,
      [
        { y: -0.002 * s, z: -0.058 * s, rx: 0.04 * s, ry: 0.042 * s },
        { y: 0.01 * s, z: -0.016 * s, rx: 0.053 * s, ry: 0.052 * s, topPinch: 0.85 },
        { y: 0.012 * s, z: 0.024 * s, rx: 0.048 * s, ry: 0.046 * s, topPinch: 0.8 },
        { y: -0.004 * s, z: 0.064 * s, rx: 0.034 * s, ry: 0.034 * s },
      ],
      12
    );
    const headMat =
      isEagle
        ? secondaryMat // golden nape highlight
        : isGoose || (isDuck && gender === 'Male') || isPheasant
        ? secondaryMat
        : primaryMat;
    head.add(regVis(new THREE.Mesh(skullGeom, headMat), 'brain'));
    addOrgan(
      head,
      buildSculptedLoft(`org_bird_brain_${speciesId}`, [
        { y: 0, z: -0.024 * s, rx: 0.025 * s, ry: 0.024 * s },
        { y: 0.004 * s, z: 0.018 * s, rx: 0.022 * s, ry: 0.02 * s },
      ], 7),
      [0, 0.008 * s, 0],
      'brain',
      0xfbbf24
    );

    if (isGoose) {
      const chinStrap = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            'goose_chinstrap_v2',
            [
              { y: -0.025 * s, z: -0.01 * s, rx: 0.056 * s, ry: 0.022 * s },
              { y: -0.005 * s, z: 0.025 * s, rx: 0.054 * s, ry: 0.02 * s },
            ],
            8
          ),
          accentMat
        ),
        'brain'
      );
      head.add(chinStrap);
    }

    if ((isPheasant || isTurkey) && gender === 'Male') {
      const wattle = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `bird_wattle_v2_${speciesId}`,
            [
              { y: 0, z: -0.01 * s, rx: (isTurkey ? 0.042 : 0.055) * s, ry: (isTurkey ? 0.048 : 0.024) * s },
              { y: isTurkey ? -0.045 * s : 0, z: 0.03 * s, rx: (isTurkey ? 0.032 : 0.052) * s, ry: 0.022 * s },
            ],
            8
          ),
          accentMat
        ),
        'brain'
      );
      wattle.position.y = isTurkey ? -0.01 * s : 0.005 * s;
      head.add(wattle);
    }

    // Beak / Bill
    const beakGeom = isEagle
      ? buildSculptedLoft(
          'beak_eagle_v2',
          [
            { y: 0.0, z: 0, rx: 0.028 * s, ry: 0.032 * s },
            { y: 0.002 * s, z: 0.048 * s, rx: 0.016 * s, ry: 0.025 * s },
            { y: -0.024 * s, z: 0.072 * s, rx: 0.004 * s, ry: 0.008 * s },
          ],
          6
        )
      : isDuck || isGoose
      ? buildSculptedLoft(
          `beak_waterfowl_v2_${speciesId}`,
          [
            { y: 0, z: 0, rx: 0.032 * s, ry: 0.02 * s, bottomFlat: 0.6 },
            { y: -0.006 * s, z: 0.055 * s, rx: 0.028 * s, ry: 0.012 * s, bottomFlat: 0.5 },
            { y: -0.008 * s, z: 0.088 * s, rx: 0.018 * s, ry: 0.008 * s },
          ],
          8
        )
      : buildSculptedLoft(
          `beak_cone_v2_${speciesId}`,
          [
            { y: 0, z: 0, rx: 0.02 * s, ry: 0.018 * s },
            { y: -0.003 * s, z: 0.026 * s, rx: 0.011 * s, ry: 0.01 * s },
            { y: -0.005 * s, z: 0.052 * s, rx: 0.004 * s, ry: 0.004 * s },
          ],
          6
        );
    const beakMat = isEagle || isDuck ? SHARED_BEAK_GOLD_MAT : SHARED_NOSE_MAT;
    const beakMesh = regVis(new THREE.Mesh(beakGeom, beakMat), 'brain');
    beakMesh.position.set(0, -0.008 * s, 0.056 * s);
    head.add(beakMesh);

    const eyeGeom = buildSculptedLoft('eye_facet_v3', [
      { y: 0, z: -0.01 * s, rx: 0.011 * s, ry: 0.011 * s },
      { y: 0, z: 0.01 * s, rx: 0.011 * s, ry: 0.011 * s },
    ], 8);
    const birdEyeRimGeom = buildSculptedLoft('eye_rim_bird_v3', [
      { y: 0, z: -0.012 * s, rx: 0.0145 * s, ry: 0.0145 * s },
      { y: 0, z: 0.009 * s, rx: 0.0135 * s, ry: 0.0135 * s },
    ], 8);
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(birdEyeRimGeom, SHARED_NOSE_MAT);
      rim.position.set(side * 0.042 * s, 0.012 * s, 0.02 * s);
      const eye = new THREE.Mesh(eyeGeom, isEagle ? SHARED_AMBER_EYE_MAT : SHARED_EYE_MAT);
      eye.position.set(side * 0.0445 * s, 0.012 * s, 0.02 * s);
      head.add(rim, eye);
    }

    // Two-segment Sculpted Multi-Tone Wings (Shoulder Coverts + Wing Speculum Bar + Primary Tip)
    const wingSpanHalf = isEagle ? 0.68 * s : isGoose ? 0.5 * s : 0.34 * s;
    const wingChord = isEagle ? 0.25 * s : isGoose ? 0.2 * s : 0.16 * s;
    const speculumMat = isDuck ? getFacetedMat('#255c8c', 0.72) : isPheasant ? accentMat : secondaryMat;
    const buildWing = (side: -1 | 1, innerG: THREE.Group, outerG: THREE.Group) => {
      innerG.position.set(side * torsoW * 0.85, 0.05 * s, 0.02 * s);
      chest.add(innerG);

      const innerSpanGeom = buildSculptedLoft(
        `bird_wing_inner_v3_${speciesId}_${side}`,
        [
          { y: 0, z: -wingChord * 0.44, rx: wingSpanHalf * 0.28, ry: 0.014 * s },
          { y: 0.008 * s, z: -wingChord * 0.1, rx: wingSpanHalf * 0.52, ry: 0.021 * s },
          { y: 0.01 * s, z: wingChord * 0.18, rx: wingSpanHalf * 0.48, ry: 0.018 * s },
          { y: 0, z: wingChord * 0.36, rx: wingSpanHalf * 0.36, ry: 0.011 * s },
        ],
        10
      );
      const innerMesh = regVis(new THREE.Mesh(innerSpanGeom, primaryMat), 'flesh');
      innerMesh.position.set(side * wingSpanHalf * 0.25, 0, -0.02 * s);
      innerG.add(innerMesh);

      const covertGeom = buildSculptedLoft(
        `bird_wing_covert_v3_${speciesId}_${side}`,
        [
          { y: 0.014 * s, z: -wingChord * 0.18, rx: wingSpanHalf * 0.36, ry: 0.008 * s },
          { y: 0.016 * s, z: wingChord * 0.14, rx: wingSpanHalf * 0.34, ry: 0.008 * s },
        ],
        8
      );
      const covertMesh = regVis(new THREE.Mesh(covertGeom, backMat), 'flesh');
      covertMesh.position.set(side * wingSpanHalf * 0.22, 0.004 * s, -0.012 * s);
      innerG.add(covertMesh);

      const speculumGeom = buildSculptedLoft(
        `bird_wing_bar_v3_${speciesId}_${side}`,
        [
          { y: 0.012 * s, z: -wingChord * 0.34, rx: wingSpanHalf * 0.28, ry: 0.007 * s },
          { y: 0.013 * s, z: -wingChord * 0.18, rx: wingSpanHalf * 0.32, ry: 0.007 * s },
        ],
        6
      );
      const speculumMesh = regVis(new THREE.Mesh(speculumGeom, speculumMat), 'flesh');
      speculumMesh.position.set(side * wingSpanHalf * 0.3, 0.004 * s, -0.02 * s);
      innerG.add(speculumMesh);

      outerG.position.set(side * wingSpanHalf * 0.5, 0.005 * s, -0.01 * s);
      innerG.add(outerG);
      const outerGeom = buildSculptedLoft(
        `bird_wing_outer_v3_${speciesId}_${side}`,
        [
          { y: 0, z: -wingChord * 0.44, rx: wingSpanHalf * 0.22, ry: 0.01 * s },
          { y: 0.006 * s, z: -wingChord * 0.1, rx: wingSpanHalf * 0.52, ry: 0.014 * s },
          { y: 0, z: wingChord * 0.22, rx: wingSpanHalf * 0.15, ry: 0.008 * s },
        ],
        9
      );
      const outerMesh = regVis(new THREE.Mesh(outerGeom, backMat), 'flesh');
      outerMesh.position.set(side * wingSpanHalf * 0.24, 0, -0.025 * s);
      outerG.add(outerMesh);
    };
    buildWing(-1, wingL, wingOuterL);
    buildWing(1, wingR, wingOuterR);

    // Bird Legs
    const legH = standH * 0.85;
    const footMat = isEagle ? SHARED_BEAK_GOLD_MAT : getFacetedMat('#b96d28', 0.72);
    const buildBirdLeg = (side: -1 | 1, hipG: THREE.Group, kG: THREE.Group, aG: THREE.Group) => {
      hipG.position.set(side * torsoW * 0.52, -0.04 * s, -0.02 * s);
      hips.add(hipG);
      const upperM = regVis(
        new THREE.Mesh(buildLimbGeom(`bl_u_v3_${speciesId}`, 0.028 * s, 0.032 * s, 0.016 * s, 0.018 * s, legH * 0.5, 8), primaryMat),
        'limb'
      );
      hipG.add(upperM);
      kG.position.set(0, -legH * 0.5, 0);
      hipG.add(kG);
      const lowerM = regVis(
        new THREE.Mesh(buildLimbGeom(`bl_l_v3_${speciesId}`, 0.014 * s, 0.016 * s, 0.011 * s, 0.012 * s, legH * 0.52, 8), footMat),
        'limb'
      );
      kG.add(lowerM);
      aG.position.set(0, -legH * 0.52, 0);
      kG.add(aG);
      const footM = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `bird_foot_v3_${speciesId}`,
            [
              { y: 0.006 * s, z: -0.018 * s, rx: 0.02 * s, ry: 0.008 * s },
              { y: 0.004 * s, z: 0.055 * s, rx: isDuck || isGoose ? 0.046 * s : 0.026 * s, ry: 0.006 * s },
            ],
            8
          ),
          footMat
        ),
        'limb'
      );
      aG.add(footM);
    };
    buildBirdLeg(-1, legBL, kneeBL, ankleBL);
    buildBirdLeg(1, legBR, kneeBR, ankleBR);
  } else {
    // =========================================================================
    // STYLIZED SCULPTED LOW-POLY QUADRUPEDS
    // =========================================================================
    const bodyLen = isBison
      ? 1.18 * s
      : isBear
      ? 1.06 * s
      : isCougar
      ? 1.02 * s
      : isBoar
      ? 0.94 * s
      : isBadgerOrMarten
      ? 0.88 * s
      : isRabbitOrHare
      ? 0.68 * s
      : 0.96 * s; // deer / bighorn / wolf / fox

    const chestRx = isBison
      ? 0.33 * s
      : isBear
      ? 0.3 * s
      : isBoar
      ? 0.27 * s
      : isBighorn
      ? 0.23 * s
      : isCougar
      ? 0.2 * s
      : isWolfOrFox
      ? 0.18 * s
      : isRabbitOrHare
      ? 0.17 * s
      : 0.21 * s; // deer

    const chestRy = isBison
      ? 0.42 * s
      : isBear
      ? 0.32 * s
      : isBoar
      ? 0.29 * s
      : isBighorn
      ? 0.26 * s
      : isCougar
      ? 0.24 * s
      : isWolfOrFox
      ? 0.23 * s
      : isRabbitOrHare
      ? 0.19 * s
      : 0.26 * s;

    const legHeight = isPlantigrade
      ? isBear
        ? 0.56 * s
        : isRabbitOrHare
        ? 0.24 * s
        : 0.26 * s
      : isBison
      ? 0.72 * s
      : isBoar
      ? 0.44 * s
      : isCougar
      ? 0.58 * s
      : isWolfOrFox
      ? 0.56 * s
      : isBighorn
      ? 0.64 * s
      : speciesId === 'moose'
      ? 0.92 * s
      : 0.76 * s; // deer

    hips.position.set(0, legHeight, 0);
    hips.userData.baseY = legHeight;
    root.add(hips);

    // 1. Pelvis / Haunches (higher-poly 14-side 5-ring anatomical muscle loft)
    const pelvisGeom = buildSculptedLoft(
      `pelvis_v3_${speciesId}`,
      [
        { y: -0.042 * s, z: -bodyLen * 0.45, rx: chestRx * 0.44, ry: chestRy * 0.48, topPinch: 0.72 },
        { y: 0.002 * s, z: -bodyLen * 0.36, rx: chestRx * (isBison ? 0.66 : 0.78), ry: chestRy * (isBison ? 0.7 : 0.8), topPinch: 0.76 },
        { y: 0.02 * s, z: -bodyLen * 0.24, rx: chestRx * (isBison ? 0.74 : 0.88), ry: chestRy * (isBison ? 0.78 : 0.9), topPinch: 0.78 },
        { y: 0.026 * s, z: -bodyLen * 0.1, rx: chestRx * (isBison ? 0.76 : 0.9), ry: chestRy * (isBison ? 0.8 : 0.92), topPinch: 0.8 },
        { y: 0.01 * s, z: 0.03 * s, rx: chestRx * 0.82, ry: chestRy * 0.82, topPinch: 0.84 },
      ],
      14
    );
    hips.add(regVis(new THREE.Mesh(pelvisGeom, primaryMat), 'flesh'));
    // Pelvis iliac girdle bone for X-Ray
    addXrayBone(
      hips,
      buildSculptedLoft(`xray_pelvis_${speciesId}`, [
        { y: 0.02 * s, z: -bodyLen * 0.3, rx: chestRx * 0.44, ry: chestRy * 0.24 },
        { y: 0.04 * s, z: -bodyLen * 0.06, rx: chestRx * 0.34, ry: chestRy * 0.2 },
      ], 8)
    );

    // Pale Rump Escutcheon on Elk, Bighorn, Roe Deer, White-Tail, Reindeer
    if (
      speciesId === 'elk' ||
      speciesId === 'bighorn_sheep' ||
      speciesId === 'roe_deer' ||
      speciesId === 'white_tailed_deer' ||
      speciesId === 'reindeer'
    ) {
      const rumpGeom = buildSculptedLoft(
        `rump_v3_${speciesId}`,
        [
          { y: -0.03 * s, z: -bodyLen * 0.45, rx: chestRx * 0.4, ry: chestRy * 0.42 },
          { y: 0.02 * s, z: -bodyLen * 0.32, rx: chestRx * 0.56, ry: chestRy * 0.54 },
        ],
        12
      );
      hips.add(regVis(new THREE.Mesh(rumpGeom, accentMat), 'flesh'));
    }

    // 2. Spine, Dorsal Coat Saddle & Belly Mid-section
    spine.position.set(0, 0.02 * s, 0.04 * s);
    hips.add(spine);

    const waistGeom = buildSculptedLoft(
      `waist_v3_${speciesId}`,
      [
        { y: 0, z: -0.04 * s, rx: chestRx * 0.82, ry: chestRy * 0.8, topPinch: 0.82 },
        { y: isRabbitOrHare ? 0.024 * s : -0.005 * s, z: bodyLen * 0.05, rx: chestRx * 0.77, ry: chestRy * 0.75, topPinch: 0.82 },
        { y: isRabbitOrHare ? 0.038 * s : 0.004 * s, z: bodyLen * 0.14, rx: chestRx * 0.81, ry: chestRy * 0.79, topPinch: 0.81 },
        { y: isRabbitOrHare ? 0.04 * s : 0.012 * s, z: bodyLen * 0.23, rx: chestRx * 0.88, ry: chestRy * 0.86, topPinch: 0.8 },
        { y: 0.02 * s, z: bodyLen * 0.32, rx: chestRx * 0.95, ry: chestRy * 0.92, topPinch: 0.78 },
      ],
      14
    );
    spine.add(regVis(new THREE.Mesh(waistGeom, primaryMat), 'flesh'));

    // Richer Dorsal Fur Saddle / Spine Pelt along back (subtle darker natural fur grading)
    const dorsalCoatGeom = buildSculptedLoft(
      `dorsal_coat_v3_${speciesId}`,
      [
        { y: chestRy * 0.54, z: -bodyLen * 0.26, rx: chestRx * 0.44, ry: chestRy * 0.22, topPinch: 0.65 },
        { y: chestRy * 0.57, z: bodyLen * 0.02, rx: chestRx * 0.52, ry: chestRy * 0.24, topPinch: 0.62 },
        { y: chestRy * 0.62, z: bodyLen * 0.32, rx: chestRx * 0.5, ry: chestRy * 0.22, topPinch: 0.65 },
      ],
      10
    );
    spine.add(regVis(new THREE.Mesh(dorsalCoatGeom, backMat), 'flesh'));

    // Fallow & Sika Deer sculpted polygonal coat spots along upper flanks
    if (speciesId === 'fallow_deer' || speciesId === 'sika_deer') {
      const spotGeom = buildSculptedLoft(`coat_spot_v3_${speciesId}`, [
        { y: 0, z: -0.022 * s, rx: 0.02 * s, ry: 0.018 * s },
        { y: 0, z: 0.022 * s, rx: 0.02 * s, ry: 0.018 * s },
      ], 6);
      const spotCoords: [number, number, number][] = [
        [0.86, 0.36, -0.02],
        [0.88, 0.22, 0.09],
        [0.84, 0.42, 0.16],
        [0.90, 0.28, 0.25],
        [0.82, 0.36, -0.14],
      ];
      for (const side of [-1, 1] as const) {
        for (const [rxM, ryM, zM] of spotCoords) {
          const sp = regVis(new THREE.Mesh(spotGeom, accentMat), 'flesh', false);
          sp.position.set(side * chestRx * rxM, chestRy * ryM, bodyLen * zM);
          sp.scale.set(0.55, 1.0, 1.15);
          spine.add(sp);
        }
      }
    }

    // Underbelly Keel (lighter natural fur transition)
    const bellyGeom = buildSculptedLoft(
      `belly_v3_${speciesId}`,
      [
        { y: -chestRy * 0.62, z: -bodyLen * 0.12, rx: chestRx * 0.46, ry: chestRy * 0.25 },
        { y: -chestRy * 0.72, z: bodyLen * 0.16, rx: chestRx * 0.56, ry: chestRy * 0.29 },
        { y: -chestRy * 0.64, z: bodyLen * 0.42, rx: chestRx * 0.48, ry: chestRy * 0.26 },
      ],
      12
    );
    spine.add(regVis(new THREE.Mesh(bellyGeom, bellyMat), 'flesh'));

    // Anatomical Spine Column (segmented dorsal vertebrae + spinous process line)
    addOrgan(
      spine,
      buildSculptedLoft(`org_spine_v2_${speciesId}`, [
        { y: chestRy * 0.44, z: -bodyLen * 0.32, rx: 0.028 * s, ry: 0.032 * s },
        { y: chestRy * 0.47, z: bodyLen * 0.08, rx: 0.032 * s, ry: 0.036 * s },
        { y: chestRy * 0.52, z: bodyLen * 0.52, rx: 0.034 * s, ry: 0.038 * s },
      ], 8),
      [0, 0, 0],
      'spine',
      0xfacc15
    );
    for (let v = 0; v < 7; v++) {
      const t = v / 6;
      const vz = THREE.MathUtils.lerp(-bodyLen * 0.24, bodyLen * 0.48, t);
      const vy = THREE.MathUtils.lerp(chestRy * 0.48, chestRy * 0.56, t);
      addXrayBone(
        spine,
        buildSculptedLoft(`xray_vert_${speciesId}_${v}`, [
          { y: 0, z: -0.018 * s, rx: 0.024 * s, ry: 0.04 * s, topPinch: 0.35 },
          { y: 0, z: 0.018 * s, rx: 0.024 * s, ry: 0.04 * s, topPinch: 0.35 },
        ], 6),
        [0, vy, vz]
      );
    }

    // 3. Chest / Forequarters (14-side muscular shoulder & brisket contour)
    chest.position.set(0, 0.03 * s, bodyLen * 0.34);
    spine.add(chest);

    const chestMat = isBison || speciesId === 'elk' ? secondaryMat : primaryMat;
    const chestGeom = buildSculptedLoft(
      `chest_v3_${speciesId}`,
      [
        { y: 0.0, z: -bodyLen * 0.14, rx: chestRx * 0.94, ry: chestRy * 0.94, topPinch: 0.78 },
        { y: isBison ? 0.09 * s : isBear ? 0.04 * s : 0.02 * s, z: -bodyLen * 0.03, rx: chestRx * (isBison ? 1.09 : 1.04), ry: chestRy * (isBison ? 1.19 : 1.06), topPinch: 0.7 },
        { y: isBison ? 0.14 * s : isBear ? 0.07 * s : 0.03 * s, z: bodyLen * 0.08, rx: chestRx * (isBison ? 1.07 : 1.0), ry: chestRy * (isBison ? 1.18 : 1.04), topPinch: 0.68 },
        { y: 0.015 * s, z: bodyLen * 0.18, rx: chestRx * 0.85, ry: chestRy * 0.9, topPinch: 0.72 },
        { y: 0.01 * s, z: bodyLen * 0.25, rx: chestRx * 0.7, ry: chestRy * 0.78, topPinch: 0.76 },
      ],
      14
    );
    chest.add(regVis(new THREE.Mesh(chestGeom, chestMat), 'lungs'));

    // Dorsal Shoulder Hump / Mane Ridge for Moose, Elk, Bear, Bison, Boar
    if (isBison || isBear || speciesId === 'moose' || isBoar) {
      const humpGeom = buildSculptedLoft(
        `hump_v3_${speciesId}`,
        [
          { y: chestRy * 0.56, z: -bodyLen * 0.18, rx: chestRx * 0.42, ry: chestRy * 0.24, topPinch: 0.5 },
          { y: chestRy * (isBison ? 1.08 : 0.88), z: bodyLen * 0.04, rx: chestRx * 0.52, ry: chestRy * (isBison ? 0.45 : 0.32), topPinch: 0.45 },
          { y: chestRy * 0.58, z: bodyLen * 0.24, rx: chestRx * 0.36, ry: chestRy * 0.22, topPinch: 0.5 },
        ],
        12
      );
      chest.add(regVis(new THREE.Mesh(humpGeom, secondaryMat), 'spine'));
    }

    // Thoracic Ribcage Arches + Sternum for X-Ray
    for (let rIdx = 0; rIdx < 5; rIdx++) {
      const rz = THREE.MathUtils.lerp(-bodyLen * 0.14, bodyLen * 0.16, rIdx / 4);
      const rScale = 1.0 - Math.abs(rIdx - 2) * 0.1;
      for (const side of [-1, 1] as const) {
        const ribPts = [
          new THREE.Vector3(side * 0.02 * s, chestRy * 0.44, rz),
          new THREE.Vector3(side * chestRx * 0.76 * rScale, chestRy * 0.22, rz + 0.01 * s),
          new THREE.Vector3(side * chestRx * 0.82 * rScale, -chestRy * 0.14, rz + 0.025 * s),
          new THREE.Vector3(side * chestRx * 0.46 * rScale, -chestRy * 0.44, rz + 0.035 * s),
          new THREE.Vector3(side * 0.015 * s, -chestRy * 0.5, rz + 0.04 * s),
        ];
        addXrayBone(chest, buildFacetedTubeCurve(ribPts, 0.013 * s, 0.01 * s, 5));
      }
    }
    addXrayBone(
      chest,
      buildSculptedLoft(`xray_sternum_${speciesId}`, [
        { y: -chestRy * 0.5, z: -bodyLen * 0.12, rx: 0.018 * s, ry: 0.015 * s },
        { y: -chestRy * 0.46, z: bodyLen * 0.2, rx: 0.024 * s, ry: 0.018 * s },
      ], 6)
    );

    // Chest Vitals: Asymmetric Heart + Aortic Arch, Paired Lung Lobes, Bi-Lobed Liver
    addOrgan(
      chest,
      buildSculptedLoft(`org_heart_v2_${speciesId}`, [
        { y: -0.055 * s, z: -0.015 * s, rx: 0.024 * s, ry: 0.024 * s },
        { y: -0.01 * s, z: 0.015 * s, rx: 0.052 * s, ry: 0.058 * s },
        { y: 0.042 * s, z: 0.022 * s, rx: 0.036 * s, ry: 0.04 * s },
        { y: 0.068 * s, z: -0.01 * s, rx: 0.018 * s, ry: 0.018 * s },
      ], 8),
      [-0.012 * s, -0.055 * s, bodyLen * 0.09],
      'heart',
      0xe11d48,
      [0.24, 0, 0.08]
    );
    for (const side of [-1, 1] as const) {
      addOrgan(
        chest,
        buildSculptedLoft(`org_lung_lobe_${speciesId}_${side}`, [
          { y: -0.01 * s, z: -bodyLen * 0.11, rx: chestRx * 0.25, ry: chestRy * 0.34, topPinch: 0.72 },
          { y: 0.015 * s, z: 0.01 * s, rx: chestRx * 0.3, ry: chestRy * 0.38, topPinch: 0.74 },
          { y: 0.005 * s, z: bodyLen * 0.13, rx: chestRx * 0.22, ry: chestRy * 0.28, topPinch: 0.78 },
        ], 8),
        [side * chestRx * 0.34, 0.04 * s, bodyLen * 0.01],
        'lungs',
        0xf472b6
      );
    }
    addOrgan(
      chest,
      buildSculptedLoft(`org_liver_v2_${speciesId}`, [
        { y: -0.01 * s, z: -0.065 * s, rx: chestRx * 0.44, ry: chestRy * 0.32 },
        { y: 0.01 * s, z: -0.005 * s, rx: chestRx * 0.48, ry: chestRy * 0.34 },
        { y: -0.008 * s, z: 0.052 * s, rx: chestRx * 0.34, ry: chestRy * 0.24 },
      ], 8),
      [0.038 * s, -0.035 * s, -bodyLen * 0.12],
      'liver',
      0xa855f7
    );

    // Sculpted Taxidermy Shoulder-Cut Collar (sits flush at z=0 when wall mounted)
    bustCollar = regVis(
      new THREE.Mesh(
        buildSculptedLoft(
          `bust_collar_${speciesId}`,
          [
            { y: -0.12 * s, z: -0.02 * s, rx: chestRx * 0.88, ry: chestRy * 0.92, topPinch: 0.72 },
            { y: 0.0 * s, z: 0.18 * s, rx: chestRx * 0.66, ry: chestRy * 0.72, topPinch: 0.72 },
          ],
          8
        ),
        chestMat
      ),
      'flesh',
      false
    );
    bustCollar.visible = false;
    chest.add(bustCollar);

    // 4. Two-Segment Articulated Neck
    const neckLen = isDeer
      ? speciesId === 'moose'
        ? 0.34 * s
        : 0.38 * s
      : isBighorn
      ? 0.28 * s
      : isCougar || isWolfOrFox
      ? 0.25 * s
      : isBison || isBear || isBoar
      ? 0.22 * s
      : 0.17 * s;

    const neckAttachY = isBison ? 0.02 * s : isDeer ? 0.09 * s : 0.06 * s;
    const neckAttachZ = bodyLen * 0.2;
    neck.position.set(0, neckAttachY, neckAttachZ);
    chest.add(neck);

    const neckAngle = isDeer
      ? speciesId === 'moose'
        ? 0.42
        : 0.56
      : isBighorn
      ? 0.52
      : isBison
      ? 0.08
      : isBear || isBoar
      ? 0.18
      : 0.42;

    const nBaseRx = isBison ? chestRx * 0.62 : isDeer ? chestRx * 0.56 : chestRx * 0.66;
    const nBaseRy = isBison ? chestRy * 0.68 : isDeer ? chestRy * 0.62 : chestRy * 0.64;

    const neckLowerGeom = buildSculptedLoft(
      `neck_lo_v3_${speciesId}`,
      [
        { y: -0.02 * s, z: -0.04 * s, rx: nBaseRx, ry: nBaseRy, topPinch: 0.78 },
        {
          y: Math.sin(neckAngle) * neckLen * 0.27,
          z: Math.cos(neckAngle) * neckLen * 0.27,
          rx: nBaseRx * 0.9,
          ry: nBaseRy * 0.9,
          topPinch: 0.78,
        },
        {
          y: Math.sin(neckAngle) * neckLen * 0.54,
          z: Math.cos(neckAngle) * neckLen * 0.54,
          rx: nBaseRx * 0.78,
          ry: nBaseRy * 0.78,
          topPinch: 0.78,
        },
      ],
      12
    );
    const neckMat =
      speciesId === 'red_deer' || speciesId === 'elk' || isBison || speciesId === 'reindeer'
        ? secondaryMat
        : primaryMat;
    neck.add(regVis(new THREE.Mesh(neckLowerGeom, neckMat), 'neck'));
    addXrayBone(
      neck,
      buildSculptedLoft(`xray_cspine_lo_${speciesId}`, [
        { y: 0, z: 0, rx: 0.024 * s, ry: 0.024 * s },
        { y: Math.sin(neckAngle) * neckLen * 0.54, z: Math.cos(neckAngle) * neckLen * 0.54, rx: 0.02 * s, ry: 0.02 * s },
      ], 6)
    );

    // Cream / White Throat Bib & Chest Mane Blaze
    if (
      speciesId === 'pine_marten' ||
      speciesId === 'white_tailed_deer' ||
      speciesId === 'roe_deer' ||
      speciesId === 'reindeer' ||
      speciesId === 'red_fox'
    ) {
      const bib = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `throat_bib_v3_${speciesId}`,
            [
              { y: -0.05 * s, z: 0.025 * s, rx: nBaseRx * 0.62, ry: 0.036 * s },
              { y: Math.sin(neckAngle) * neckLen * 0.38, z: Math.cos(neckAngle) * neckLen * 0.38 + 0.035 * s, rx: nBaseRx * 0.46, ry: 0.026 * s },
            ],
            9
          ),
          speciesId === 'red_fox' ? bellyMat : accentMat
        ),
        'neck'
      );
      neck.add(bib);
    }

    if (speciesId === 'moose') {
      // Moose throat bell (dewlap)
      const bell = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            'moose_bell_v3',
            [
              { y: 0.02 * s, z: 0.08 * s, rx: 0.028 * s, ry: 0.03 * s },
              { y: -0.14 * s, z: 0.1 * s, rx: 0.015 * s, ry: 0.02 * s },
            ],
            8
          ),
          secondaryMat
        ),
        'neck'
      );
      neck.add(bell);
    }

    neckUpper.position.set(0, Math.sin(neckAngle) * neckLen * 0.54, Math.cos(neckAngle) * neckLen * 0.54);
    neck.add(neckUpper);

    const neckUpGeom = buildSculptedLoft(
      `neck_hi_v3_${speciesId}`,
      [
        { y: -0.01 * s, z: -0.01 * s, rx: nBaseRx * 0.76, ry: nBaseRy * 0.74, topPinch: 0.76 },
        {
          y: Math.sin(neckAngle) * neckLen * 0.24,
          z: Math.cos(neckAngle) * neckLen * 0.24,
          rx: nBaseRx * 0.69,
          ry: nBaseRy * 0.66,
          topPinch: 0.77,
        },
        {
          y: Math.sin(neckAngle) * neckLen * 0.48,
          z: Math.cos(neckAngle) * neckLen * 0.48,
          rx: nBaseRx * 0.62,
          ry: nBaseRy * 0.58,
          topPinch: 0.78,
        },
      ],
      12
    );
    neckUpper.add(regVis(new THREE.Mesh(neckUpGeom, neckMat), 'neck'));
    addXrayBone(
      neckUpper,
      buildSculptedLoft(`xray_cspine_hi_${speciesId}`, [
        { y: 0, z: 0, rx: 0.02 * s, ry: 0.02 * s },
        { y: Math.sin(neckAngle) * neckLen * 0.48, z: Math.cos(neckAngle) * neckLen * 0.48, rx: 0.018 * s, ry: 0.018 * s },
      ], 6)
    );

    // 5. Sculpted Low-Poly Head, Muzzle, Brow, Jaw, Ears, Antlers/Horns
    head.position.set(0, Math.sin(neckAngle) * neckLen * 0.48, Math.cos(neckAngle) * neckLen * 0.48);
    neckUpper.add(head);

    const skullW = isBison ? 0.16 * s : isBear ? 0.14 * s : isCougar ? 0.1 * s : isDeer ? 0.092 * s : 0.085 * s;
    const skullH = isBison ? 0.16 * s : isBear ? 0.125 * s : isCougar ? 0.09 * s : 0.095 * s;
    const muzzleLen = isCougar
      ? 0.13 * s
      : isRabbitOrHare
      ? 0.12 * s
      : isBear
      ? 0.2 * s
      : isBoar
      ? 0.24 * s
      : isBison
      ? 0.21 * s
      : speciesId === 'moose'
      ? 0.28 * s
      : 0.21 * s;

    // Cranium & Brow Crest (12-side faceted wildlife sculpt)
    const craniumGeom = buildSculptedLoft(
      `cranium_v3_${speciesId}`,
      [
        { y: 0.008 * s, z: -0.065 * s, rx: skullW * 0.74, ry: skullH * 0.74, topPinch: 0.78 },
        { y: 0.022 * s, z: -0.005 * s, rx: skullW * 0.98, ry: skullH * 0.92, topPinch: 0.74 },
        { y: 0.018 * s, z: 0.052 * s, rx: skullW * 0.94, ry: skullH * 0.86, topPinch: 0.7 },
        { y: -0.01 * s, z: 0.115 * s, rx: skullW * 0.66, ry: skullH * 0.66, topPinch: 0.68 },
      ],
      12
    );
    head.add(regVis(new THREE.Mesh(craniumGeom, isBison ? secondaryMat : primaryMat), 'brain'));

    // X-ray Skull Bone Shell + Glowing Brain Organ inside head
    addXrayBone(
      head,
      buildSculptedLoft(`xray_skull_${speciesId}`, [
        { y: 0.006 * s, z: -0.05 * s, rx: skullW * 0.56, ry: skullH * 0.56 },
        { y: 0.015 * s, z: 0.045 * s, rx: skullW * 0.64, ry: skullH * 0.58 },
        { y: -0.032 * s, z: 0.08 + muzzleLen * 0.65, rx: skullW * 0.28, ry: skullH * 0.22 },
      ], 7)
    );
    addOrgan(
      head,
      buildSculptedLoft(`org_brain_${speciesId}`, [
        { y: 0.0, z: -0.036 * s, rx: skullW * 0.36, ry: skullH * 0.34 },
        { y: 0.006 * s, z: 0.0, rx: skullW * 0.44, ry: skullH * 0.42 },
        { y: 0.0, z: 0.036 * s, rx: skullW * 0.34, ry: skullH * 0.3 },
      ], 8),
      [0, 0.02 * s, 0.015 * s],
      'brain',
      0xfbbf24
    );

    // Tapered Upper Muzzle Bridge
    const muzW = isBison ? 0.082 * s : isBear ? 0.072 * s : isCougar ? 0.056 * s : speciesId === 'moose' ? 0.078 * s : 0.044 * s;
    const muzzleGeom = buildSculptedLoft(
      `muzzle_v3_${speciesId}`,
      [
        { y: -0.01 * s, z: 0.07 * s, rx: muzW * 1.15, ry: skullH * 0.56, topPinch: 0.7 },
        { y: -0.022 * s, z: 0.07 * s + muzzleLen * 0.36, rx: muzW * 0.94, ry: skullH * 0.46, topPinch: 0.68 },
        { y: -0.034 * s, z: 0.07 * s + muzzleLen * 0.72, rx: muzW * 0.78, ry: skullH * 0.38, topPinch: 0.68 },
        { y: isBison || speciesId === 'moose' ? -0.06 * s : -0.042 * s, z: 0.07 * s + muzzleLen, rx: muzW * 0.68, ry: skullH * 0.32, bottomFlat: 0.7 },
      ],
      10
    );
    head.add(regVis(new THREE.Mesh(muzzleGeom, primaryMat), 'brain'));

    // Pale Muzzle Cheek Markings on Foxes, Wolves, Deer, Bighorn Sheep
    if (isWolfOrFox || isBighorn || isDeer) {
      const cheekGeom = buildSculptedLoft(
        `cheek_patch_v3_${speciesId}`,
        [
          { y: -0.024 * s, z: 0.035 * s, rx: skullW * 0.46, ry: skullH * 0.34 },
          { y: -0.036 * s, z: 0.07 * s + muzzleLen * 0.52, rx: muzW * 0.64, ry: skullH * 0.24 },
        ],
        8
      );
      head.add(regVis(new THREE.Mesh(cheekGeom, isWolfOrFox || isBighorn ? bellyMat : accentMat), 'brain'));
    }

    // Badger black-and-white facial stripes
    if (speciesId === 'european_badger') {
      const stripeL = regVis(
        new THREE.Mesh(
          buildSculptedLoft('badger_stripe_v3', [
            { y: 0.01 * s, z: -0.03 * s, rx: 0.022 * s, ry: 0.024 * s },
            { y: -0.02 * s, z: 0.16 * s, rx: 0.014 * s, ry: 0.016 * s },
          ], 7),
          secondaryMat
        ),
        'brain'
      );
      stripeL.position.x = -0.038 * s;
      const stripeR = stripeL.clone();
      stripeR.position.x = 0.038 * s;
      head.add(stripeL, stripeR);
    }

    // Articulated Lower Jaw + Bison Beard
    jaw.position.set(0, -skullH * 0.38, 0.04 * s);
    head.add(jaw);
    const jawGeom = buildSculptedLoft(
      `jaw_v3_${speciesId}`,
      [
        { y: 0, z: 0, rx: muzW * 0.86, ry: 0.026 * s },
        { y: -0.02 * s, z: muzzleLen * 0.82, rx: muzW * 0.52, ry: 0.018 * s },
      ],
      8
    );
    jaw.add(regVis(new THREE.Mesh(jawGeom, isCougar || isBighorn ? bellyMat : primaryMat), 'brain'));

    if (isBison) {
      const beard = regVis(
        new THREE.Mesh(
          buildSculptedLoft('bison_beard_v3', [
            { y: -0.02 * s, z: 0.05 * s, rx: 0.065 * s, ry: 0.04 * s },
            { y: -0.18 * s, z: 0.07 * s, rx: 0.028 * s, ry: 0.03 * s },
          ], 7),
          secondaryMat
        ),
        'brain'
      );
      jaw.add(beard);
    }

    // Nose Pad (matte-sheen faceted snout)
    const nosePad = regVis(
      new THREE.Mesh(
        buildSculptedLoft(`nose_v3_${speciesId}`, [
          { y: 0, z: -0.012 * s, rx: muzW * 0.62, ry: 0.022 * s },
          { y: -0.004 * s, z: 0.018 * s, rx: muzW * 0.44, ry: 0.016 * s },
        ], 8),
        SHARED_NOSE_MAT
      ),
      'brain'
    );
    nosePad.position.set(0, isBison || speciesId === 'moose' ? -0.055 * s : -0.038 * s, 0.072 * s + muzzleLen);
    head.add(nosePad);

    // Sculpted nostril indentations for close-up realism
    const nostrilGeo = buildSculptedLoft('quad_nostril_v3', [
      { y: 0, z: -0.005 * s, rx: 0.006 * s, ry: 0.007 * s },
      { y: 0, z: 0.005 * s, rx: 0.004 * s, ry: 0.005 * s },
    ], 6);
    for (const side of [-1, 1]) {
      const nos = new THREE.Mesh(nostrilGeo, SHARED_EYE_MAT);
      nos.position.set(side * muzW * 0.28, (isBison || speciesId === 'moose' ? -0.053 : -0.036) * s, 0.088 * s + muzzleLen);
      head.add(nos);
    }

    // Tusks (Wild Boar & Muntjac)
    if (spec.hasTusks && gender === 'Male') {
      for (const side of [-1, 1] as const) {
        const tuskMesh = new THREE.Mesh(
          buildFacetedTubeCurve(
            [
              new THREE.Vector3(side * muzW * 0.62, -0.045 * s, 0.07 * s + muzzleLen * 0.58),
              new THREE.Vector3(side * muzW * 0.95, -0.01 * s, 0.07 * s + muzzleLen * 0.72),
              new THREE.Vector3(side * muzW * 0.72, 0.045 * s, 0.07 * s + muzzleLen * 0.66),
            ],
            0.011 * s,
            0.002 * s,
            6
          ),
          SHARED_TUSK_MAT
        );
        head.add(tuskMesh);
      }
    }

    // Sculpted Eyes + Orbital Eyelid Rim
    const eyeGeom = buildSculptedLoft('quad_eye_v3', [
      { y: 0, z: -0.012 * s, rx: 0.014 * s, ry: 0.014 * s },
      { y: 0, z: 0.012 * s, rx: 0.014 * s, ry: 0.014 * s },
    ], 8);
    const eyeRimGeom = buildSculptedLoft('quad_eye_rim_v3', [
      { y: 0, z: -0.014 * s, rx: 0.0175 * s, ry: 0.0175 * s },
      { y: 0, z: 0.01 * s, rx: 0.016 * s, ry: 0.016 * s },
    ], 8);
    const eyeMatToUse = isCougar || isWolfOrFox ? SHARED_AMBER_EYE_MAT : SHARED_EYE_MAT;
    const browRidgeGeo = buildSculptedLoft('quad_brow_v3', [
      { y: 0, z: -0.015 * s, rx: 0.012 * s, ry: 0.007 * s },
      { y: 0, z: 0.015 * s, rx: 0.012 * s, ry: 0.006 * s },
    ], 6);
    for (const side of [-1, 1]) {
      const eyeRim = new THREE.Mesh(eyeRimGeom, SHARED_NOSE_MAT);
      eyeRim.position.set(side * skullW * 0.76, 0.025 * s, 0.055 * s);
      const eye = new THREE.Mesh(eyeGeom, eyeMatToUse);
      eye.position.set(side * skullW * 0.80, 0.025 * s, 0.055 * s);
      const brow = new THREE.Mesh(browRidgeGeo, backMat);
      brow.position.set(side * skullW * 0.73, 0.042 * s, 0.053 * s);
      brow.rotation.z = side * -0.18;
      head.add(eyeRim, eye, brow);
    }

    // Sculpted Two-Tone Ears (outer faceted shell + pale inner ear pinna)
    const earH = isRabbitOrHare
      ? speciesId === 'european_hare'
        ? 0.28 * s
        : 0.2 * s
      : speciesId === 'mule_deer'
      ? 0.22 * s
      : isDeer
      ? 0.15 * s
      : isBear || isCougar
      ? 0.072 * s
      : isBison
      ? 0.08 * s
      : 0.11 * s;
    const earW = isBear || isCougar ? 0.044 * s : 0.038 * s;

    const buildEar = (side: -1 | 1, earG: THREE.Group) => {
      earG.position.set(side * skullW * 0.72, skullH * 0.68, -0.01 * s);
      head.add(earG);
      const earMesh = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `ear_v3_${speciesId}_${side}`,
            [
              { y: 0, z: 0, rx: earW * 0.7, ry: 0.018 * s },
              { y: earH * 0.55, z: -0.01 * s, rx: earW, ry: 0.014 * s },
              { y: earH, z: -0.015 * s, rx: 0.01 * s, ry: 0.008 * s },
            ],
            8
          ),
          isWolfOrFox || isCougar ? secondaryMat : primaryMat
        ),
        'brain'
      );
      earMesh.rotation.set(-0.22, side * 0.28, -side * 0.42);
      const earInner = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `ear_inner_v3_${speciesId}_${side}`,
            [
              { y: 0.012 * s, z: 0.006 * s, rx: earW * 0.42, ry: 0.009 * s },
              { y: earH * 0.54, z: 0.002 * s, rx: earW * 0.56, ry: 0.008 * s },
              { y: earH * 0.85, z: -0.004 * s, rx: earW * 0.18, ry: 0.005 * s },
            ],
            6
          ),
          bellyMat
        ),
        'brain',
        false
      );
      earInner.rotation.copy(earMesh.rotation);
      earG.add(earMesh, earInner);
    };
    buildEar(-1, earL);
    buildEar(1, earR);

    // Antlers (Deer males & both Reindeer) or Horns (Bison & Bighorn Sheep)
    if (spec.hasAntlers && (gender === 'Male' || speciesId === 'reindeer')) {
      const aScale = speciesId === 'reindeer' && gender === 'Female' ? antlerScale * 0.58 : antlerScale;
      const rack = buildAntlerSet(speciesId, antlerSeed, aScale, s);
      rack.position.set(0, skullH * 0.78, -0.01 * s);
      head.add(rack);
    }
    if (spec.hasHorns) {
      const horns = buildHornsSet(speciesId, antlerScale, gender, s);
      horns.position.set(0, skullH * 0.68, 0.0 * s);
      head.add(horns);
    }

    // 6. Sculpted Tail + Tail Tip
    tail.position.set(0, 0.06 * s, -bodyLen * 0.4);
    hips.add(tail);

    const tailLen =
      speciesId === 'bobcat'
        ? 0.15 * s
        : isCougar
        ? 0.68 * s
        : speciesId === 'pine_marten'
        ? 0.46 * s
        : isWolfOrFox
        ? 0.44 * s
        : isBison
        ? 0.42 * s
        : isDeer
        ? speciesId === 'white_tailed_deer'
          ? 0.28 * s
          : 0.14 * s
        : isBear || isRabbitOrHare || isBighorn
        ? 0.09 * s
        : 0.18 * s;

    const tailRad = isWolfOrFox || speciesId === 'pine_marten' ? 0.068 * s : isCougar ? 0.038 * s : 0.028 * s;
    const tailMat = speciesId === 'white_tailed_deer' ? accentMat : isWolfOrFox ? secondaryMat : primaryMat;

    const tailBaseMesh = regVis(
      new THREE.Mesh(
        buildSculptedLoft(
          `tail_base_v3_${speciesId}`,
          [
            { y: 0, z: 0, rx: tailRad * 0.75, ry: tailRad * 0.75 },
            { y: -tailLen * 0.3, z: -tailLen * 0.42, rx: tailRad, ry: tailRad },
          ],
          8
        ),
        tailMat
      ),
      'flesh'
    );
    tail.add(tailBaseMesh);

    tailTip.position.set(0, -tailLen * 0.3, -tailLen * 0.42);
    tail.add(tailTip);
    const tailTipMat =
      speciesId === 'red_fox' || speciesId === 'white_tailed_deer' || isRabbitOrHare
        ? accentMat
        : isCougar || isBison
        ? secondaryMat
        : tailMat;
    const tailTipMesh = regVis(
      new THREE.Mesh(
        buildSculptedLoft(
          `tail_tip_v3_${speciesId}`,
          [
            { y: 0, z: 0, rx: tailRad * 0.96, ry: tailRad * 0.96 },
            { y: -tailLen * 0.25, z: -tailLen * 0.44, rx: tailRad * 0.34, ry: tailRad * 0.34 },
          ],
          8
        ),
        tailTipMat
      ),
      'flesh'
    );
    tailTip.add(tailTipMesh);

    // 7. Articulated 3-Segment Legs (Thigh/Shoulder -> Knee/Elbow -> Ankle/Hock -> Hoof/Paw)
    const upperR = isBear || isBison ? 0.115 * s : isBoar ? 0.095 * s : isCougar ? 0.088 * s : 0.072 * s;
    const midR = isBear || isBison ? 0.076 * s : 0.044 * s;
    const lowerR = isBear ? 0.062 * s : isBison ? 0.045 * s : 0.03 * s;

    const lUpper = legHeight * 0.44;
    const lLower = legHeight * 0.38;
    const lAnkle = legHeight * 0.2;

    const hasDarkStockings =
      speciesId === 'red_fox' ||
      speciesId === 'grey_wolf' ||
      speciesId === 'moose' ||
      speciesId === 'elk' ||
      speciesId === 'pine_marten';

    const buildQuadLeg = (
      isFront: boolean,
      side: -1 | 1,
      hipG: THREE.Group,
      kG: THREE.Group,
      aG: THREE.Group
    ) => {
      const xOff = side * chestRx * (isFront ? 0.68 : 0.64);
      const yOff = isFront ? -chestRy * 0.22 : -chestRy * 0.12;
      const zOff = isFront ? bodyLen * 0.06 : -bodyLen * 0.26;
      hipG.position.set(xOff, yOff, zOff);
      (isFront ? chest : hips).add(hipG);

      const uMat = isBison && isFront ? secondaryMat : primaryMat;
      // Smooth rounded shoulder / hip joint cap blends limbs seamlessly into torso during deep strides
      let jointBallGeo = GEOM_CACHE.get('shared_joint_ball');
      if (!jointBallGeo) {
        jointBallGeo = new THREE.SphereGeometry(1, 14, 10);
        GEOM_CACHE.set('shared_joint_ball', jointBallGeo);
      }
      const shoulderBall = regVis(new THREE.Mesh(jointBallGeo, uMat), 'limb');
      shoulderBall.scale.set(upperR * 1.12, upperR * 1.16, upperR * 1.24);
      shoulderBall.position.set(0, 0.02 * lUpper, 0);
      hipG.add(shoulderBall);

      hipG.add(
        regVis(
          new THREE.Mesh(
            buildLimbGeom(`lu_v4_${speciesId}_${isFront ? 'f' : 'b'}`, upperR * 1.15, upperR * 1.25, midR, midR * 1.05, lUpper, 12),
            uMat
          ),
          'limb'
        )
      );
      addXrayBone(hipG, buildLimbGeom(`xb_u_${speciesId}_${isFront ? 'f' : 'b'}`, upperR * 0.32, upperR * 0.32, midR * 0.36, midR * 0.36, lUpper, 6));

      kG.position.set(0, -lUpper, 0);
      hipG.add(kG);
      const lMat = hasDarkStockings ? secondaryMat : primaryMat;
      const kneeBall = regVis(new THREE.Mesh(jointBallGeo, lMat), 'limb');
      kneeBall.scale.set(midR * 0.98, midR * 0.96, midR * 1.06);
      kG.add(kneeBall);

      kG.add(
        regVis(
          new THREE.Mesh(
            buildLimbGeom(`ll_v4_${speciesId}_${isFront ? 'f' : 'b'}`, midR * 0.96, midR, lowerR, lowerR * 1.05, lLower, 12),
            lMat
          ),
          'limb'
        )
      );
      addXrayBone(kG, buildLimbGeom(`xb_l_${speciesId}_${isFront ? 'f' : 'b'}`, midR * 0.34, midR * 0.34, lowerR * 0.36, lowerR * 0.36, lLower, 6));

      aG.position.set(0, -lLower, 0);
      kG.add(aG);
      const ankleBall = regVis(new THREE.Mesh(jointBallGeo, lMat), 'limb');
      ankleBall.scale.set(lowerR * 0.98, lowerR * 0.95, lowerR * 1.05);
      aG.add(ankleBall);

      aG.add(
        regVis(
          new THREE.Mesh(
            buildLimbGeom(`la_v4_${speciesId}_${isFront ? 'f' : 'b'}`, lowerR, lowerR, lowerR * 0.85, lowerR * 0.95, lAnkle, 10),
            lMat
          ),
          'limb'
        )
      );

      // Hoof / Paw Terminal
      const footMesh = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `foot_v3_${speciesId}_${isFront ? 'f' : 'b'}`,
            [
              { y: 0.01 * s, z: -lowerR * 0.7, rx: lowerR * 1.05, ry: 0.018 * s },
              {
                y: -0.015 * s,
                z: isPlantigrade ? lowerR * 2.2 : lowerR * 1.35,
                rx: isPlantigrade ? lowerR * 1.35 : lowerR * 1.08,
                ry: 0.015 * s,
              },
            ],
            9
          ),
          isPlantigrade ? lMat : SHARED_HOOF_MAT
        ),
        'limb'
      );
      footMesh.position.set(0, -lAnkle, 0);
      aG.add(footMesh);
    };

    buildQuadLeg(true, -1, legFL, kneeFL, ankleFL);
    buildQuadLeg(true, 1, legFR, kneeFR, ankleFR);
    buildQuadLeg(false, -1, legBL, kneeBL, ankleBL);
    buildQuadLeg(false, 1, legBR, kneeBR, ankleBR);
  }

  // Toggle normal vs X-ray harvest inspection materials
  const setXrayMode = (enabled: boolean, hitZones: AnatomicalZone[] = []) => {
    allVisMeshes.forEach(({ mesh, origMat }) => {
      mesh.material = enabled ? XRAY_BODY_MAT : origMat;
    });
    xrayOnlyMeshes.forEach((m) => {
      m.visible = enabled;
    });
    organMeshes.forEach(({ mesh, zone, xrayMat }) => {
      xrayMat.visible = enabled;
      const isStruck = hitZones.includes(zone);
      mesh.scale.setScalar(isStruck ? 1.12 : 1.0);
      if (isStruck) {
        xrayMat.color.setHex(0xff2828);
        xrayMat.opacity = 0.98;
      } else if (zone === 'heart') {
        xrayMat.color.setHex(0xdc2626);
        xrayMat.opacity = 0.9;
      } else if (zone === 'lungs') {
        xrayMat.color.setHex(0xf472b6);
        xrayMat.opacity = 0.82;
      } else if (zone === 'brain' || zone === 'spine') {
        xrayMat.color.setHex(0xfacc15);
        xrayMat.opacity = 0.88;
      } else {
        xrayMat.color.setHex(0xc084fc);
        xrayMat.opacity = 0.85;
      }
    });
  };

  let lastShadowState: boolean | null = null;
  const setCastShadow = (cast: boolean) => {
    if (lastShadowState === cast) return;
    lastShadowState = cast;
    for (let i = 0; i < allVisMeshes.length; i++) {
      allVisMeshes[i].mesh.castShadow = cast;
    }
  };

  // ===========================================================================
  // SMOOTH JOINT-BENDING ANIMATION SYSTEM
  // ===========================================================================
  const applyAnimation = (
    state: AnimalBehaviorState,
    phase: number,
    dt: number,
    headLookYaw: number,
    headLookPitch: number,
    isWounded = false
  ) => {
    const damp = Math.min(1, Math.max(0.08, dt * 11));

    if (isBird) {
      if (state === 'fly') {
        const flap = Math.sin(phase * 10.5);
        const outerFlap = Math.sin(phase * 10.5 - 0.55);
        const wingAngle = flap * 0.72;
        wingL.rotation.z = THREE.MathUtils.lerp(wingL.rotation.z, wingAngle, damp * 1.4);
        wingR.rotation.z = THREE.MathUtils.lerp(wingR.rotation.z, -wingAngle, damp * 1.4);
        wingOuterL.rotation.z = THREE.MathUtils.lerp(wingOuterL.rotation.z, outerFlap * 0.42, damp * 1.4);
        wingOuterR.rotation.z = THREE.MathUtils.lerp(wingOuterR.rotation.z, -outerFlap * 0.42, damp * 1.4);
        wingL.rotation.y = THREE.MathUtils.lerp(wingL.rotation.y, 0.08, damp);
        wingR.rotation.y = THREE.MathUtils.lerp(wingR.rotation.y, -0.08, damp);
        legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, 1.05, damp);
        legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, 1.05, damp);
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, 0.45, damp);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, -0.42, damp);
        return;
      }

      // Folded wings neatly tucked on ground / water
      wingL.rotation.z = THREE.MathUtils.lerp(wingL.rotation.z, -1.12, damp);
      wingR.rotation.z = THREE.MathUtils.lerp(wingR.rotation.z, 1.12, damp);
      wingL.rotation.y = THREE.MathUtils.lerp(wingL.rotation.y, -0.48, damp);
      wingR.rotation.y = THREE.MathUtils.lerp(wingR.rotation.y, 0.48, damp);
      wingOuterL.rotation.z = THREE.MathUtils.lerp(wingOuterL.rotation.z, -0.35, damp);
      wingOuterR.rotation.z = THREE.MathUtils.lerp(wingOuterR.rotation.z, 0.35, damp);

      if (state === 'swim') {
        const padd = Math.sin(phase * 5.2);
        legBL.rotation.x = 0.55 + padd * 0.35;
        legBR.rotation.x = 0.55 - padd * 0.35;
        if (hips.userData.baseY === undefined) hips.userData.baseY = hips.position.y;
        hips.position.y = (hips.userData.baseY as number) * 0.38;
        hips.rotation.z = Math.sin(phase * 2.1) * 0.04;
      } else if (state === 'walk' || state === 'run') {
        const spd = state === 'run' ? 11.5 : 5.4;
        const w = Math.sin(phase * spd);
        legBL.rotation.x = w * 0.5;
        legBR.rotation.x = -w * 0.5;
        kneeBL.rotation.x = Math.max(0, -w * 0.45);
        kneeBR.rotation.x = Math.max(0, w * 0.45);
        neck.rotation.x = Math.sin(phase * spd * 2) * 0.08 + 0.05;
        if (hips.userData.baseY !== undefined) hips.position.y = hips.userData.baseY as number;
      } else if (state === 'eat' || state === 'drink') {
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, 0.72 + Math.sin(phase * 4.8) * 0.16, damp);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, 0.28 + Math.cos(phase * 4.8) * 0.1, damp);
        tail.rotation.x = THREE.MathUtils.lerp(tail.rotation.x, Math.sin(phase * 6.0) * 0.09, damp);
      } else {
        legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, 0, damp);
        legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, 0, damp);
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, Math.sin(phase * 1.8) * 0.05, damp);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, headLookPitch + Math.sin(phase * 2.5) * 0.06, damp);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headLookYaw, damp);
        tail.rotation.x = THREE.MathUtils.lerp(tail.rotation.x, Math.sin(phase * 3.1) * 0.07, damp);
      }
      return;
    }

    // Quadruped Joint Articulation
    let fl = 0;
    let fr = 0;
    let bl = 0;
    let br = 0;
    let kfl = 0;
    let kfr = 0;
    let kbl = 0;
    let kbr = 0;
    let afl = 0;
    let afr = 0;
    let abl = 0;
    let abr = 0;
    let neckPitch = headLookPitch * 0.45;
    let neckUpPitch = headLookPitch * 0.55;
    let spineFlex = 0;
    let bodyDrop = 0;
    let jawOpen = 0;
    const flick = Math.pow(Math.max(0, Math.sin(phase * 1.9)), 8);
    let earTwitch = Math.sin(phase * 1.4) * 0.06 + flick * 0.22;

    if (state === 'walk' || state === 'investigate') {
      const spd = isWounded ? 3.2 : 4.8;
      const g = phase * spd;
      const sFL = Math.sin(g);
      const sBR = Math.sin(g + 0.15);
      const sFR = Math.sin(g + Math.PI);
      const sBL = Math.sin(g + Math.PI + 0.15);
      const limp = isWounded ? 0.58 : 1.0;

      fl = sFL * 0.44 * limp;
      fr = sFR * 0.44;
      bl = sBL * 0.4 * limp;
      br = sBR * 0.4;

      kfl = Math.max(0, -Math.cos(g)) * 0.62 * limp;
      kfr = Math.max(0, -Math.cos(g + Math.PI)) * 0.62;
      kbl = Math.max(0, Math.cos(g + Math.PI)) * 0.52 * limp;
      kbr = Math.max(0, Math.cos(g)) * 0.52;

      afl = -fl * 0.35;
      afr = -fr * 0.35;
      abl = -bl * 0.42;
      abr = -br * 0.42;

      spineFlex = Math.sin(g * 2) * 0.03;
      bodyDrop = Math.abs(Math.sin(g)) * 0.022 * s;
      neckPitch += Math.sin(g) * 0.06;
    } else if (state === 'run' || state === 'flee') {
      const g = phase * (isWounded ? 7.2 : 11.4);
      const limp = isWounded ? 0.64 : 1.0;

      const sF1 = Math.sin(g);
      const sF2 = Math.sin(g + 0.68);
      const sB1 = Math.sin(g + Math.PI - 0.12);
      const sB2 = Math.sin(g + Math.PI + 0.56);

      fl = sF1 * 0.88 * limp;
      fr = sF2 * 0.88;
      bl = sB1 * 0.84 * limp;
      br = sB2 * 0.84;

      const liftFL = Math.max(0, Math.cos(g));
      const liftFR = Math.max(0, Math.cos(g + 0.68));
      const liftBL = Math.max(0, -Math.cos(g + Math.PI - 0.12));
      const liftBR = Math.max(0, -Math.cos(g + Math.PI + 0.56));

      kfl = 0.16 + liftFL * 1.22 * limp;
      kfr = 0.16 + liftFR * 1.22;
      kbl = 0.22 + liftBL * 1.05 * limp;
      kbr = 0.22 + liftBR * 1.05;

      afl = -0.06 + liftFL * 0.44 * limp;
      afr = -0.06 + liftFR * 0.44;
      abl = -0.14 - liftBL * 0.62 * limp;
      abr = -0.14 - liftBR * 0.62;

      spineFlex = Math.sin(g) * 0.18;
      bodyDrop = Math.sin(g * 2) * 0.044 * s;
      jawOpen = isWounded ? 0.16 : 0.06;
      if (speciesId === 'white_tailed_deer') {
        tail.rotation.x = 1.45; // White-tail upright alarm flag!
      }
    } else if (state === 'eat' || state === 'drink') {
      neckPitch = 0.8 + Math.sin(phase * 3.4) * 0.09;
      neckUpPitch = 0.34 + Math.cos(phase * 3.4) * 0.07;
      jawOpen = Math.max(0, Math.sin(phase * 5.0)) * 0.1;
      chest.scale.y = 1 + Math.sin(phase * 2.1) * 0.015;
    } else if (state === 'groom') {
      neckPitch = 0.42;
      headLookYaw = 0.78 + Math.sin(phase * 4.8) * 0.14;
    } else if (state === 'sleep') {
      bodyDrop = -0.42 * s;
      fl = -1.08;
      fr = -1.08;
      bl = 1.08;
      br = 1.08;
      kfl = 1.95;
      kfr = 1.95;
      kbl = -1.85;
      kbr = -1.85;
      neckPitch = 0.62;
      neckUpPitch = 0.22;
      chest.scale.y = 1 + Math.sin(phase * 1.3) * 0.022;
    } else if (state === 'alert') {
      neckPitch = -0.16;
      neckUpPitch = -0.08;
      earTwitch = 0.28 + flick * 0.15;
    } else {
      chest.scale.y = 1 + Math.sin(phase * 1.9) * 0.018;
      neckPitch += Math.sin(phase * 0.7) * 0.05;
    }

    legFL.rotation.x = THREE.MathUtils.lerp(legFL.rotation.x, fl, damp);
    legFR.rotation.x = THREE.MathUtils.lerp(legFR.rotation.x, fr, damp);
    legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, bl, damp);
    legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, br, damp);
    kneeFL.rotation.x = THREE.MathUtils.lerp(kneeFL.rotation.x, kfl, damp);
    kneeFR.rotation.x = THREE.MathUtils.lerp(kneeFR.rotation.x, kfr, damp);
    kneeBL.rotation.x = THREE.MathUtils.lerp(kneeBL.rotation.x, kbl, damp);
    kneeBR.rotation.x = THREE.MathUtils.lerp(kneeBR.rotation.x, kbr, damp);
    ankleFL.rotation.x = THREE.MathUtils.lerp(ankleFL.rotation.x, afl, damp);
    ankleFR.rotation.x = THREE.MathUtils.lerp(ankleFR.rotation.x, afr, damp);
    ankleBL.rotation.x = THREE.MathUtils.lerp(ankleBL.rotation.x, abl, damp);
    ankleBR.rotation.x = THREE.MathUtils.lerp(ankleBR.rotation.x, abr, damp);
    spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, spineFlex, damp);
    neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, neckPitch, damp);
    neckUpper.rotation.x = THREE.MathUtils.lerp(neckUpper.rotation.x, neckUpPitch, damp);
    neck.rotation.y = THREE.MathUtils.lerp(neck.rotation.y, headLookYaw * 0.6, damp);
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headLookYaw * 0.4, damp);
    jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, jawOpen, damp);
    if (speciesId !== 'white_tailed_deer' || (state !== 'run' && state !== 'flee')) {
      tail.rotation.x = THREE.MathUtils.lerp(tail.rotation.x, 0, damp);
    }
    tail.rotation.y = Math.sin(phase * 2.2) * 0.16;
    tailTip.rotation.y = Math.sin(phase * 2.2 - 0.6) * 0.22;
    earL.rotation.x = earTwitch;
    earR.rotation.x = -earTwitch * 0.5;

    if (hips.userData.baseY === undefined) hips.userData.baseY = hips.position.y;
    hips.position.y = (hips.userData.baseY as number) + bodyDrop;
  };

  const applyTaxidermyPose = (pose: TaxidermyPose, headOnly = false) => {
    if (headOnly) {
      // Flush wall-plaque shoulder bust seated cleanly at z = 0 against lodge plaque face
      hips.position.set(0, 0, 0);
      spine.position.set(0, 0, 0);
      chest.position.set(0, 0, 0);
      legFL.visible = false;
      legFR.visible = false;
      legBL.visible = false;
      legBR.visible = false;
      tail.visible = false;
      hips.children.forEach((c) => {
        if (c !== spine) c.visible = false;
      });
      spine.children.forEach((c) => {
        if (c !== chest) c.visible = false;
      });
      chest.children.forEach((c) => {
        if (c !== neck && c !== bustCollar) c.visible = false;
      });
      if (bustCollar) bustCollar.visible = true;
      neck.position.set(0, -0.02 * s, 0.08 * s);
      neck.rotation.set(0.06, 0.14, 0);
      head.rotation.set(-0.08, 0.08, 0);
      return;
    }

    if (pose === 'walking') {
      applyAnimation('walk', 0.85, 1, 0.15, 0);
    } else if (pose === 'grazing') {
      applyAnimation('eat', 0.2, 1, -0.1, 0);
    } else if (pose === 'rearing' && !isBird) {
      hips.rotation.x = -0.52;
      legFL.rotation.x = -0.7;
      legFR.rotation.x = -0.9;
      kneeFL.rotation.x = 1.15;
      kneeFR.rotation.x = 1.05;
      neck.rotation.x = 0.24;
    } else if (pose === 'roaring') {
      applyAnimation('alert', 0, 1, 0, -0.35);
      neck.rotation.x = -0.35;
      jaw.rotation.x = 0.28;
    } else {
      applyAnimation('alert', 0, 1, 0.2, -0.08);
    }
  };

  return {
    root,
    hips,
    spine,
    chest,
    neck,
    neckUpper,
    head,
    jaw,
    tail,
    tailTip,
    earL,
    earR,
    wingL,
    wingOuterL,
    wingR,
    wingOuterR,
    legFL,
    kneeFL,
    ankleFL,
    legFR,
    kneeFR,
    ankleFR,
    legBL,
    kneeBL,
    ankleBL,
    legBR,
    kneeBR,
    ankleBR,
    hitMeshes,
    setXrayMode,
    setCastShadow,
    applyAnimation,
    applyTaxidermyPose,
  };
}

function constrainPair(a: RagdollNode, b: RagdollNode, targetDist: number) {
  const dx = b.pos.x - a.pos.x;
  const dy = b.pos.y - a.pos.y;
  const dz = b.pos.z - a.pos.z;
  const dist = Math.hypot(dx, dy, dz) || 0.0001;
  const diff = (dist - targetDist) / dist;
  const ox = dx * 0.5 * diff;
  const oy = dy * 0.5 * diff;
  const oz = dz * 0.5 * diff;
  a.pos.x += ox;
  a.pos.y += oy;
  a.pos.z += oz;
  b.pos.x -= ox;
  b.pos.y -= oy;
  b.pos.z -= oz;
}

export function createArticulatedRagdoll(
  worldPos: THREE.Vector3,
  headingRad: number,
  bodyScale: number,
  impulseDir: THREE.Vector3
): ArticulatedRagdoll {
  const bodyLength = 0.72 * bodyScale;
  const legLength = 0.65 * bodyScale;
  const fwdX = Math.sin(headingRad);
  const fwdZ = Math.cos(headingRad);
  const sideX = Math.cos(headingRad);
  const sideZ = -Math.sin(headingRad);

  const mkNode = (ox: number, oy: number, oz: number, r: number, extraVel = 0): RagdollNode => {
    const p = new THREE.Vector3(worldPos.x + ox, worldPos.y + oy, worldPos.z + oz);
    const prev = p.clone().addScaledVector(impulseDir, -(0.03 + extraVel));
    return { pos: p, prev, radius: r };
  };

  const pelvis = mkNode(-fwdX * bodyLength * 0.4, legLength, -fwdZ * bodyLength * 0.4, 0.18 * bodyScale, 0.04);
  const chest = mkNode(fwdX * bodyLength * 0.4, legLength + 0.05 * bodyScale, fwdZ * bodyLength * 0.4, 0.2 * bodyScale, 0.06);
  const head = mkNode(fwdX * bodyLength * 0.8, legLength + 0.35 * bodyScale, fwdZ * bodyLength * 0.8, 0.12 * bodyScale, 0.08);

  const footFL = mkNode(fwdX * bodyLength * 0.35 - sideX * 0.16 * bodyScale, legLength * 0.08, fwdZ * bodyLength * 0.35 - sideZ * 0.16 * bodyScale, 0.06 * bodyScale);
  const footFR = mkNode(fwdX * bodyLength * 0.35 + sideX * 0.16 * bodyScale, legLength * 0.08, fwdZ * bodyLength * 0.35 + sideZ * 0.16 * bodyScale, 0.06 * bodyScale);
  const footBL = mkNode(-fwdX * bodyLength * 0.35 - sideX * 0.16 * bodyScale, legLength * 0.08, -fwdZ * bodyLength * 0.35 - sideZ * 0.16 * bodyScale, 0.06 * bodyScale);
  const footBR = mkNode(-fwdX * bodyLength * 0.35 + sideX * 0.16 * bodyScale, legLength * 0.08, -fwdZ * bodyLength * 0.35 + sideZ * 0.16 * bodyScale, 0.06 * bodyScale);

  const nodes = [pelvis, chest, head, footFL, footFR, footBL, footBR];
  const rollSide = Math.random() < 0.5 ? -1 : 1;
  const ragCenter = new THREE.Vector3();
  const ragDir = new THREE.Vector3();

  return {
    active: true,
    settled: false,
    timer: 0,
    chest,
    pelvis,
    head,
    footFL,
    footFR,
    footBL,
    footBR,
    bodyLength,
    legLength,
    update(dt: number, rig: AnimalSkeletonRig) {
      if (this.settled) return;
      this.timer += dt;
      const step = Math.min(dt, 0.033);
      const gravity = -19.5 * step * step;
      const damping = 0.955;

      for (const n of nodes) {
        const vx = (n.pos.x - n.prev.x) * damping;
        const vy = (n.pos.y - n.prev.y) * damping;
        const vz = (n.pos.z - n.prev.z) * damping;
        n.prev.copy(n.pos);
        n.pos.x += vx;
        n.pos.y += vy + gravity;
        n.pos.z += vz;
      }

      if (this.timer < 0.35) {
        chest.pos.x += sideX * rollSide * 0.018 * bodyScale;
        chest.pos.z += sideZ * rollSide * 0.018 * bodyScale;
      }

      let anyGroundContact = false;
      for (let iter = 0; iter < 5; iter++) {
        constrainPair(pelvis, chest, bodyLength * 0.8);
        constrainPair(chest, head, bodyLength * 0.55);
        constrainPair(chest, footFL, legLength * 0.88);
        constrainPair(chest, footFR, legLength * 0.88);
        constrainPair(pelvis, footBL, legLength * 0.88);
        constrainPair(pelvis, footBR, legLength * 0.88);
        constrainPair(pelvis, head, bodyLength * 1.25);

        for (const n of nodes) {
          const gy = groundHeightAt(n.pos.x, n.pos.z) + n.radius;
          if (n.pos.y < gy) {
            n.pos.y = gy;
            n.prev.x = THREE.MathUtils.lerp(n.prev.x, n.pos.x, 0.42);
            n.prev.z = THREE.MathUtils.lerp(n.prev.z, n.pos.z, 0.42);
            anyGroundContact = true;
          }
        }
      }

      ragCenter.copy(pelvis.pos).add(chest.pos).multiplyScalar(0.5);
      rig.root.position.copy(ragCenter);

      ragDir.copy(chest.pos).sub(pelvis.pos).normalize();
      const yaw = Math.atan2(ragDir.x, ragDir.z);
      const pitch = -Math.asin(THREE.MathUtils.clamp(ragDir.y, -0.95, 0.95));
      const roll = rollSide * Math.min(1.42, this.timer * 3.8);

      rig.root.rotation.set(pitch, yaw, roll, 'YXZ');
      rig.hips.position.set(0, 0, -bodyLength * 0.25);

      rig.neck.rotation.x = THREE.MathUtils.lerp(rig.neck.rotation.x, 0.52, 0.15);
      rig.neck.rotation.z = THREE.MathUtils.lerp(rig.neck.rotation.z, rollSide * 0.32, 0.15);
      rig.legFL.rotation.x = THREE.MathUtils.lerp(rig.legFL.rotation.x, -0.55, 0.12);
      rig.legFR.rotation.x = THREE.MathUtils.lerp(rig.legFR.rotation.x, 0.35, 0.12);
      rig.legBL.rotation.x = THREE.MathUtils.lerp(rig.legBL.rotation.x, 0.65, 0.12);
      rig.legBR.rotation.x = THREE.MathUtils.lerp(rig.legBR.rotation.x, -0.25, 0.12);
      rig.kneeFL.rotation.x = THREE.MathUtils.lerp(rig.kneeFL.rotation.x, 1.1, 0.12);
      rig.kneeFR.rotation.x = THREE.MathUtils.lerp(rig.kneeFR.rotation.x, 0.6, 0.12);
      rig.kneeBL.rotation.x = THREE.MathUtils.lerp(rig.kneeBL.rotation.x, -1.0, 0.12);
      rig.kneeBR.rotation.x = THREE.MathUtils.lerp(rig.kneeBR.rotation.x, -0.5, 0.12);
      rig.ankleFL.rotation.x = THREE.MathUtils.lerp(rig.ankleFL.rotation.x, -0.5, 0.12);
      rig.ankleBR.rotation.x = THREE.MathUtils.lerp(rig.ankleBR.rotation.x, 0.4, 0.12);

      if (this.timer > 3.2 && anyGroundContact && Math.abs(chest.pos.y - chest.prev.y) < 0.008) {
        this.settled = true;
      } else if (this.timer > 7.5) {
        this.settled = true;
      }
    },
  };
}
