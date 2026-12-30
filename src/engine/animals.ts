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
  color: 0xc28624,
  roughness: 0.08,
  metalness: 0.28,
  flatShading: false,
});
const SHARED_EYE_GLINT_MAT = new THREE.MeshBasicMaterial({ color: 0xf8fbff });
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
const SHARED_ANTLER_TIP_MAT = new THREE.MeshStandardMaterial({
  color: 0xf1e8d3,
  roughness: 0.28,
  metalness: 0.04,
  flatShading: false,
});
const SHARED_DEER_EYE_MAT = new THREE.MeshStandardMaterial({
  color: 0x1a0f08,
  roughness: 0.04,
  metalness: 0.14,
  flatShading: false,
});
const SHARED_GATOR_GUM_MAT = new THREE.MeshStandardMaterial({
  color: 0x8e4b45,
  roughness: 0.38,
  metalness: 0.02,
  flatShading: false,
});
const SHARED_GATOR_CLAW_MAT = new THREE.MeshStandardMaterial({
  color: 0x26201a,
  roughness: 0.32,
  metalness: 0.08,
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
    uRimColor: { value: new THREE.Color(0x67e8f9) },
    uCoreColor: { value: new THREE.Color(0x041a28) },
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
      float fresnel = pow(1.0 - ndv, 2.35);
      vec3 col = mix(uCoreColor, uRimColor, fresnel * 1.15);
      float alpha = mix(0.035, 0.56, fresnel);
      gl_FragColor = vec4(col, alpha);
    }
  `,
});

const XRAY_BONE_MAT = new THREE.MeshStandardMaterial({
  color: 0xe6f4ff,
  emissive: 0x2b5d7a,
  emissiveIntensity: 0.34,
  roughness: 0.44,
  metalness: 0.04,
  transparent: true,
  opacity: 0.46,
  depthWrite: false,
});

let cachedBrainTex: THREE.CanvasTexture | null = null;
function getBrainCorticalTex(): THREE.CanvasTexture {
  if (cachedBrainTex) return cachedBrainTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e5a446';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#7c3f12';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 20; i++) {
    const y = (i / 20) * 128;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(32, y + ((i % 2) * 2 - 1) * 10, 96, y - ((i % 2) * 2 - 1) * 10, 128, y);
    ctx.stroke();
  }
  cachedBrainTex = new THREE.CanvasTexture(c);
  cachedBrainTex.wrapS = THREE.RepeatWrapping;
  cachedBrainTex.wrapT = THREE.RepeatWrapping;
  cachedBrainTex.colorSpace = THREE.SRGBColorSpace;
  return cachedBrainTex;
}

const XRAY_AORTA_MAT = new THREE.MeshPhysicalMaterial({
  color: 0xbe123c,
  emissive: 0x6b0b22,
  emissiveIntensity: 0.35,
  roughness: 0.3,
  clearcoat: 0.65,
  depthWrite: true,
});
const XRAY_VEIN_MAT = new THREE.MeshPhysicalMaterial({
  color: 0x3b82f6,
  emissive: 0x1e3a8a,
  emissiveIntensity: 0.32,
  roughness: 0.34,
  clearcoat: 0.5,
  depthWrite: true,
});
const XRAY_TRACHEA_MAT = new THREE.MeshStandardMaterial({
  color: 0xcbe8f6,
  emissive: 0x2f6a86,
  emissiveIntensity: 0.3,
  roughness: 0.42,
  transparent: true,
  opacity: 0.85,
  depthWrite: true,
});
const XRAY_GALL_MAT = new THREE.MeshPhysicalMaterial({
  color: 0x10b981,
  emissive: 0x065f46,
  emissiveIntensity: 0.4,
  roughness: 0.25,
  clearcoat: 0.72,
  depthWrite: true,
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

const PATTERN_MAT_CACHE = new Map<string, THREE.MeshPhysicalMaterial>();

function getZebraStripeMat(baseHex: string, stripeHex: string): THREE.MeshPhysicalMaterial {
  const key = `zebra_${baseHex}_${stripeHex}`;
  const existing = PATTERN_MAT_CACHE.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = stripeHex;
  const stripes = 11;
  for (let i = 0; i < stripes; i++) {
    const y0 = (i / stripes) * 256;
    const bandH = 9.5 + (i % 3) * 2.2;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 8) {
      const wave = Math.sin((x / 256) * Math.PI * 2 + i * 0.7) * 5.5 + Math.cos((x / 256) * Math.PI * 4) * 2.2;
      const y = y0 + wave;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let x = 256; x >= 0; x -= 8) {
      const wave = Math.sin((x / 256) * Math.PI * 2 + i * 0.7) * 5.5 + Math.cos((x / 256) * Math.PI * 4) * 2.2;
      const taper = 0.72 + Math.sin((x / 256) * Math.PI) * 0.28;
      ctx.lineTo(x, y0 + wave + bandH * taper);
    }
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    normalMap: activePbrPack ? activePbrPack.furNormal : null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.74,
    metalness: 0.02,
    sheen: 0.24,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xf2ede4),
  });
  PATTERN_MAT_CACHE.set(key, mat);
  return mat;
}

function getSnowLeopardMat(baseHex: string, spotHex: string): THREE.MeshPhysicalMaterial {
  const key = `snowlep_${baseHex}_${spotHex}`;
  const existing = PATTERN_MAT_CACHE.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(9073);
  for (let i = 0; i < 48; i++) {
    const cx = rand() * 256;
    const cy = rand() * 256;
    const rx = 8 + rand() * 9;
    const ry = 7 + rand() * 8;
    // Wrap seamlessly across tile edges
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -30 || px > 286 || py < -30 || py > 286) continue;
        // Soft tawny inner core
        ctx.fillStyle = '#9e9788';
        ctx.beginPath();
        ctx.ellipse(px, py, rx * 0.62, ry * 0.62, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
        // Charcoal rosette ring broken into organic lobes
        ctx.strokeStyle = spotHex;
        ctx.lineWidth = 3.2 + rand() * 1.8;
        ctx.setLineDash([7, 3.5]);
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
  // Small solid spots between rosettes
  ctx.fillStyle = spotHex;
  for (let i = 0; i < 34; i++) {
    const sx = rand() * 256;
    const sy = rand() * 256;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2 + rand() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    normalMap: activePbrPack ? activePbrPack.furNormal : null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.78,
    metalness: 0.02,
    sheen: 0.36,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(0xeef2f5),
  });
  PATTERN_MAT_CACHE.set(key, mat);
  return mat;
}

function getAlligatorScaleMat(baseHex: string, seamHex: string): THREE.MeshPhysicalMaterial {
  const key = `gator_v2_${baseHex}_${seamHex}`;
  const existing = PATTERN_MAT_CACHE.get(key);
  if (existing) return existing;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = seamHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, 0, size, size);

  const cols = 14;
  const rows = 18;
  const cw = size / cols;
  const rh = size / rows;
  const rand = seededRand(4129);
  // Subtle swamp moss & charcoal mottling bands across hide
  for (let i = 0; i < 42; i++) {
    const mx = rand() * size;
    const my = rand() * size;
    const rad = 28 + rand() * 58;
    const grad = ctx.createRadialGradient(mx, my, 4, mx, my, rad);
    grad.addColorStop(0, rand() > 0.45 ? 'rgba(18,22,15,0.28)' : 'rgba(62,74,46,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(mx - rad, my - rad, rad * 2, rad * 2);
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = 0.78 + rand() * 0.42;
      const col = new THREE.Color(baseHex).multiplyScalar(shade);
      const pad = 2.1;
      const x = c * cw + (r % 2 === 0 ? 0 : cw * 0.25) + pad;
      const y = r * rh + pad;
      const w = cw - pad * 2;
      const h = rh - pad * 2;

      ctx.fillStyle = `#${col.getHexString()}`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 4.5);
      ctx.fill();

      // Central osteoderm ridge highlight & wet bevel
      ctx.fillStyle = 'rgba(10,12,8,0.28)';
      ctx.fillRect(x + 2, y + h - 4, w - 4, 2.6);
      ctx.fillStyle = 'rgba(218,228,195,0.12)';
      ctx.fillRect(x + 3, y + 2, w - 6, 3.2);
      ctx.fillStyle = 'rgba(225,235,205,0.09)';
      ctx.fillRect(x + w * 0.44, y + 3, w * 0.14, h - 6);

      // Matching bump height for realistic sunlit scale relief
      bCtx.fillStyle = '#b4b4b4';
      bCtx.beginPath();
      bCtx.roundRect(x, y, w, h, 4.5);
      bCtx.fill();
      bCtx.fillStyle = '#efefef';
      bCtx.fillRect(x + w * 0.42, y + 2, w * 0.16, h - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.needsUpdate = true;

  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    bumpMap: bumpTex,
    bumpScale: 0.022,
    roughness: 0.28,
    metalness: 0.08,
    clearcoat: 0.68,
    clearcoatRoughness: 0.22,
  });
  PATTERN_MAT_CACHE.set(key, mat);
  return mat;
}

function getSpottedDeerMat(baseHex: string, spotHex: string, dense = false): THREE.MeshPhysicalMaterial {
  const key = `spotdeer_v2_${baseHex}_${spotHex}_${dense ? 'd' : 's'}`;
  const existing = PATTERN_MAT_CACHE.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const baseCol = new THREE.Color(baseHex);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Directional soft hair-grain shading & subtle counter-shading
  const rand = seededRand(dense ? 3301 : 7187);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = rand() > 0.48 ? 'rgba(255,248,232,0.065)' : 'rgba(24,15,8,0.095)';
    ctx.fillRect(rand() * 512, rand() * 512, 1.4 + rand() * 1.8, 12 + rand() * 20);
  }
  const darkHex = `#${baseCol.clone().multiplyScalar(0.76).getHexString()}`;
  const spineGrad = ctx.createLinearGradient(0, 0, 0, 512);
  spineGrad.addColorStop(0, `${darkHex}44`);
  spineGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
  spineGrad.addColorStop(1, `${darkHex}44`);
  ctx.fillStyle = spineGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Natural soft dappled white flank spots (arranged in gentle longitudinal rows for chital/axis realism)
  const rows = dense ? 9 : 6;
  const perRow = dense ? 13 : 9;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < perRow; c++) {
      const cx = (c / perRow) * 512 + (r % 2) * 18 + (rand() - 0.5) * 18;
      const cy = 36 + (r / (rows - 1)) * 440 + (rand() - 0.5) * 20;
      const rx = (dense ? 5.2 : 6.0) + rand() * 5.2;
      const ry = (dense ? 4.2 : 4.8) + rand() * 3.8;
      const sGrad = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, rx * 1.1);
      sGrad.addColorStop(0, spotHex);
      sGrad.addColorStop(0.68, spotHex);
      sGrad.addColorStop(1, 'rgba(245,238,224,0)');
      ctx.globalAlpha = 0.72 + rand() * 0.24;
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 1.15, ry * 1.15, (rand() - 0.5) * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    normalMap: activePbrPack ? activePbrPack.furNormal : null,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.75,
    metalness: 0.02,
    sheen: 0.44,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xf7ecd8),
  });
  PATTERN_MAT_CACHE.set(key, mat);
  return mat;
}

function getDeerCoatMat(baseHex: string, backHex: string): THREE.MeshPhysicalMaterial {
  const key = `deercoat_v1_${baseHex}_${backHex}`;
  const existing = PATTERN_MAT_CACHE.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, backHex);
  grad.addColorStop(0.45, baseHex);
  grad.addColorStop(1, baseHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(5231);
  for (let i = 0; i < 880; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,246,228,0.06)' : 'rgba(20,12,6,0.08)';
    ctx.fillRect(rand() * 256, rand() * 256, 1.2 + rand() * 1.4, 10 + rand() * 18);
  }
  // Subtle natural flank mottling for photographic depth
  for (let i = 0; i < 24; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 18 + rand() * 30;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, rand() > 0.5 ? 'rgba(255,244,225,0.06)' : 'rgba(28,16,8,0.07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    normalMap: activePbrPack ? activePbrPack.furNormal : null,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.77,
    metalness: 0.02,
    sheen: 0.45,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xf6ead6),
  });
  PATTERN_MAT_CACHE.set(key, mat);
  return mat;
}

function getBobcatCoatMat(baseHex: string, spotHex: string): THREE.MeshPhysicalMaterial {
  const key = `bobcat_${baseHex}_${spotHex}`;
  const existing = PATTERN_MAT_CACHE.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(5417);
  for (let i = 0; i < 360; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,244,226,0.06)' : 'rgba(24,16,10,0.08)';
    ctx.fillRect(rand() * 256, rand() * 256, 2, 10 + rand() * 12);
  }
  ctx.fillStyle = spotHex;
  for (let i = 0; i < 84; i++) {
    ctx.globalAlpha = 0.55 + rand() * 0.35;
    ctx.beginPath();
    ctx.ellipse(rand() * 256, rand() * 256, 2.5 + rand() * 4.5, 2 + rand() * 3.5, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    normalMap: activePbrPack ? activePbrPack.furNormal : null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.78,
    metalness: 0.02,
    sheen: 0.36,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xf3e4cd),
  });
  PATTERN_MAT_CACHE.set(key, mat);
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
    const steps = 5;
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
  const subPerSeg = rings.length >= 5 ? 3 : 4;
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
  const useSides = isXray ? Math.max(8, sides) : Math.min(30, Math.max(22, Math.round(sides * 1.85)));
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
  const useSides = isXray ? Math.max(8, sides) : Math.min(26, Math.max(18, Math.round(sides * 1.7)));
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
  const useSides = Math.max(14, sides + 6);
  const rowLen = useSides + 1;
  const resampled: THREE.Vector3[] =
    points.length >= 2
      ? new THREE.CatmullRomCurve3(points).getPoints(Math.max(16, points.length * 4))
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
  const tineJitter = (amt = 0.06) => (rnd() - 0.5) * amt;

  const createHalf = (side: -1 | 1): THREE.Group => {
    const sideGrp = new THREE.Group();

    // Realistic double-tiered pearled coronet burr at pedicle base
    const burr = new THREE.Mesh(
      buildSculptedLoft(`antler_burr_v2_${speciesId}`, [
        { y: -0.012 * s, z: 0, rx: 0.026 * s, ry: 0.026 * s },
        { y: 0.004 * s, z: 0, rx: 0.036 * s, ry: 0.036 * s },
        { y: 0.02 * s, z: 0, rx: 0.028 * s, ry: 0.028 * s },
      ], 10),
      SHARED_ANTLER_BURR_MAT
    );
    burr.position.set(side * 0.05 * s, 0, -0.008 * s);
    sideGrp.add(burr);

    const addBeam = (pts: THREE.Vector3[], r0: number, r1: number, mat: THREE.Material = SHARED_ANTLER_MAT) => {
      const m = new THREE.Mesh(buildFacetedTubeCurve(pts, r0, r1, 9), mat);
      sideGrp.add(m);
    };
    const addTineWithTip = (pts: THREE.Vector3[], r0: number, r1 = 0.003 * s) => {
      addBeam(pts, r0, Math.max(r1, r0 * 0.42), SHARED_ANTLER_MAT);
      if (pts.length >= 2) {
        const pPrev = pts[pts.length - 2];
        const pEnd = pts[pts.length - 1];
        const dir = pEnd.clone().sub(pPrev).normalize();
        const tipStart = pEnd.clone().addScaledVector(dir, -Math.min(0.05 * s, pEnd.distanceTo(pPrev) * 0.45));
        addBeam([tipStart, pEnd.clone().addScaledVector(dir, 0.014 * s)], Math.max(r1 * 1.6, r0 * 0.48), r1 * 0.55, SHARED_ANTLER_TIP_MAT);
      }
    };

    if (speciesId === 'muntjac') {
      // Short furred pedicle rising into swept-back dagger-hook antlers
      addBeam(
        [
          new THREE.Vector3(side * 0.042 * s, -0.01 * s, -0.015 * s),
          new THREE.Vector3(side * 0.055 * s, 0.065 * s, -0.032 * s),
        ],
        0.019 * s,
        0.014 * s,
        SHARED_ANTLER_BURR_MAT
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.055 * s, 0.062 * s, -0.03 * s),
          new THREE.Vector3(side * 0.065 * s, 0.14 * s, -0.06 * s),
          new THREE.Vector3(side * 0.045 * s, 0.195 * s, -0.088 * s),
        ],
        0.014 * s,
        0.003 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.056 * s, 0.075 * s, -0.025 * s),
          new THREE.Vector3(side * 0.052 * s, 0.105 * s, 0.025 * s),
        ],
        0.009 * s,
        0.0025 * s
      );
      return sideGrp;
    }

    if (speciesId === 'roe_deer') {
      // Classic pearled upright 6-point European roebuck rack
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.044 * s, 0, -0.005 * s),
          new THREE.Vector3(side * 0.068 * s, 0.11 * s, -0.022 * s),
          new THREE.Vector3(side * 0.084 * s, 0.24 * s, 0.008 * s),
          new THREE.Vector3(side * (0.062 + tineJitter(0.02)) * s, 0.37 * s, -0.018 * s),
        ],
        0.02 * s,
        0.0035 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.072 * s, 0.155 * s, -0.005 * s),
          new THREE.Vector3(side * 0.056 * s, 0.22 * s, 0.055 * s),
          new THREE.Vector3(side * 0.042 * s, 0.275 * s, 0.092 * s),
        ],
        0.012 * s,
        0.003 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.08 * s, 0.225 * s, -0.008 * s),
          new THREE.Vector3(side * 0.104 * s, 0.29 * s, -0.052 * s),
          new THREE.Vector3(side * 0.11 * s, 0.345 * s, -0.085 * s),
        ],
        0.011 * s,
        0.003 * s
      );
      return sideGrp;
    }

    if (speciesId === 'white_tailed_deer') {
      // Trophy sweeping outward-then-forward crescent basket with tall arched G1-G4 ivory tines
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.05 * s, 0, -0.008 * s),
          new THREE.Vector3(side * (0.16 + tineJitter(0.025)) * s, 0.14 * s, -0.085 * s),
          new THREE.Vector3(side * 0.255 * s, 0.26 * s, 0.02 * s),
          new THREE.Vector3(side * 0.225 * s, 0.305 * s, 0.18 * s),
          new THREE.Vector3(side * 0.14 * s, 0.32 * s, 0.31 * s),
          new THREE.Vector3(side * 0.085 * s, 0.335 * s, 0.375 * s),
        ],
        0.024 * s,
        0.004 * s
      );
      // Curved G1 brow tine
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.105 * s, 0.075 * s, -0.05 * s),
          new THREE.Vector3(side * 0.085 * s, 0.16 * s, -0.005 * s),
          new THREE.Vector3(side * 0.068 * s, 0.225 * s, 0.032 * s),
        ],
        0.013 * s,
        0.003 * s
      );
      // Tall sweeping G2, G3, G4 vertical tines
      [
        { bx: 0.245, by: 0.245, bz: 0.0, h: 0.22, fz: 0.02 },
        { bx: 0.23, by: 0.292, bz: 0.145, h: 0.195, fz: 0.03 },
        { bx: 0.175, by: 0.315, bz: 0.26, h: 0.145, fz: 0.035 },
      ].forEach((t, idx) => {
        const bx = side * t.bx * s;
        addTineWithTip(
          [
            new THREE.Vector3(bx, t.by * s, t.bz * s),
            new THREE.Vector3(bx * 0.96, (t.by + t.h * 0.55) * s, (t.bz + t.fz * 0.4) * s),
            new THREE.Vector3(bx * 0.88 + side * (idx === 0 ? 0.012 : 0) * s, (t.by + t.h) * s, (t.bz + t.fz) * s),
          ],
          (0.014 - idx * 0.0012) * s,
          0.003 * s
        );
      });
      return sideGrp;
    }

    if (speciesId === 'moose') {
      // Colossal outward stalks flaring into huge sculpted curved palmate paddles lined with ivory points
      addBeam(
        [
          new THREE.Vector3(side * 0.072 * s, 0, -0.01 * s),
          new THREE.Vector3(side * 0.28 * s, 0.055 * s, -0.045 * s),
          new THREE.Vector3(side * 0.47 * s, 0.165 * s, -0.018 * s),
        ],
        0.035 * s,
        0.028 * s
      );
      const palm = new THREE.Mesh(
        buildSculptedLoft(
          `moose_palm_v2_${side}`,
          [
            { y: 0.06 * s, z: -0.05 * s, rx: 0.14 * s, ry: 0.028 * s },
            { y: 0.16 * s, z: 0.0 * s, rx: 0.26 * s, ry: 0.032 * s },
            { y: 0.27 * s, z: 0.05 * s, rx: 0.29 * s, ry: 0.026 * s },
            { y: 0.37 * s, z: -0.01 * s, rx: 0.19 * s, ry: 0.02 * s },
            { y: 0.42 * s, z: -0.05 * s, rx: 0.09 * s, ry: 0.014 * s },
          ],
          10
        ),
        SHARED_ANTLER_MAT
      );
      palm.position.set(side * 0.48 * s, 0.04 * s, 0.01 * s);
      palm.rotation.set(0.24, side * 0.36, -side * 0.34);
      sideGrp.add(palm);

      // Forward brow fork mini-paddle
      for (let b = 0; b < 3; b++) {
        addTineWithTip(
          [
            new THREE.Vector3(side * (0.31 + b * 0.04) * s, 0.1 * s, 0.06 * s),
            new THREE.Vector3(side * (0.3 + b * 0.05) * s, (0.16 + b * 0.03) * s, (0.21 - b * 0.02) * s),
            new THREE.Vector3(side * (0.26 + b * 0.055) * s, (0.25 + b * 0.02) * s, (0.28 - b * 0.03) * s),
          ],
          0.016 * s,
          0.004 * s
        );
      }

      // 8 dramatic curved edge tines fanning around upper paddle rim
      for (let t = 0; t < 8; t++) {
        const u = t / 7;
        const a = -0.82 + u * 1.68;
        const tx = side * (0.44 + Math.cos(a) * 0.22) * s;
        const ty = (0.26 + Math.sin(a) * 0.08 + (t % 2) * 0.02) * s;
        const tz = (0.16 - u * 0.3) * s;
        addTineWithTip(
          [
            new THREE.Vector3(tx, ty - 0.03 * s, tz),
            new THREE.Vector3(tx + side * 0.06 * s, ty + 0.085 * s, tz + 0.025 * s),
            new THREE.Vector3(tx + side * 0.095 * s, ty + 0.18 * s, tz + 0.06 * s),
          ],
          0.016 * s,
          0.004 * s
        );
      }
      return sideGrp;
    }

    if (speciesId === 'fallow_deer') {
      // Sweeping lower beam with crisp brow/trez tines flaring into scalloped palmate blade with rear spellers
      addBeam(
        [
          new THREE.Vector3(side * 0.05 * s, 0, 0),
          new THREE.Vector3(side * 0.135 * s, 0.155 * s, -0.055 * s),
          new THREE.Vector3(side * 0.24 * s, 0.35 * s, -0.09 * s),
        ],
        0.021 * s,
        0.016 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.078 * s, 0.055 * s, -0.01 * s),
          new THREE.Vector3(side * 0.095 * s, 0.105 * s, 0.095 * s),
          new THREE.Vector3(side * 0.08 * s, 0.17 * s, 0.14 * s),
        ],
        0.012 * s,
        0.003 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.16 * s, 0.21 * s, -0.065 * s),
          new THREE.Vector3(side * 0.2 * s, 0.275 * s, 0.055 * s),
        ],
        0.012 * s,
        0.003 * s
      );
      const blade = new THREE.Mesh(
        buildSculptedLoft(
          `fallow_palm_v2_${side}`,
          [
            { y: 0.26 * s, z: -0.085 * s, rx: 0.055 * s, ry: 0.015 * s },
            { y: 0.4 * s, z: -0.105 * s, rx: 0.128 * s, ry: 0.017 * s },
            { y: 0.54 * s, z: -0.08 * s, rx: 0.108 * s, ry: 0.014 * s },
            { y: 0.62 * s, z: -0.055 * s, rx: 0.062 * s, ry: 0.011 * s },
          ],
          10
        ),
        SHARED_ANTLER_MAT
      );
      blade.position.x = side * 0.235 * s;
      blade.rotation.y = side * 0.34;
      blade.rotation.z = -side * 0.22;
      sideGrp.add(blade);
      for (let sp = 0; sp < 5; sp++) {
        const py = (0.34 + sp * 0.072) * s;
        addTineWithTip(
          [
            new THREE.Vector3(side * (0.28 + (sp % 2) * 0.01) * s, py, -0.16 * s),
            new THREE.Vector3(side * (0.32 + (sp % 2) * 0.01) * s, py + 0.045 * s, -0.225 * s),
          ],
          0.01 * s,
          0.0028 * s
        );
      }
      return sideGrp;
    }

    if (speciesId === 'axis_deer') {
      // Axis (Chital): breathtaking sweeping lyrate 3-point rack with long angled brow tine
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.05 * s, 0, -0.01 * s),
          new THREE.Vector3(side * 0.175 * s, 0.17 * s, -0.11 * s),
          new THREE.Vector3(side * 0.265 * s, 0.39 * s, -0.16 * s),
          new THREE.Vector3(side * (0.23 + tineJitter(0.025)) * s, 0.6 * s, -0.04 * s),
          new THREE.Vector3(side * 0.15 * s, 0.74 * s, 0.11 * s),
        ],
        0.022 * s,
        0.0038 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.068 * s, 0.042 * s, -0.008 * s),
          new THREE.Vector3(side * 0.095 * s, 0.095 * s, 0.135 * s),
          new THREE.Vector3(side * 0.072 * s, 0.2 * s, 0.235 * s),
        ],
        0.014 * s,
        0.003 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.25 * s, 0.46 * s, -0.11 * s),
          new THREE.Vector3(side * 0.315 * s, 0.59 * s, -0.135 * s),
          new THREE.Vector3(side * 0.33 * s, 0.69 * s, -0.115 * s),
        ],
        0.013 * s,
        0.003 * s
      );
      return sideGrp;
    }

    if (speciesId === 'mule_deer') {
      // Classic wide dichotomous Y-forked mule deer trophy antlers + small crisp brow tines
      addBeam(
        [
          new THREE.Vector3(side * 0.055 * s, 0, -0.01 * s),
          new THREE.Vector3(side * 0.19 * s, 0.14 * s, -0.045 * s),
          new THREE.Vector3(side * 0.305 * s, 0.29 * s, -0.02 * s),
        ],
        0.024 * s,
        0.014 * s
      );
      // Small brow point
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.14 * s, 0.095 * s, -0.03 * s),
          new THREE.Vector3(side * 0.13 * s, 0.185 * s, 0.03 * s),
        ],
        0.01 * s,
        0.0028 * s
      );
      // Front Y-fork
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.29 * s, 0.28 * s, -0.02 * s),
          new THREE.Vector3(side * 0.265 * s, 0.43 * s, 0.09 * s),
          new THREE.Vector3(side * 0.215 * s, 0.59 * s, 0.165 * s),
        ],
        0.014 * s,
        0.003 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.26 * s, 0.43 * s, 0.09 * s),
          new THREE.Vector3(side * 0.34 * s, 0.58 * s, 0.055 * s),
        ],
        0.012 * s,
        0.003 * s
      );
      // Rear Y-fork
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.305 * s, 0.29 * s, -0.02 * s),
          new THREE.Vector3(side * 0.28 * s, 0.46 * s, -0.14 * s),
          new THREE.Vector3(side * 0.21 * s, 0.63 * s, -0.11 * s),
        ],
        0.014 * s,
        0.003 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.275 * s, 0.46 * s, -0.14 * s),
          new THREE.Vector3(side * 0.365 * s, 0.61 * s, -0.22 * s),
        ],
        0.012 * s,
        0.003 * s
      );
      return sideGrp;
    }

    // Sweeping branching stag racks: Elk, Red Deer, Reindeer/Caribou, Sika Deer
    const reach =
      speciesId === 'elk'
        ? 1.44
        : speciesId === 'reindeer'
        ? 1.26
        : speciesId === 'red_deer'
        ? 1.2
        : 0.92;
    const beamPts = [
      new THREE.Vector3(side * 0.055 * s, 0, 0),
      new THREE.Vector3(side * 0.16 * s, 0.16 * reach * s, -0.12 * reach * s),
      new THREE.Vector3(side * 0.275 * s, 0.36 * reach * s, -0.26 * reach * s),
      new THREE.Vector3(side * (0.31 + tineJitter()) * s, 0.56 * reach * s, -0.34 * reach * s),
      new THREE.Vector3(side * 0.23 * s, 0.74 * reach * s, -0.23 * reach * s),
    ];
    addTineWithTip(beamPts, 0.027 * s, 0.004 * s);

    if (speciesId === 'reindeer') {
      // Iconic flattened forward caribou/reindeer brow shovel blade + swept candelabra
      const shovel = new THREE.Mesh(
        buildSculptedLoft(
          `reindeer_shovel_v2_${side}`,
          [
            { y: 0.055 * s, z: 0.04 * s, rx: 0.013 * s, ry: 0.032 * s },
            { y: 0.115 * s, z: 0.24 * s, rx: 0.015 * s, ry: 0.088 * s },
            { y: 0.145 * s, z: 0.38 * s, rx: 0.012 * s, ry: 0.062 * s },
          ],
          8
        ),
        SHARED_ANTLER_MAT
      );
      shovel.position.x = side * (side > 0 ? 0.044 : 0.072) * s;
      shovel.rotation.y = side * -0.12;
      sideGrp.add(shovel);
      for (let st = 0; st < 3; st++) {
        addTineWithTip(
          [
            new THREE.Vector3(side * (side > 0 ? 0.044 : 0.072) * s, (0.1 + st * 0.035) * s, 0.33 * s),
            new THREE.Vector3(side * (side > 0 ? 0.04 : 0.068) * s, (0.12 + st * 0.05) * s, 0.43 * s),
          ],
          0.009 * s,
          0.0028 * s
        );
      }
    }

    // Brow (G1) & Bez (G2) forward dagger tines
    addTineWithTip(
      [
        new THREE.Vector3(side * 0.092 * s, 0.08 * reach * s, -0.04 * s),
        new THREE.Vector3(side * 0.082 * s, 0.145 * reach * s, 0.13 * reach * s),
        new THREE.Vector3(side * 0.06 * s, 0.25 * reach * s, 0.21 * reach * s),
      ],
      0.015 * s,
      0.0032 * s
    );
    addTineWithTip(
      [
        new THREE.Vector3(side * 0.185 * s, 0.22 * reach * s, -0.145 * reach * s),
        new THREE.Vector3(side * 0.225 * s, 0.35 * reach * s, -0.01 * reach * s),
        new THREE.Vector3(side * 0.21 * s, 0.43 * reach * s, 0.07 * reach * s),
      ],
      0.014 * s,
      0.0032 * s
    );
    // Trez (G3) & Royal (G4) sweeping tines
    addTineWithTip(
      [
        new THREE.Vector3(side * 0.28 * s, 0.44 * reach * s, -0.28 * reach * s),
        new THREE.Vector3(side * 0.355 * s, 0.59 * reach * s, -0.11 * reach * s),
        new THREE.Vector3(side * 0.33 * s, 0.67 * reach * s, -0.03 * reach * s),
      ],
      0.013 * s,
      0.003 * s
    );
    if (speciesId === 'red_deer' || speciesId === 'elk') {
      // Regal multi-point royal crown cup
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.275 * s, 0.6 * reach * s, -0.3 * reach * s),
          new THREE.Vector3(side * 0.39 * s, 0.78 * reach * s, -0.35 * reach * s),
        ],
        0.012 * s,
        0.003 * s
      );
      addTineWithTip(
        [
          new THREE.Vector3(side * 0.255 * s, 0.62 * reach * s, -0.28 * reach * s),
          new THREE.Vector3(side * 0.2 * s, 0.8 * reach * s, -0.33 * reach * s),
        ],
        0.011 * s,
        0.003 * s
      );
      if (speciesId === 'red_deer') {
        addTineWithTip(
          [
            new THREE.Vector3(side * 0.27 * s, 0.62 * reach * s, -0.27 * reach * s),
            new THREE.Vector3(side * 0.32 * s, 0.82 * reach * s, -0.19 * reach * s),
          ],
          0.01 * s,
          0.0028 * s
        );
      }
    }
    return sideGrp;
  };

  group.add(createHalf(-1), createHalf(1));
  group.scale.setScalar(THREE.MathUtils.clamp(scale, 0.72, 1.38));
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
    if (speciesId === 'alpine_ibex') {
      // Majestic swept ridged scimitar horns curling far back over the shoulders
      const pts: THREE.Vector3[] = [];
      const steps = 12;
      const ibScale = gender === 'Male' ? 1.0 : 0.42;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const a = t * (gender === 'Male' ? Math.PI * 0.88 : Math.PI * 0.48);
        const sx = side * (0.048 + t * 0.145 * ibScale) * s;
        const sy = (0.02 + Math.sin(a * 0.85) * 0.34 * ibScale - t * t * 0.12 * ibScale) * s;
        const sz = (-0.01 - (1 - Math.cos(a)) * 0.32 * ibScale - t * 0.14 * ibScale) * s;
        pts.push(new THREE.Vector3(sx, sy, sz));
      }
      return new THREE.Mesh(
        buildFacetedTubeCurve(pts, 0.042 * ibScale * s, 0.008 * s, 9),
        SHARED_HORN_MAT
      );
    }
    if (speciesId === 'banteng') {
      // Wide sweeping lyrate crescent wild-cattle horns
      const bScale = gender === 'Male' ? 1.0 : 0.62;
      const pts = [
        new THREE.Vector3(side * 0.11 * s, 0.01 * s, 0.01 * s),
        new THREE.Vector3(side * 0.25 * bScale * s, 0.04 * bScale * s, -0.02 * s),
        new THREE.Vector3(side * 0.32 * bScale * s, 0.16 * bScale * s, 0.0 * s),
        new THREE.Vector3(side * 0.26 * bScale * s, 0.31 * bScale * s, 0.04 * s),
        new THREE.Vector3(side * 0.17 * bScale * s, 0.37 * bScale * s, 0.08 * s),
      ];
      return new THREE.Mesh(
        buildFacetedTubeCurve(pts, 0.044 * bScale * s, 0.008 * s, 9),
        SHARED_HORN_MAT
      );
    }
    if (speciesId === 'himalayan_yak') {
      // Broad upturned sweeping Himalayan yak horns
      const yScale = gender === 'Male' ? 1.0 : 0.72;
      const pts = [
        new THREE.Vector3(side * 0.12 * s, 0.01 * s, 0.01 * s),
        new THREE.Vector3(side * 0.26 * yScale * s, 0.03 * yScale * s, 0.06 * s),
        new THREE.Vector3(side * 0.31 * yScale * s, 0.14 * yScale * s, 0.11 * s),
        new THREE.Vector3(side * 0.23 * yScale * s, 0.28 * yScale * s, 0.06 * s),
      ];
      return new THREE.Mesh(
        buildFacetedTubeCurve(pts, 0.048 * yScale * s, 0.009 * s, 9),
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
  const isAlligator = speciesId === 'alligator';
  const isZebra = speciesId === 'plains_zebra';
  const isSnowLeopard = speciesId === 'snow_leopard';
  const isLion = speciesId === 'african_lion';
  const isBanteng = speciesId === 'banteng';
  const isYak = speciesId === 'himalayan_yak';
  const isIbex = speciesId === 'alpine_ibex';

  // Smooth organic PBR fur (mammals), painted coats (zebra/snow leopard/alligator/all deer/bobcat), or plumage (birds)
  const isSpottedDeer = speciesId === 'fallow_deer' || speciesId === 'sika_deer' || speciesId === 'axis_deer';
  const isDeerCat = spec.category === 'deer';
  const primaryMat = isZebra
    ? getZebraStripeMat(fur.primaryHex, fur.secondaryHex)
    : isSnowLeopard
    ? getSnowLeopardMat(fur.primaryHex, fur.secondaryHex)
    : isAlligator
    ? getAlligatorScaleMat(fur.primaryHex, fur.secondaryHex)
    : isSpottedDeer
    ? getSpottedDeerMat(fur.primaryHex, fur.accentHex || '#f2ece0', speciesId === 'axis_deer')
    : isDeerCat
    ? getDeerCoatMat(fur.primaryHex, fur.secondaryHex)
    : speciesId === 'bobcat'
    ? getBobcatCoatMat(fur.primaryHex, fur.secondaryHex)
    : getFacetedMat(fur.primaryHex, isBird ? 0.72 : 0.8, 0, isBird);
  const backMat = isZebra || isSnowLeopard || isAlligator || isSpottedDeer || speciesId === 'bobcat'
    ? primaryMat
    : getFacetedMat(fur.primaryHex, isBird ? 0.74 : 0.82, -0.055, isBird);
  const secondaryMat = getFacetedMat(fur.secondaryHex, isBird ? 0.75 : 0.83, 0, isBird);
  const bellyMat = getFacetedMat(fur.bellyHex, isBird ? 0.74 : 0.84, 0.02, isBird);
  const accentMat = getFacetedMat(fur.accentHex || fur.bellyHex, isBird ? 0.7 : 0.79, 0, isBird);

  const isDeer = isDeerCat;
  const isBison = speciesId === 'bison' || isBanteng || isYak;
  const isBear = speciesId === 'brown_bear' || speciesId === 'black_bear';
  const isCougar =
    speciesId === 'mountain_lion' ||
    speciesId === 'bobcat' ||
    isLion ||
    isSnowLeopard ||
    speciesId === 'florida_panther';
  const isBighorn =
    speciesId === 'bighorn_sheep' ||
    speciesId === 'mountain_goat' ||
    speciesId === 'pronghorn' ||
    isIbex;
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
  const organMeshes: { mesh: THREE.Mesh; zone: AnatomicalZone; xrayMat: THREE.MeshPhysicalMaterial }[] = [];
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
    rot: [number, number, number] = [0, 0, 0],
    overrideMat?: THREE.Material
  ) => {
    const m = new THREE.Mesh(geom, overrideMat || XRAY_BONE_MAT);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.visible = false;
    m.renderOrder = overrideMat ? 28 : 20;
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
    rot: [number, number, number] = [0, 0, 0],
    useBrainTex = false
  ) => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.28,
      map: useBrainTex ? getBrainCorticalTex() : null,
      roughness: 0.34,
      metalness: 0.04,
      clearcoat: 0.62,
      clearcoatRoughness: 0.24,
      visible: false,
      depthTest: true,
      depthWrite: true,
      transparent: true,
      opacity: 0.96,
    });
    const m = new THREE.Mesh(geom, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.renderOrder = 30;
    parent.add(m);
    hitMeshes.push({ mesh: m, zone });
    organMeshes.push({ mesh: m, zone, xrayMat: mat });
    return m;
  };

  // Sculpted taxidermy shoulder-cut collar hidden until wall-plaque mode
  let bustCollar: THREE.Mesh | null = null;

  if (isBird) {
    // =========================================================================
    // STYLIZED SCULPTED LOW-POLY BIRDS (Duck, Goose, Pheasant, Pigeon, Turkey, Ptarmigan, Eagle)
    // =========================================================================
    const isGoose = speciesId === 'canada_goose' || speciesId === 'snow_goose';
    const isSnowGoose = speciesId === 'snow_goose';
    const isCanadaGoose = speciesId === 'canada_goose';
    const isPheasant = speciesId === 'pheasant';
    const isTurkey = speciesId === 'wild_turkey';
    const isPtarmigan = speciesId === 'ptarmigan';
    const isPigeon = speciesId === 'wood_pigeon';
    const isEagle = speciesId === 'golden_eagle';
    const isDuck = speciesId === 'mallard_duck';

    const standH = isGoose ? 0.44 * s : isTurkey ? 0.48 * s : isEagle ? 0.38 * s : isPtarmigan ? 0.22 * s : 0.25 * s;
    hips.position.set(0, standH, 0);
    hips.userData.baseY = standH;
    root.add(hips);
    hips.add(spine);
    spine.add(chest);
    chest.position.set(0, 0.04 * s, 0.14 * s);

    const torsoLen = isGoose ? 0.38 * s : isTurkey ? 0.35 * s : isEagle ? 0.35 * s : isPtarmigan ? 0.24 * s : 0.27 * s;
    const torsoW = isTurkey ? 0.21 * s : isGoose ? 0.16 * s : isPtarmigan ? 0.16 * s : isEagle ? 0.15 * s : 0.13 * s;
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
    const keelMat = isPheasant || isTurkey ? secondaryMat : isDuck && gender === 'Male' ? accentMat : bellyMat;
    chest.add(regVis(new THREE.Mesh(keelGeom, keelMat), 'heart'));

    // Wild Turkey distinctive chest beard tassel hanging beneath breast
    if (isTurkey && gender === 'Male') {
      const beardTuft = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            'turkey_chest_beard',
            [
              { y: 0, z: 0, rx: 0.022 * s, ry: 0.022 * s },
              { y: -0.14 * s, z: 0.04 * s, rx: 0.012 * s, ry: 0.014 * s },
            ],
            6
          ),
          SHARED_NOSE_MAT
        ),
        'flesh',
        false
      );
      beardTuft.position.set(0, -torsoW * 0.38, torsoLen * 0.42);
      chest.add(beardTuft);
    }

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

    // Tail Fan (Erect fanned bronze wheel for Wild Turkey; ultra-long ribbon for Pheasant)
    tail.position.set(0, 0.02 * s, -torsoLen * 0.52);
    hips.add(tail);
    const tailLen = isPheasant ? 0.72 * s : isTurkey ? 0.48 * s : isEagle ? 0.38 * s : 0.22 * s;
    const tailW = isPheasant ? 0.048 * s : isTurkey ? 0.34 * s : isEagle ? 0.14 * s : 0.09 * s;
    const tailGeom = buildSculptedLoft(
      `bird_tail_v3_${speciesId}`,
      [
        { y: 0, z: 0, rx: tailW * 0.4, ry: 0.018 * s },
        { y: isTurkey ? 0.16 * s : 0.012 * s, z: -tailLen * 0.38, rx: tailW * 0.85, ry: 0.015 * s },
        { y: isTurkey ? 0.3 * s : 0.018 * s, z: -tailLen * 0.72, rx: isPheasant ? tailW * 0.5 : tailW * 1.15, ry: 0.011 * s },
        { y: isTurkey ? 0.38 * s : 0.02 * s, z: -tailLen, rx: isPheasant ? tailW * 0.18 : tailW * 1.28, ry: 0.008 * s },
      ],
      10
    );
    const tailMesh = regVis(new THREE.Mesh(tailGeom, isGoose || isEagle || isTurkey ? secondaryMat : backMat), 'flesh');
    if (isTurkey) tailMesh.rotation.x = 0.55; // erect fanned display wheel!
    tail.add(tailMesh);

    // Neck & Head
    const neckLen = isGoose ? 0.38 * s : isTurkey ? 0.24 * s : isDuck ? 0.17 * s : isEagle ? 0.15 * s : 0.13 * s;
    neck.position.set(0, 0.05 * s, torsoLen * 0.45);
    chest.add(neck);
    neck.add(neckUpper);
    neckUpper.position.set(0, neckLen * 0.52, 0.02 * s);

    const neckRad = isTurkey ? 0.036 * s : isPigeon || isPtarmigan ? 0.056 * s : 0.064 * s;
    const neckGeom = buildSculptedLoft(
      `bird_neck_v3_${speciesId}`,
      [
        { y: -0.01 * s, z: -0.01 * s, rx: neckRad * 1.12, ry: neckRad * 1.12 },
        { y: neckLen * 0.32, z: 0.01 * s, rx: neckRad * 0.88, ry: neckRad * 0.88 },
        { y: neckLen * 0.65, z: 0.026 * s, rx: neckRad * 0.78, ry: neckRad * 0.78 },
        { y: neckLen, z: 0.045 * s, rx: neckRad * 0.7, ry: neckRad * 0.7 },
      ],
      12
    );
    const neckMat =
      isCanadaGoose || (isDuck && gender === 'Male') || isPheasant
        ? secondaryMat
        : isTurkey
        ? accentMat
        : primaryMat;
    neck.add(regVis(new THREE.Mesh(neckGeom, neckMat), 'neck'));

    if ((isDuck && gender === 'Male') || (isPheasant && gender === 'Male') || isPigeon) {
      const collarMat = getFacetedMat('#f2efe8', 0.78);
      const collar = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `bird_collar_v3_${speciesId}`,
            [
              { y: 0, z: 0, rx: neckRad * 0.96, ry: neckRad * 0.96 },
              { y: 0.022 * s, z: 0, rx: neckRad * 0.92, ry: neckRad * 0.92 },
            ],
            12
          ),
          collarMat
        ),
        'neck'
      );
      collar.position.set(0, neckLen * (isPigeon ? 0.42 : 0.28), 0.012 * s);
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
        ? secondaryMat
        : isCanadaGoose || (isDuck && gender === 'Male') || isPheasant
        ? secondaryMat
        : isTurkey
        ? accentMat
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

    if (isCanadaGoose) {
      const chinStrap = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `goose_chinstrap_v2_${speciesId}`,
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
      const wattleMat = getFacetedMat('#c82a2a', 0.68);
      const wattle = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `bird_wattle_v2_${speciesId}`,
            [
              { y: 0, z: -0.01 * s, rx: (isTurkey ? 0.044 : 0.055) * s, ry: (isTurkey ? 0.055 : 0.024) * s },
              { y: isTurkey ? -0.062 * s : 0, z: 0.03 * s, rx: (isTurkey ? 0.034 : 0.052) * s, ry: 0.024 * s },
            ],
            8
          ),
          wattleMat
        ),
        'brain'
      );
      wattle.position.y = isTurkey ? -0.014 * s : 0.005 * s;
      head.add(wattle);
      if (isTurkey) {
        // Fleshy crimson snood draped over upper beak base
        const snood = regVis(
          new THREE.Mesh(
            buildSculptedLoft('turkey_snood', [
              { y: 0.024 * s, z: 0.052 * s, rx: 0.012 * s, ry: 0.012 * s },
              { y: -0.036 * s, z: 0.088 * s, rx: 0.008 * s, ry: 0.008 * s },
            ], 6),
            wattleMat
          ),
          'brain',
          false
        );
        head.add(snood);
      }
    }

    if (isPtarmigan && gender === 'Male') {
      // Bright crimson eyebrow combs characteristic of alpine grouse/ptarmigan
      const combMat = getFacetedMat('#dc2626', 0.65);
      for (const side of [-1, 1]) {
        const comb = regVis(
          new THREE.Mesh(
            buildSculptedLoft(`ptarmigan_comb_${side}`, [
              { y: 0, z: -0.018 * s, rx: 0.01 * s, ry: 0.01 * s },
              { y: 0.004 * s, z: 0.016 * s, rx: 0.012 * s, ry: 0.012 * s },
            ], 6),
            combMat
          ),
          'brain',
          false
        );
        comb.position.set(side * 0.032 * s, 0.038 * s, 0.02 * s);
        head.add(comb);
      }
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
    const beakMat = isEagle || isDuck ? SHARED_BEAK_GOLD_MAT : isSnowGoose ? getFacetedMat('#e07a5f', 0.62) : SHARED_NOSE_MAT;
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
    const wingSpanHalf = isEagle ? 0.74 * s : isGoose ? 0.52 * s : isTurkey ? 0.44 * s : 0.34 * s;
    const wingChord = isEagle ? 0.26 * s : isGoose ? 0.2 * s : 0.16 * s;
    const speculumMat = isDuck
      ? getFacetedMat('#255c8c', 0.72)
      : isPigeon
      ? getFacetedMat('#f2efe8', 0.74)
      : isPheasant
      ? accentMat
      : secondaryMat;
    const outerTipMat = isSnowGoose ? SHARED_NOSE_MAT : backMat;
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
      const outerMesh = regVis(new THREE.Mesh(outerGeom, outerTipMat), 'flesh');
      outerMesh.position.set(side * wingSpanHalf * 0.24, 0, -0.025 * s);
      outerG.add(outerMesh);
    };
    buildWing(-1, wingL, wingOuterL);
    buildWing(1, wingR, wingOuterR);

    // Bird Legs
    const legH = standH * 0.85;
    const footMat = isEagle ? SHARED_BEAK_GOLD_MAT : isPtarmigan ? bellyMat : getFacetedMat('#b96d28', 0.72);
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
  } else if (isAlligator) {
    // =========================================================================
    // REMODELED AMERICAN ALLIGATOR RIG (Museum-Grade Everglades Apex Reptile)
    // =========================================================================
    const gLen = 1.72 * s;
    const gW = 0.275 * s;
    const gH = 0.142 * s;
    const standY = 0.205 * s;
    hips.position.set(0, standY, -0.1 * s);
    hips.userData.baseY = standY;
    root.add(hips);

    // Broad armored flattened torso with muscular lateral flank folds & segmented pale belly plates
    const gPelvis = buildSculptedLoft(
      'gator_pelvis_v2',
      [
        { y: -0.01 * s, z: -gLen * 0.28, rx: gW * 0.56, ry: gH * 0.64, bottomFlat: 0.44 },
        { y: 0.008 * s, z: -gLen * 0.15, rx: gW * 0.88, ry: gH * 0.88, bottomFlat: 0.36 },
        { y: 0.015 * s, z: gLen * 0.04, rx: gW * 0.96, ry: gH * 0.94, bottomFlat: 0.34 },
      ],
      16
    );
    hips.add(regVis(new THREE.Mesh(gPelvis, primaryMat), 'flesh'));

    spine.position.set(0, 0.01 * s, gLen * 0.04);
    hips.add(spine);
    const gTorso = buildSculptedLoft(
      'gator_torso_v2',
      [
        { y: 0.0, z: -0.03 * s, rx: gW * 0.96, ry: gH * 0.94, bottomFlat: 0.34 },
        { y: 0.012 * s, z: gLen * 0.12, rx: gW * 1.08, ry: gH * 1.02, bottomFlat: 0.3 },
        { y: 0.014 * s, z: gLen * 0.24, rx: gW * 1.06, ry: gH * 1.01, bottomFlat: 0.3 },
        { y: 0.01 * s, z: gLen * 0.34, rx: gW * 0.94, ry: gH * 0.94, bottomFlat: 0.34 },
      ],
      16
    );
    spine.add(regVis(new THREE.Mesh(gTorso, primaryMat), 'flesh'));

    // Cream segmented ventral belly armor
    const gBelly = buildSculptedLoft(
      'gator_belly_v2',
      [
        { y: -gH * 0.34, z: -gLen * 0.2, rx: gW * 0.66, ry: gH * 0.42, bottomFlat: 0.3 },
        { y: -gH * 0.4, z: gLen * 0.12, rx: gW * 0.88, ry: gH * 0.48, bottomFlat: 0.28 },
        { y: -gH * 0.35, z: gLen * 0.42, rx: gW * 0.68, ry: gH * 0.4, bottomFlat: 0.32 },
      ],
      14
    );
    spine.add(regVis(new THREE.Mesh(gBelly, bellyMat), 'flesh'));

    // Sculpted keeled rectangular osteoderm armor rows (batched InstancedMesh = 2 draw calls instead of 80!)
    const scuteGeo = new THREE.BoxGeometry(0.036 * s, 0.022 * s, 0.056 * s);
    const keelGeo = new THREE.ConeGeometry(0.012 * s, 0.028 * s, 4);
    const scuteDummy = new THREE.Object3D();
    const scuteInst = new THREE.InstancedMesh(scuteGeo, secondaryMat, 40);
    const keelInst = new THREE.InstancedMesh(keelGeo, secondaryMat, 40);
    scuteInst.castShadow = false;
    scuteInst.receiveShadow = true;
    keelInst.castShadow = false;
    keelInst.receiveShadow = true;
    let si = 0;
    for (let i = 0; i < 10; i++) {
      const sz = -gLen * 0.18 + i * gLen * 0.062;
      const taper = 1 - Math.abs(i - 4.5) * 0.068;
      for (const sx of [-0.115, -0.042, 0.042, 0.115]) {
        const isInner = Math.abs(sx) < 0.06;
        scuteDummy.position.set(sx * s * taper, gH * (isInner ? 0.96 : 0.85), sz);
        scuteDummy.scale.set(isInner ? 1.15 : 0.92, isInner ? 1.05 : 0.85, 1.18);
        scuteDummy.rotation.set(0, 0, sx < 0 ? 0.2 : -0.2);
        scuteDummy.updateMatrix();
        scuteInst.setMatrixAt(si, scuteDummy.matrix);

        scuteDummy.position.set(sx * s * taper, gH * (isInner ? 1.09 : 0.95), sz);
        scuteDummy.scale.set(0.75, isInner ? 1.25 : 0.9, 1.9);
        scuteDummy.rotation.set(0, 0, sx < 0 ? 0.18 : -0.18);
        scuteDummy.updateMatrix();
        keelInst.setMatrixAt(si, scuteDummy.matrix);
        si++;
      }
    }
    scuteInst.instanceMatrix.needsUpdate = true;
    keelInst.instanceMatrix.needsUpdate = true;
    allVisMeshes.push({ mesh: scuteInst, origMat: secondaryMat }, { mesh: keelInst, origMat: secondaryMat });
    spine.add(scuteInst, keelInst);

    chest.position.set(0, 0.01 * s, gLen * 0.34);
    spine.add(chest);
    const gChest = buildSculptedLoft(
      'gator_chest_v2',
      [
        { y: 0.0, z: -0.04 * s, rx: gW * 0.95, ry: gH * 0.95, bottomFlat: 0.34 },
        { y: 0.01 * s, z: gLen * 0.12, rx: gW * 0.88, ry: gH * 0.9, bottomFlat: 0.38 },
        { y: 0.015 * s, z: gLen * 0.24, rx: gW * 0.74, ry: gH * 0.8, bottomFlat: 0.44 },
      ],
      16
    );
    chest.add(regVis(new THREE.Mesh(gChest, primaryMat), 'lungs'));

    // Detailed Reptilian X-ray Vitals (Heart + Aorta, Elongated Lungs, Bi-Lobed Liver + Gallbladder, Spine + Ribs)
    addOrgan(
      spine,
      buildSculptedLoft('gator_org_spine_v2', [
        { y: gH * 0.56, z: -gLen * 0.24, rx: 0.024 * s, ry: 0.028 * s },
        { y: gH * 0.56, z: gLen * 0.54, rx: 0.03 * s, ry: 0.03 * s },
      ], 10),
      [0, 0, 0],
      'spine',
      0xfacc15
    );
    for (let gr = 0; gr < 5; gr++) {
      const rz = -gLen * 0.08 + gr * gLen * 0.095;
      for (const side of [-1, 1] as const) {
        addXrayBone(
          spine,
          buildFacetedTubeCurve(
            [
              new THREE.Vector3(side * 0.02 * s, gH * 0.55, rz),
              new THREE.Vector3(side * gW * 0.72, gH * 0.25, rz + 0.01 * s),
              new THREE.Vector3(side * gW * 0.52, -gH * 0.24, rz + 0.02 * s),
            ],
            0.01 * s,
            0.008 * s,
            6
          )
        );
      }
    }
    addOrgan(
      chest,
      buildSculptedLoft('gator_org_heart_v2', [
        { y: -0.04 * s, z: -0.015 * s, rx: 0.024 * s, ry: 0.022 * s },
        { y: -0.008 * s, z: 0.015 * s, rx: 0.048 * s, ry: 0.042 * s },
        { y: 0.03 * s, z: 0.024 * s, rx: 0.036 * s, ry: 0.032 * s },
      ], 12),
      [-0.012 * s, -0.015 * s, gLen * 0.09],
      'heart',
      0xe11d48,
      [0.32, 0, 0.08]
    );
    addXrayBone(
      chest,
      buildFacetedTubeCurve(
        [
          new THREE.Vector3(-0.01 * s, 0.02 * s, gLen * 0.1),
          new THREE.Vector3(-0.025 * s, 0.068 * s, gLen * 0.07),
          new THREE.Vector3(-0.01 * s, 0.065 * s, gLen * -0.01),
        ],
        0.014 * s,
        0.01 * s,
        8
      ),
      [0, 0, 0],
      [0, 0, 0],
      XRAY_AORTA_MAT
    );
    for (const side of [-1, 1] as const) {
      addOrgan(
        chest,
        buildSculptedLoft(`gator_org_lung_v2_${side}`, [
          { y: 0.005 * s, z: -gLen * 0.11, rx: gW * 0.19, ry: gH * 0.28 },
          { y: 0.018 * s, z: -gLen * 0.02, rx: gW * 0.26, ry: gH * 0.34 },
          { y: 0.01 * s, z: gLen * 0.08, rx: gW * 0.18, ry: gH * 0.24 },
        ], 12),
        [side * gW * 0.34, 0.02 * s, gLen * 0.02],
        'lungs',
        0xf472b6
      );
    }
    addOrgan(
      spine,
      buildSculptedLoft('gator_org_liver_v2', [
        { y: -0.01 * s, z: -0.07 * s, rx: gW * 0.34, ry: gH * 0.26 },
        { y: 0.005 * s, z: 0.0, rx: gW * 0.42, ry: gH * 0.32 },
        { y: -0.008 * s, z: 0.06 * s, rx: gW * 0.28, ry: gH * 0.22 },
      ], 12),
      [0.03 * s, -0.012 * s, gLen * 0.14],
      'liver',
      0x9333ea
    );
    addXrayBone(spine, new THREE.SphereGeometry(0.02 * s, 10, 8), [0.06 * s, -0.038 * s, gLen * 0.14], [0, 0, 0], XRAY_GALL_MAT);

    // Thick armored neck + classic 4+2 raised nuchal rosette shield behind skull
    neck.position.set(0, 0.014 * s, gLen * 0.22);
    chest.add(neck);
    neck.add(
      regVis(
        new THREE.Mesh(
          buildSculptedLoft('gator_neck_v2', [
            { y: 0, z: -0.04 * s, rx: gW * 0.74, ry: gH * 0.78, bottomFlat: 0.42 },
            { y: 0.018 * s, z: 0.19 * s, rx: gW * 0.7, ry: gH * 0.74, bottomFlat: 0.44 },
          ], 16),
          primaryMat
        ),
        'neck'
      )
    );
    for (const row of [0, 1]) {
      for (const nx of row === 0 ? [-0.052, 0.052] : [-0.034, 0.034]) {
        const nuchal = regVis(new THREE.Mesh(scuteGeo, secondaryMat), 'neck', false);
        nuchal.position.set(nx * s, gH * 0.76, (0.04 + row * 0.075) * s);
        nuchal.scale.set(1.3, 1.35, 1.2);
        neck.add(nuchal);
      }
    }
    neckUpper.position.set(0, 0.018 * s, 0.18 * s);
    neck.add(neckUpper);

    // Iconic broad flat U-shaped alligator skull with canine rim bulges & flared brow armor
    head.position.set(0, 0.012 * s, 0.02 * s);
    neckUpper.add(head);
    const skullLen = 0.8 * s;
    const gCranium = buildSculptedLoft(
      'gator_cranium_v2',
      [
        { y: 0.04 * s, z: -0.06 * s, rx: 0.185 * s, ry: 0.098 * s, bottomFlat: 0.28 },
        { y: 0.048 * s, z: 0.12 * s, rx: 0.192 * s, ry: 0.092 * s, bottomFlat: 0.28 },
        { y: 0.02 * s, z: 0.3, rx: 0.148 * s, ry: 0.062 * s, bottomFlat: 0.32 },
        { y: 0.014 * s, z: 0.48 * s, rx: 0.132 * s, ry: 0.052 * s, bottomFlat: 0.34 },
        { y: 0.01 * s, z: 0.64 * s, rx: 0.118 * s, ry: 0.046 * s, bottomFlat: 0.36 },
        { y: 0.008 * s, z: skullLen, rx: 0.088 * s, ry: 0.038 * s, bottomFlat: 0.4 },
      ],
      16
    );
    head.add(regVis(new THREE.Mesh(gCranium, primaryMat), 'brain'));
    // Soft pink upper palate visible when jaws gap
    const upperGum = regVis(
      new THREE.Mesh(
        buildSculptedLoft('gator_upper_gum', [
          { y: -0.012 * s, z: 0.02 * s, rx: 0.145 * s, ry: 0.02 * s },
          { y: -0.006 * s, z: skullLen * 0.9, rx: 0.075 * s, ry: 0.014 * s },
        ], 10),
        SHARED_GATOR_GUM_MAT
      ),
      'brain',
      false
    );
    head.add(upperGum);
    addOrgan(
      head,
      buildSculptedLoft('gator_org_brain_v2', [
        { y: 0.036 * s, z: -0.02 * s, rx: 0.038 * s, ry: 0.024 * s },
        { y: 0.048 * s, z: 0.06 * s, rx: 0.048 * s, ry: 0.03 * s },
        { y: 0.04 * s, z: 0.15 * s, rx: 0.026 * s, ry: 0.018 * s },
      ], 12),
      [0, 0, 0],
      'brain',
      0xfbbf24,
      [0, 0, 0],
      true
    );

    // Raised dorsal nostril boss with twin dark slits, flared supraorbital brow ridges, golden vertical-slit eyes + ear flaps
    const domeGeo = new THREE.SphereGeometry(0.026 * s, 12, 10);
    const gEyeMat = getFacetedMat('#d8ad2d', 0.06, 0, false);
    const gBrowGeo = buildSculptedLoft('gator_brow_ridge', [
      { y: 0, z: -0.042 * s, rx: 0.024 * s, ry: 0.016 * s },
      { y: 0.014 * s, z: 0.0, rx: 0.028 * s, ry: 0.019 * s },
      { y: 0, z: 0.042 * s, rx: 0.02 * s, ry: 0.012 * s },
    ], 8);
    let gGlintGeo = GEOM_CACHE.get('shared_eye_glint');
    if (!gGlintGeo) {
      gGlintGeo = new THREE.SphereGeometry(0.0042, 6, 6);
      GEOM_CACHE.set('shared_eye_glint', gGlintGeo);
    }
    for (const side of [-1, 1]) {
      const nostrilBump = new THREE.Mesh(domeGeo, primaryMat);
      nostrilBump.position.set(side * 0.042 * s, 0.044 * s, skullLen * 0.9);
      nostrilBump.scale.set(1.05, 0.62, 1.38);
      const nostrilSlit = new THREE.Mesh(new THREE.SphereGeometry(0.009 * s, 6, 6), SHARED_EYE_MAT);
      nostrilSlit.position.set(side * 0.042 * s, 0.056 * s, skullLen * 0.92);
      nostrilSlit.scale.set(0.65, 0.45, 1.5);
      head.add(nostrilBump, nostrilSlit);

      const eyeBoss = new THREE.Mesh(domeGeo, secondaryMat);
      eyeBoss.position.set(side * 0.104 * s, 0.092 * s, 0.135 * s);
      eyeBoss.scale.set(1.32, 1.0, 1.62);
      const browRidge = new THREE.Mesh(gBrowGeo, secondaryMat);
      browRidge.position.set(side * 0.11 * s, 0.114 * s, 0.138 * s);
      browRidge.rotation.z = side * -0.18;
      const eyeOrb = new THREE.Mesh(new THREE.SphereGeometry(0.024 * s, 12, 10), gEyeMat);
      eyeOrb.position.set(side * 0.114 * s, 0.098 * s, 0.145 * s);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0115 * s, 8, 8), SHARED_EYE_MAT);
      pupil.position.set(side * 0.123 * s, 0.099 * s, 0.153 * s);
      pupil.scale.set(0.55, 1.4, 0.48);
      const glint = new THREE.Mesh(gGlintGeo, SHARED_EYE_GLINT_MAT);
      glint.scale.setScalar(s * 0.95);
      glint.position.set(side * 0.128 * s, 0.106 * s, 0.157 * s);
      const earFlap = new THREE.Mesh(new THREE.BoxGeometry(0.018 * s, 0.012 * s, 0.055 * s), secondaryMat);
      earFlap.position.set(side * 0.142 * s, 0.072 * s, 0.025 * s);
      head.add(eyeBoss, browRidge, eyeOrb, pupil, glint, earFlap);
    }

    // Articulated broad Lower Jaw + fleshy throat gular pouch + 10-per-side interlocking conical ivory teeth
    jaw.position.set(0, -0.014 * s, 0.02 * s);
    head.add(jaw);
    jaw.add(
      regVis(
        new THREE.Mesh(
          buildSculptedLoft('gator_jaw_v2', [
            { y: -0.014 * s, z: -0.04 * s, rx: 0.168 * s, ry: 0.052 * s, bottomFlat: 0.34 },
            { y: -0.014 * s, z: 0.34 * s, rx: 0.128 * s, ry: 0.038 * s, bottomFlat: 0.38 },
            { y: -0.008 * s, z: skullLen * 0.93, rx: 0.082 * s, ry: 0.028 * s, bottomFlat: 0.44 },
          ], 14),
          bellyMat
        ),
        'brain'
      )
    );
    const toothGeo = new THREE.ConeGeometry(0.011 * s, 0.04 * s, 6);
    const upTeethInst = new THREE.InstancedMesh(toothGeo, SHARED_TUSK_MAT, 20);
    const loTeethInst = new THREE.InstancedMesh(toothGeo, SHARED_TUSK_MAT, 8);
    let ui = 0;
    let li = 0;
    for (let t = 0; t < 10; t++) {
      const u = t / 9;
      const tz = 0.18 * s + u * (skullLen - 0.22 * s);
      const wScale = THREE.MathUtils.lerp(0.132, 0.074, u) * s;
      const fangBoost = t === 2 || t === 7 ? 1.38 : 0.85 + (t % 2) * 0.24;
      for (const side of [-1, 1]) {
        scuteDummy.position.set(side * wScale, -0.018 * s, tz);
        scuteDummy.scale.set(0.88, fangBoost, 0.88);
        scuteDummy.rotation.set(Math.PI, 0, side * 0.14);
        scuteDummy.updateMatrix();
        upTeethInst.setMatrixAt(ui++, scuteDummy.matrix);
        if (t % 2 === 1 && t < 9) {
          scuteDummy.position.set(side * wScale * 0.86, 0.016 * s, tz + 0.02 * s);
          scuteDummy.scale.set(0.76, fangBoost * 0.82, 0.76);
          scuteDummy.rotation.set(0, 0, 0);
          scuteDummy.updateMatrix();
          loTeethInst.setMatrixAt(li++, scuteDummy.matrix);
        }
      }
    }
    upTeethInst.instanceMatrix.needsUpdate = true;
    loTeethInst.instanceMatrix.needsUpdate = true;
    allVisMeshes.push({ mesh: upTeethInst, origMat: SHARED_TUSK_MAT }, { mesh: loTeethInst, origMat: SHARED_TUSK_MAT });
    head.add(upTeethInst);
    jaw.add(loTeethInst);

    // Heavy laterally-flattened S-curve swimming tail: twin lateral crests merging into single sawtooth blade
    tail.position.set(0, 0.01 * s, -gLen * 0.24);
    hips.add(tail);
    const tSeg1 = gLen * 0.52;
    tail.add(
      regVis(
        new THREE.Mesh(
          buildSculptedLoft('gator_tail_1_v2', [
            { y: 0, z: 0.06 * s, rx: gW * 0.66, ry: gH * 0.7, bottomFlat: 0.44 },
            { y: 0, z: -tSeg1 * 0.5, rx: gW * 0.44, ry: gH * 0.7, topPinch: 0.36 },
            { y: 0, z: -tSeg1, rx: gW * 0.26, ry: gH * 0.68, topPinch: 0.28 },
          ], 16),
          primaryMat
        ),
        'flesh'
      )
    );
    const tailCrestGeo = new THREE.ConeGeometry(0.016 * s, 0.068 * s, 4);
    const tailFin1Inst = new THREE.InstancedMesh(tailCrestGeo, secondaryMat, 16);
    let tf1 = 0;
    for (let i = 0; i < 8; i++) {
      const u = i / 7;
      const spread = THREE.MathUtils.lerp(0.066, 0.018, u) * s;
      const tz = -0.02 * s - u * (tSeg1 - 0.04 * s);
      for (const side of [-1, 1]) {
        scuteDummy.position.set(side * spread, gH * 0.66, tz);
        scuteDummy.scale.set(0.58, 0.95 + u * 0.38, 1.85);
        scuteDummy.rotation.set(-0.28, 0, side * -0.18);
        scuteDummy.updateMatrix();
        tailFin1Inst.setMatrixAt(tf1++, scuteDummy.matrix);
      }
    }
    tailFin1Inst.instanceMatrix.needsUpdate = true;
    allVisMeshes.push({ mesh: tailFin1Inst, origMat: secondaryMat });
    tail.add(tailFin1Inst);

    tailTip.position.set(0, 0, -tSeg1);
    tail.add(tailTip);
    const tSeg2 = gLen * 0.52;
    tailTip.add(
      regVis(
        new THREE.Mesh(
          buildSculptedLoft('gator_tail_2_v2', [
            { y: 0, z: 0.03 * s, rx: gW * 0.25, ry: gH * 0.66, topPinch: 0.26 },
            { y: 0, z: -tSeg2 * 0.5, rx: gW * 0.13, ry: gH * 0.54, topPinch: 0.2 },
            { y: 0, z: -tSeg2, rx: 0.02 * s, ry: 0.038 * s, topPinch: 0.18 },
          ], 14),
          primaryMat
        ),
        'flesh'
      )
    );
    const tailFin2Inst = new THREE.InstancedMesh(tailCrestGeo, secondaryMat, 8);
    for (let i = 0; i < 8; i++) {
      const u = i / 7;
      scuteDummy.position.set(0, gH * (0.64 - u * 0.52), -u * tSeg2);
      scuteDummy.scale.set(0.45, 1.4 - u * 0.85, 1.75);
      scuteDummy.rotation.set(-0.32, 0, 0);
      scuteDummy.updateMatrix();
      tailFin2Inst.setMatrixAt(i, scuteDummy.matrix);
    }
    tailFin2Inst.instanceMatrix.needsUpdate = true;
    allVisMeshes.push({ mesh: tailFin2Inst, origMat: secondaryMat });
    tailTip.add(tailFin2Inst);

    // Muscular splayed crocodilian limbs with webbed toes & dark curved keratin claws
    const clawGeo = new THREE.ConeGeometry(0.008 * s, 0.03 * s, 5);
    clawGeo.rotateX(Math.PI * 0.5);
    const toeGeo = new THREE.CapsuleGeometry(0.011 * s, 0.048 * s, 4, 6);
    toeGeo.rotateX(Math.PI * 0.5);
    const buildGatorLeg = (isFront: boolean, side: -1 | 1, hipG: THREE.Group, kG: THREE.Group, aG: THREE.Group) => {
      hipG.position.set(side * gW * 0.88, -0.02 * s, isFront ? gLen * 0.08 : -gLen * 0.12);
      (isFront ? chest : hips).add(hipG);
      const uLen = 0.23 * s;
      const upper = regVis(new THREE.Mesh(buildLimbGeom(`gl_u_v2_${isFront ? 'f' : 'b'}`, 0.084 * s, 0.078 * s, 0.062 * s, 0.06 * s, uLen, 12), primaryMat), 'limb');
      upper.rotation.z = side * 0.94;
      hipG.add(upper);
      kG.position.set(side * uLen * 0.8, -uLen * 0.52, 0);
      hipG.add(kG);
      kG.add(regVis(new THREE.Mesh(buildLimbGeom(`gl_l_v2_${isFront ? 'f' : 'b'}`, 0.058 * s, 0.056 * s, 0.046 * s, 0.046 * s, 0.155 * s, 12), primaryMat), 'limb'));
      aG.position.set(0, -0.155 * s, 0);
      kG.add(aG);
      const foot = regVis(
        new THREE.Mesh(
          buildSculptedLoft('gator_foot_v2', [
            { y: 0.008 * s, z: -0.03 * s, rx: 0.05 * s, ry: 0.018 * s },
            { y: -0.008 * s, z: 0.065 * s, rx: 0.076 * s, ry: 0.014 * s },
          ], 10),
          secondaryMat
        ),
        'limb'
      );
      foot.rotation.y = side * 0.26;
      aG.add(foot);
      const toeCount = isFront ? 5 : 4;
      for (let ti = 0; ti < toeCount; ti++) {
        const ang = ((ti / (toeCount - 1)) - 0.5) * 1.1 + side * 0.26;
        const toe = new THREE.Mesh(toeGeo, secondaryMat);
        toe.position.set(Math.sin(ang) * 0.058 * s, -0.008 * s, Math.cos(ang) * 0.068 * s);
        toe.rotation.y = ang;
        const claw = new THREE.Mesh(clawGeo, SHARED_GATOR_CLAW_MAT);
        claw.position.set(Math.sin(ang) * 0.095 * s, -0.011 * s, Math.cos(ang) * 0.105 * s);
        claw.rotation.y = ang;
        claw.rotation.x = 0.2;
        aG.add(toe, claw);
      }
    };
    buildGatorLeg(true, -1, legFL, kneeFL, ankleFL);
    buildGatorLeg(true, 1, legFR, kneeFR, ankleFR);
    buildGatorLeg(false, -1, legBL, kneeBL, ankleBL);
    buildGatorLeg(false, 1, legBR, kneeBR, ankleBR);
  } else {
    // =========================================================================
    // HIGH-POLY SCULPTED QUADRUPEDS
    // =========================================================================
    const bodyLen = isBison
      ? 1.2 * s
      : speciesId === 'brown_bear'
      ? 1.1 * s
      : speciesId === 'black_bear'
      ? 1.0 * s
      : speciesId === 'bobcat'
      ? 0.78 * s
      : isCougar
      ? 1.06 * s
      : isBoar
      ? 0.94 * s
      : speciesId === 'pine_marten'
      ? 1.05 * s
      : isBadgerOrMarten
      ? 0.86 * s
      : speciesId === 'european_hare'
      ? 0.8 * s
      : isRabbitOrHare
      ? 0.6 * s
      : speciesId === 'elk' || speciesId === 'moose'
      ? 1.05 * s
      : speciesId === 'muntjac'
      ? 0.78 * s
      : speciesId === 'roe_deer'
      ? 0.84 * s
      : speciesId === 'coyote'
      ? 0.92 * s
      : speciesId === 'red_fox'
      ? 0.88 * s
      : speciesId === 'arctic_fox'
      ? 0.78 * s
      : 0.96 * s;

    const chestRx = isBison
      ? 0.34 * s
      : speciesId === 'brown_bear'
      ? 0.32 * s
      : speciesId === 'black_bear'
      ? 0.28 * s
      : isBoar
      ? 0.27 * s
      : speciesId === 'european_badger'
      ? 0.28 * s
      : speciesId === 'pine_marten'
      ? 0.125 * s
      : speciesId === 'bighorn_sheep'
      ? 0.24 * s
      : speciesId === 'mountain_goat'
      ? 0.22 * s
      : speciesId === 'pronghorn'
      ? 0.175 * s
      : speciesId === 'bobcat'
      ? 0.18 * s
      : isCougar
      ? 0.205 * s
      : speciesId === 'grey_wolf'
      ? 0.205 * s
      : speciesId === 'coyote'
      ? 0.152 * s
      : speciesId === 'red_fox'
      ? 0.145 * s
      : speciesId === 'arctic_fox'
      ? 0.172 * s
      : isRabbitOrHare
      ? 0.172 * s
      : speciesId === 'elk' || speciesId === 'reindeer'
      ? 0.24 * s
      : speciesId === 'roe_deer'
      ? 0.175 * s
      : speciesId === 'axis_deer'
      ? 0.19 * s
      : 0.215 * s;

    const chestRy = isBison
      ? 0.43 * s
      : speciesId === 'brown_bear'
      ? 0.335 * s
      : speciesId === 'black_bear'
      ? 0.295 * s
      : isBoar
      ? 0.29 * s
      : speciesId === 'mountain_goat'
      ? 0.29 * s
      : isBighorn
      ? 0.255 * s
      : speciesId === 'pine_marten'
      ? 0.14 * s
      : isCougar
      ? 0.235 * s
      : speciesId === 'grey_wolf'
      ? 0.25 * s
      : isWolfOrFox
      ? 0.205 * s
      : isRabbitOrHare
      ? 0.19 * s
      : speciesId === 'moose' || speciesId === 'elk'
      ? 0.295 * s
      : speciesId === 'muntjac'
      ? 0.22 * s
      : 0.255 * s;

    const legHeight = isPlantigrade
      ? isBear
        ? 0.56 * s
        : speciesId === 'european_hare'
        ? 0.36 * s
        : isRabbitOrHare
        ? 0.2 * s
        : 0.24 * s
      : isBison
      ? 0.72 * s
      : isBoar
      ? 0.44 * s
      : speciesId === 'bobcat'
      ? 0.52 * s
      : isCougar
      ? 0.59 * s
      : speciesId === 'grey_wolf'
      ? 0.67 * s
      : speciesId === 'coyote'
      ? 0.58 * s
      : speciesId === 'red_fox'
      ? 0.41 * s
      : speciesId === 'arctic_fox'
      ? 0.37 * s
      : speciesId === 'pronghorn'
      ? 0.8 * s
      : isBighorn
      ? 0.64 * s
      : speciesId === 'moose'
      ? 0.96 * s
      : speciesId === 'elk'
      ? 0.84 * s
      : speciesId === 'reindeer'
      ? 0.71 * s
      : speciesId === 'sika_deer'
      ? 0.69 * s
      : speciesId === 'muntjac'
      ? 0.56 * s
      : 0.77 * s;

    hips.position.set(0, legHeight, 0);
    hips.userData.baseY = legHeight;
    root.add(hips);

    // 1. Pelvis / Haunches (smooth organic muscle loft — extra-rounded flow for deer)
    const pelvisGeom = buildSculptedLoft(
      `pelvis_v4_${speciesId}`,
      isDeer
        ? [
            { y: -0.025 * s, z: -bodyLen * 0.44, rx: chestRx * 0.42, ry: chestRy * 0.46, topPinch: 0.94 },
            { y: 0.008 * s, z: -bodyLen * 0.36, rx: chestRx * 0.76, ry: chestRy * 0.78, topPinch: 0.94 },
            { y: 0.024 * s, z: -bodyLen * 0.23, rx: chestRx * 0.89, ry: chestRy * 0.88, topPinch: 0.93 },
            { y: 0.022 * s, z: -bodyLen * 0.09, rx: chestRx * 0.91, ry: chestRy * 0.9, topPinch: 0.93 },
            { y: 0.014 * s, z: 0.04 * s, rx: chestRx * 0.86, ry: chestRy * 0.84, topPinch: 0.94 },
          ]
        : [
            { y: -0.042 * s, z: -bodyLen * 0.45, rx: chestRx * 0.44, ry: chestRy * 0.48, topPinch: 0.72 },
            { y: 0.002 * s, z: -bodyLen * 0.36, rx: chestRx * (isBison ? 0.66 : 0.78), ry: chestRy * (isBison ? 0.7 : 0.8), topPinch: 0.76 },
            { y: 0.02 * s, z: -bodyLen * 0.24, rx: chestRx * (isBison ? 0.74 : 0.88), ry: chestRy * (isBison ? 0.78 : 0.9), topPinch: 0.78 },
            { y: 0.026 * s, z: -bodyLen * 0.1, rx: chestRx * (isBison ? 0.76 : 0.9), ry: chestRy * (isBison ? 0.8 : 0.92), topPinch: 0.8 },
            { y: 0.01 * s, z: 0.03 * s, rx: chestRx * 0.82, ry: chestRy * 0.82, topPinch: 0.84 },
          ],
      isDeer ? 16 : 14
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

    // Pale Rump Escutcheon on Elk, Bighorn, Roe, White-Tail, Reindeer, Mule, Sika, Pronghorn & Banteng white rump mirror!
    if (
      speciesId === 'elk' ||
      speciesId === 'bighorn_sheep' ||
      speciesId === 'roe_deer' ||
      speciesId === 'white_tailed_deer' ||
      speciesId === 'reindeer' ||
      speciesId === 'mule_deer' ||
      speciesId === 'sika_deer' ||
      speciesId === 'pronghorn' ||
      isBanteng
    ) {
      const rumpGeom = buildSculptedLoft(
        `rump_v4_${speciesId}`,
        [
          { y: -0.024 * s, z: -bodyLen * 0.445, rx: chestRx * (isBanteng ? 0.56 : 0.38), ry: chestRy * (isBanteng ? 0.56 : 0.4), topPinch: 0.95 },
          { y: 0.012 * s, z: -bodyLen * 0.33, rx: chestRx * (isBanteng ? 0.7 : 0.54), ry: chestRy * (isBanteng ? 0.68 : 0.52), topPinch: 0.95 },
        ],
        14
      );
      hips.add(regVis(new THREE.Mesh(rumpGeom, accentMat), 'flesh'));
    }

    // 2. Spine, Dorsal Coat Saddle & Belly Mid-section
    spine.position.set(0, 0.02 * s, 0.04 * s);
    hips.add(spine);

    const waistGeom = buildSculptedLoft(
      `waist_v4_${speciesId}`,
      isDeer
        ? [
            { y: 0.008 * s, z: -0.06 * s, rx: chestRx * 0.88, ry: chestRy * 0.85, topPinch: 0.94 },
            { y: 0.002 * s, z: bodyLen * 0.05, rx: chestRx * 0.84, ry: chestRy * 0.82, topPinch: 0.93 },
            { y: 0.008 * s, z: bodyLen * 0.16, rx: chestRx * 0.89, ry: chestRy * 0.87, topPinch: 0.93 },
            { y: 0.016 * s, z: bodyLen * 0.27, rx: chestRx * 0.96, ry: chestRy * 0.94, topPinch: 0.92 },
            { y: 0.022 * s, z: bodyLen * 0.36, rx: chestRx * 0.99, ry: chestRy * 0.97, topPinch: 0.91 },
          ]
        : [
            { y: 0, z: -0.04 * s, rx: chestRx * 0.82, ry: chestRy * 0.8, topPinch: 0.82 },
            { y: isRabbitOrHare ? 0.024 * s : -0.005 * s, z: bodyLen * 0.05, rx: chestRx * 0.77, ry: chestRy * 0.75, topPinch: 0.82 },
            { y: isRabbitOrHare ? 0.038 * s : 0.004 * s, z: bodyLen * 0.14, rx: chestRx * 0.81, ry: chestRy * 0.79, topPinch: 0.81 },
            { y: isRabbitOrHare ? 0.04 * s : 0.012 * s, z: bodyLen * 0.23, rx: chestRx * 0.88, ry: chestRy * 0.86, topPinch: 0.8 },
            { y: 0.02 * s, z: bodyLen * 0.32, rx: chestRx * 0.95, ry: chestRy * 0.92, topPinch: 0.78 },
          ],
      isDeer ? 16 : 14
    );
    spine.add(regVis(new THREE.Mesh(waistGeom, primaryMat), 'flesh'));

    // Richer Dorsal Fur Saddle / Spine Pelt (skip stuck-on slug on sleek deer silhouettes)
    if (!isDeer) {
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
    }

    // Painted seamless coat textures handle fallow/sika/axis deer & bobcat spots cleanly (zero blocky stuck-on polygons!)

    // Underbelly Keel (hugs ribcage smoothly on deer so underside never looks boxy)
    const bellyGeom = buildSculptedLoft(
      `belly_v4_${speciesId}`,
      isDeer
        ? [
            { y: -chestRy * 0.54, z: -bodyLen * 0.08, rx: chestRx * 0.5, ry: chestRy * 0.24, bottomFlat: 0.96 },
            { y: -chestRy * 0.62, z: bodyLen * 0.16, rx: chestRx * 0.6, ry: chestRy * 0.27, bottomFlat: 0.96 },
            { y: -chestRy * 0.56, z: bodyLen * 0.38, rx: chestRx * 0.52, ry: chestRy * 0.25, bottomFlat: 0.96 },
          ]
        : [
            { y: -chestRy * 0.62, z: -bodyLen * 0.12, rx: chestRx * 0.46, ry: chestRy * 0.25 },
            { y: -chestRy * 0.72, z: bodyLen * 0.16, rx: chestRx * 0.56, ry: chestRy * 0.29 },
            { y: -chestRy * 0.64, z: bodyLen * 0.42, rx: chestRx * 0.48, ry: chestRy * 0.26 },
          ],
      isDeer ? 14 : 12
    );
    spine.add(regVis(new THREE.Mesh(bellyGeom, bellyMat), 'flesh'));

    // Himalayan Yak iconic thick drooping shaggy flank skirt
    if (isYak) {
      const skirtGeom = buildSculptedLoft(
        'yak_skirt_v1',
        [
          { y: -chestRy * 0.62, z: -bodyLen * 0.24, rx: chestRx * 0.86, ry: chestRy * 0.52, bottomFlat: 0.5 },
          { y: -chestRy * 0.92, z: bodyLen * 0.14, rx: chestRx * 0.98, ry: chestRy * 0.64, bottomFlat: 0.45 },
          { y: -chestRy * 0.72, z: bodyLen * 0.48, rx: chestRx * 0.84, ry: chestRy * 0.56, bottomFlat: 0.5 },
        ],
        16
      );
      spine.add(regVis(new THREE.Mesh(skirtGeom, secondaryMat), 'flesh'));
    }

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
      `chest_v4_${speciesId}`,
      isDeer
        ? [
            { y: 0.008 * s, z: -bodyLen * 0.15, rx: chestRx * 0.96, ry: chestRy * 0.96, topPinch: 0.92 },
            { y: 0.024 * s, z: -bodyLen * 0.02, rx: chestRx * 1.03, ry: chestRy * 1.05, topPinch: 0.91 },
            { y: 0.032 * s, z: bodyLen * 0.09, rx: chestRx * 0.99, ry: chestRy * 1.03, topPinch: 0.9 },
            { y: 0.024 * s, z: bodyLen * 0.19, rx: chestRx * 0.85, ry: chestRy * 0.9, topPinch: 0.92 },
            { y: 0.022 * s, z: bodyLen * 0.27, rx: chestRx * 0.68, ry: chestRy * 0.74, topPinch: 0.93 },
          ]
        : [
            { y: 0.0, z: -bodyLen * 0.14, rx: chestRx * 0.94, ry: chestRy * 0.94, topPinch: 0.78 },
            { y: isBison ? 0.09 * s : speciesId === 'brown_bear' ? 0.055 * s : 0.02 * s, z: -bodyLen * 0.03, rx: chestRx * (isBison ? 1.09 : 1.04), ry: chestRy * (isBison ? 1.19 : 1.06), topPinch: 0.7 },
            { y: isBison ? 0.14 * s : speciesId === 'brown_bear' ? 0.08 * s : 0.03 * s, z: bodyLen * 0.08, rx: chestRx * (isBison ? 1.07 : 1.0), ry: chestRy * (isBison ? 1.18 : 1.04), topPinch: 0.68 },
            { y: 0.015 * s, z: bodyLen * 0.18, rx: chestRx * 0.85, ry: chestRy * 0.9, topPinch: 0.72 },
            { y: 0.01 * s, z: bodyLen * 0.25, rx: chestRx * 0.7, ry: chestRy * 0.78, topPinch: 0.76 },
          ],
      isDeer ? 16 : 14
    );
    chest.add(regVis(new THREE.Mesh(chestGeom, chestMat), 'lungs'));

    // Distinctive Shoulder Hump (Bison, Grizzly/Brown Bear — NOT Black Bear, Moose, Wild Boar)
    if (isBison || speciesId === 'brown_bear' || speciesId === 'moose' || isBoar) {
      const humpGeom = buildSculptedLoft(
        `hump_v3_${speciesId}`,
        [
          { y: chestRy * 0.56, z: -bodyLen * 0.18, rx: chestRx * 0.42, ry: chestRy * 0.24, topPinch: 0.5 },
          { y: chestRy * (isBison ? 1.08 : 0.92), z: bodyLen * 0.04, rx: chestRx * 0.52, ry: chestRy * (isBison ? 0.45 : 0.34), topPinch: 0.45 },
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

    // High-Detail Anatomical Chest Vitals: Multi-Chamber Heart + Aorta + Vena Cava, 3-Lobe Bronchial Lungs + Trachea, Bi-Lobed Liver + Gallbladder
    addOrgan(
      chest,
      buildSculptedLoft(`org_heart_v3_${speciesId}`, [
        { y: -0.062 * s, z: -0.018 * s, rx: 0.02 * s, ry: 0.02 * s },
        { y: -0.022 * s, z: 0.012 * s, rx: 0.056 * s, ry: 0.062 * s },
        { y: 0.028 * s, z: 0.024 * s, rx: 0.048 * s, ry: 0.052 * s },
        { y: 0.068 * s, z: 0.008 * s, rx: 0.026 * s, ry: 0.026 * s },
      ], 14),
      [-0.014 * s, -0.052 * s, bodyLen * 0.095],
      'heart',
      0xdc2626,
      [0.24, 0, 0.08]
    );
    // Ascending Aortic Arch + Descending Aorta
    addXrayBone(
      chest,
      buildFacetedTubeCurve(
        [
          new THREE.Vector3(-0.014 * s, 0.012 * s, bodyLen * 0.105),
          new THREE.Vector3(-0.028 * s, 0.11 * s, bodyLen * 0.08),
          new THREE.Vector3(-0.012 * s, chestRy * 0.34, -bodyLen * 0.02),
          new THREE.Vector3(-0.008 * s, chestRy * 0.32, -bodyLen * 0.16),
        ],
        0.016 * s,
        0.012 * s,
        8
      ),
      [0, 0, 0],
      [0, 0, 0],
      XRAY_AORTA_MAT
    );
    // Blue Vena Cava trunk entering right atrium
    addXrayBone(
      chest,
      buildFacetedTubeCurve(
        [
          new THREE.Vector3(0.022 * s, -0.03 * s, bodyLen * 0.095),
          new THREE.Vector3(0.03 * s, 0.05 * s, bodyLen * 0.03),
          new THREE.Vector3(0.028 * s, -0.02 * s, -bodyLen * 0.14),
        ],
        0.014 * s,
        0.011 * s,
        8
      ),
      [0, 0, 0],
      [0, 0, 0],
      XRAY_VEIN_MAT
    );
    // Paired Multi-Lobed Lungs (Cranial + Main Caudal Lobes per side)
    for (const side of [-1, 1] as const) {
      addOrgan(
        chest,
        buildSculptedLoft(`org_lung_caudal_v3_${speciesId}_${side}`, [
          { y: -0.01 * s, z: -bodyLen * 0.125, rx: chestRx * 0.27, ry: chestRy * 0.36, topPinch: 0.72 },
          { y: 0.018 * s, z: -bodyLen * 0.01, rx: chestRx * 0.32, ry: chestRy * 0.4, topPinch: 0.74 },
          { y: 0.004 * s, z: bodyLen * 0.09, rx: chestRx * 0.24, ry: chestRy * 0.3, topPinch: 0.78 },
        ], 14),
        [side * chestRx * 0.35, 0.042 * s, -0.005 * s],
        'lungs',
        0xf472b6
      );
      addOrgan(
        chest,
        buildSculptedLoft(`org_lung_cranial_v3_${speciesId}_${side}`, [
          { y: -0.012 * s, z: bodyLen * 0.06, rx: chestRx * 0.2, ry: chestRy * 0.26 },
          { y: 0.002 * s, z: bodyLen * 0.16, rx: chestRx * 0.16, ry: chestRy * 0.2 },
        ], 12),
        [side * chestRx * 0.26, 0.01 * s, 0.005 * s],
        'lungs',
        0xfb7185
      );
    }
    // Cartilaginous Ringed Trachea running up into neck
    addXrayBone(
      chest,
      buildFacetedTubeCurve(
        [
          new THREE.Vector3(0, 0.03 * s, bodyLen * 0.04),
          new THREE.Vector3(0, 0.055 * s, bodyLen * 0.18),
          new THREE.Vector3(0, 0.12 * s, bodyLen * 0.32),
        ],
        0.016 * s,
        0.014 * s,
        10
      ),
      [0, 0, 0],
      [0, 0, 0],
      XRAY_TRACHEA_MAT
    );
    // Asymmetric Multi-Lobed Liver + Emerald Gallbladder
    addOrgan(
      chest,
      buildSculptedLoft(`org_liver_v3_${speciesId}`, [
        { y: -0.012 * s, z: -0.072 * s, rx: chestRx * 0.46, ry: chestRy * 0.34, topPinch: 0.72 },
        { y: 0.016 * s, z: -0.008 * s, rx: chestRx * 0.52, ry: chestRy * 0.37, topPinch: 0.7 },
        { y: -0.006 * s, z: 0.055 * s, rx: chestRx * 0.35, ry: chestRy * 0.25, topPinch: 0.76 },
      ], 14),
      [0.038 * s, -0.032 * s, -bodyLen * 0.125],
      'liver',
      0x9333ea
    );
    addXrayBone(chest, new THREE.SphereGeometry(0.022 * s, 10, 8), [0.075 * s, -0.068 * s, -bodyLen * 0.115], [0, 0, 0], XRAY_GALL_MAT);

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
      `neck_lo_v4_${speciesId}`,
      isDeer
        ? [
            { y: -0.028 * s, z: -0.075 * s, rx: nBaseRx * 1.18, ry: nBaseRy * 1.16, topPinch: 0.94 },
            {
              y: Math.sin(neckAngle) * neckLen * 0.24,
              z: Math.cos(neckAngle) * neckLen * 0.24,
              rx: nBaseRx * 0.96,
              ry: nBaseRy * 0.95,
              topPinch: 0.93,
            },
            {
              y: Math.sin(neckAngle) * neckLen * 0.56,
              z: Math.cos(neckAngle) * neckLen * 0.56,
              rx: nBaseRx * 0.78,
              ry: nBaseRy * 0.79,
              topPinch: 0.94,
            },
          ]
        : [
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
      isDeer ? 16 : 12
    );
    const neckMat =
      speciesId === 'red_deer' ||
      speciesId === 'elk' ||
      isBison ||
      speciesId === 'reindeer' ||
      speciesId === 'grey_wolf'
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

    // Cream / White Throat Bib & Chest Mane Blaze (including Axis Deer & Mountain Goat shaggy apron)
    if (
      speciesId === 'pine_marten' ||
      speciesId === 'white_tailed_deer' ||
      speciesId === 'axis_deer' ||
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

    // Pronghorn two crisp horizontal white neck collar bands
    if (speciesId === 'pronghorn') {
      for (const bandIdx of [0.24, 0.52]) {
        const band = regVis(
          new THREE.Mesh(
            buildSculptedLoft(
              `pronghorn_collar_${bandIdx}`,
              [
                { y: Math.sin(neckAngle) * neckLen * bandIdx, z: Math.cos(neckAngle) * neckLen * bandIdx + 0.015 * s, rx: nBaseRx * 0.88, ry: 0.026 * s },
                { y: Math.sin(neckAngle) * neckLen * (bandIdx + 0.1), z: Math.cos(neckAngle) * neckLen * (bandIdx + 0.1) + 0.015 * s, rx: nBaseRx * 0.84, ry: 0.026 * s },
              ],
              10
            ),
            accentMat
          ),
          'neck'
        );
        neck.add(band);
      }
    }

    // Thick Elk / Red Deer / Grey Wolf / Yak shaggy neck mane & Lion royal mane ruff!
    if (speciesId === 'elk' || speciesId === 'red_deer' || speciesId === 'grey_wolf' || isYak || (isLion && gender === 'Male')) {
      const isLionMane = isLion && gender === 'Male';
      const mane = regVis(
        new THREE.Mesh(
          buildSculptedLoft(
            `neck_mane_v4_${speciesId}`,
            isLionMane
              ? [
                  { y: -0.09 * s, z: -0.04 * s, rx: nBaseRx * 1.65, ry: nBaseRy * 1.58 },
                  { y: Math.sin(neckAngle) * neckLen * 0.22, z: Math.cos(neckAngle) * neckLen * 0.22, rx: nBaseRx * 1.72, ry: nBaseRy * 1.65 },
                  { y: Math.sin(neckAngle) * neckLen * 0.55, z: Math.cos(neckAngle) * neckLen * 0.55, rx: nBaseRx * 1.38, ry: nBaseRy * 1.36 },
                ]
              : [
                  { y: -0.06 * s, z: -0.01 * s, rx: nBaseRx * (isYak ? 1.32 : 1.18), ry: nBaseRy * (isYak ? 1.28 : 1.15) },
                  { y: Math.sin(neckAngle) * neckLen * 0.35, z: Math.cos(neckAngle) * neckLen * 0.35, rx: nBaseRx * (isYak ? 1.22 : 1.05), ry: nBaseRy * (isYak ? 1.16 : 1.02) },
                ],
            16
          ),
          isLionMane ? secondaryMat : secondaryMat
        ),
        'neck'
      );
      neck.add(mane);
    }

    // Zebra upright dark mohawk neck mane crest
    if (isZebra) {
      const crest = regVis(
        new THREE.Mesh(
          buildSculptedLoft('zebra_mane_crest', [
            { y: nBaseRy * 0.68, z: -0.02 * s, rx: 0.022 * s, ry: 0.065 * s, topPinch: 0.4 },
            { y: Math.sin(neckAngle) * neckLen * 0.35 + nBaseRy * 0.62, z: Math.cos(neckAngle) * neckLen * 0.35, rx: 0.022 * s, ry: 0.072 * s, topPinch: 0.4 },
            { y: Math.sin(neckAngle) * neckLen * 0.66 + nBaseRy * 0.54, z: Math.cos(neckAngle) * neckLen * 0.66, rx: 0.018 * s, ry: 0.06 * s, topPinch: 0.4 },
          ], 10),
          secondaryMat
        ),
        'neck',
        false
      );
      neck.add(crest);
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

    const skullW = isBison
      ? 0.16 * s
      : speciesId === 'brown_bear'
      ? 0.148 * s
      : speciesId === 'black_bear'
      ? 0.128 * s
      : isCougar
      ? 0.105 * s
      : speciesId === 'coyote'
      ? 0.072 * s
      : isDeer
      ? 0.092 * s
      : 0.085 * s;
    const skullH = isBison ? 0.16 * s : isBear ? 0.125 * s : isCougar ? 0.092 * s : 0.095 * s;
    const muzzleLen = isCougar
      ? 0.125 * s
      : isRabbitOrHare
      ? 0.12 * s
      : speciesId === 'black_bear'
      ? 0.21 * s
      : isBear
      ? 0.195 * s
      : isBoar
      ? 0.24 * s
      : isBison
      ? 0.21 * s
      : speciesId === 'moose'
      ? 0.29 * s
      : speciesId === 'coyote'
      ? 0.23 * s
      : 0.205 * s;

    // Cranium & Brow Crest (rounded organic sculpt for graceful deer heads)
    const craniumGeom = buildSculptedLoft(
      `cranium_v4_${speciesId}`,
      isDeer
        ? [
            { y: 0.008 * s, z: -0.068 * s, rx: skullW * 0.76, ry: skullH * 0.78, topPinch: 0.95 },
            { y: 0.022 * s, z: -0.005 * s, rx: skullW * 0.98, ry: skullH * 0.94, topPinch: 0.93 },
            { y: 0.016 * s, z: 0.056 * s, rx: skullW * 0.92, ry: skullH * 0.86, topPinch: 0.92 },
            { y: -0.008 * s, z: 0.122 * s, rx: skullW * 0.64, ry: skullH * 0.64, topPinch: 0.92 },
          ]
        : [
            { y: 0.008 * s, z: -0.065 * s, rx: skullW * 0.74, ry: skullH * 0.74, topPinch: 0.78 },
            { y: 0.022 * s, z: -0.005 * s, rx: skullW * 0.98, ry: skullH * 0.92, topPinch: 0.74 },
            { y: 0.018 * s, z: 0.052 * s, rx: skullW * 0.94, ry: skullH * 0.86, topPinch: 0.7 },
            { y: -0.01 * s, z: 0.115 * s, rx: skullW * 0.66, ry: skullH * 0.66, topPinch: 0.68 },
          ],
      isDeer ? 16 : 12
    );
    head.add(regVis(new THREE.Mesh(craniumGeom, isBison ? secondaryMat : primaryMat), 'brain'));

    // Bobcat fluffy spotted cheek whisker ruffs around jawline
    if (speciesId === 'bobcat') {
      for (const side of [-1, 1]) {
        const ruff = regVis(
          new THREE.Mesh(
            buildSculptedLoft(`bobcat_ruff_${side}`, [
              { y: -0.03 * s, z: -0.01 * s, rx: 0.042 * s, ry: 0.038 * s },
              { y: -0.042 * s, z: 0.05 * s, rx: 0.022 * s, ry: 0.024 * s },
            ], 7),
            bellyMat
          ),
          'brain',
          false
        );
        ruff.position.set(side * skullW * 0.95, 0, 0.01 * s);
        head.add(ruff);
      }
    }

    // X-ray Skull Bone Shell + Glowing Brain Organ inside head
    addXrayBone(
      head,
      buildSculptedLoft(`xray_skull_${speciesId}`, [
        { y: 0.006 * s, z: -0.05 * s, rx: skullW * 0.56, ry: skullH * 0.56 },
        { y: 0.015 * s, z: 0.045 * s, rx: skullW * 0.64, ry: skullH * 0.58 },
        { y: -0.032 * s, z: 0.08 + muzzleLen * 0.65, rx: skullW * 0.28, ry: skullH * 0.22 },
      ], 7)
    );
    // Paired Wrinkled Cerebral Hemispheres + Cerebellum + Tapered Brainstem
    for (const side of [-1, 1] as const) {
      addOrgan(
        head,
        buildSculptedLoft(`org_brain_hemi_${speciesId}_${side}`, [
          { y: -0.002 * s, z: -0.032 * s, rx: skullW * 0.23, ry: skullH * 0.31 },
          { y: 0.008 * s, z: 0.0, rx: skullW * 0.27, ry: skullH * 0.38 },
          { y: -0.002 * s, z: 0.036 * s, rx: skullW * 0.2, ry: skullH * 0.28 },
        ], 12),
        [side * skullW * 0.22, 0.024 * s, 0.018 * s],
        'brain',
        0xf5b14a,
        [0, 0, 0],
        true
      );
    }
    addOrgan(
      head,
      new THREE.SphereGeometry(skullW * 0.22, 10, 8),
      [0, -0.004 * s, -0.03 * s],
      'brain',
      0xe08d38,
      [0, 0, 0],
      true
    );
    addOrgan(
      head,
      buildSculptedLoft(`org_brainstem_${speciesId}`, [
        { y: -0.022 * s, z: -0.068 * s, rx: skullW * 0.11, ry: skullH * 0.11 },
        { y: -0.008 * s, z: -0.026 * s, rx: skullW * 0.14, ry: skullH * 0.14 },
      ], 8),
      [0, 0, 0],
      'brain',
      0xfbbf24
    );

    // Tapered Upper Muzzle Bridge
    const muzW = isBison
      ? 0.082 * s
      : speciesId === 'brown_bear'
      ? 0.074 * s
      : speciesId === 'black_bear'
      ? 0.062 * s
      : isCougar
      ? 0.056 * s
      : speciesId === 'moose'
      ? 0.08 * s
      : speciesId === 'coyote'
      ? 0.036 * s
      : 0.044 * s;
    const muzzleGeom = buildSculptedLoft(
      `muzzle_v4_${speciesId}`,
      isDeer
        ? [
            { y: -0.008 * s, z: 0.06 * s, rx: muzW * 1.18, ry: skullH * 0.58, topPinch: 0.92 },
            { y: -0.02 * s, z: 0.065 * s + muzzleLen * 0.36, rx: muzW * 0.96, ry: skullH * 0.48, topPinch: 0.92 },
            { y: -0.032 * s, z: 0.068 * s + muzzleLen * 0.72, rx: muzW * 0.8, ry: skullH * 0.4, topPinch: 0.92 },
            { y: speciesId === 'moose' ? -0.058 * s : -0.039 * s, z: 0.07 * s + muzzleLen, rx: muzW * 0.68, ry: skullH * 0.34, bottomFlat: 0.92 },
          ]
        : [
            { y: -0.01 * s, z: 0.07 * s, rx: muzW * 1.15, ry: skullH * 0.56, topPinch: 0.7 },
            { y: -0.022 * s, z: 0.07 * s + muzzleLen * 0.36, rx: muzW * 0.94, ry: skullH * 0.46, topPinch: 0.68 },
            { y: -0.034 * s, z: 0.07 * s + muzzleLen * 0.72, rx: muzW * 0.78, ry: skullH * 0.38, topPinch: 0.68 },
            { y: isBison || speciesId === 'moose' ? -0.06 * s : -0.042 * s, z: 0.07 * s + muzzleLen, rx: muzW * 0.68, ry: skullH * 0.32, bottomFlat: 0.7 },
          ],
      isDeer ? 14 : 10
    );
    head.add(regVis(new THREE.Mesh(muzzleGeom, speciesId === 'black_bear' ? bellyMat : primaryMat), 'brain'));

    // Pale Muzzle Cheek Markings (kept flush & sleek on wolves/foxes/bighorn; skip protruding cheek slug on deer)
    if (isWolfOrFox || isBighorn) {
      const cheekGeom = buildSculptedLoft(
        `cheek_patch_v3_${speciesId}`,
        [
          { y: -0.024 * s, z: 0.035 * s, rx: skullW * 0.46, ry: skullH * 0.34 },
          { y: -0.036 * s, z: 0.07 * s + muzzleLen * 0.52, rx: muzW * 0.64, ry: skullH * 0.24 },
        ],
        8
      );
      head.add(regVis(new THREE.Mesh(cheekGeom, bellyMat), 'brain'));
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

    // Articulated Lower Jaw + Bison Beard / Mountain Goat Goatee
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

    if (isBison || speciesId === 'mountain_goat' || isIbex) {
      const beard = regVis(
        new THREE.Mesh(
          buildSculptedLoft(`beard_v3_${speciesId}`, [
            { y: -0.015 * s, z: 0.05 * s, rx: (isBison ? 0.065 : 0.032) * s, ry: 0.032 * s },
            { y: -(isBison ? 0.18 : 0.15) * s, z: 0.075 * s, rx: (isBison ? 0.028 : 0.014) * s, ry: 0.02 * s },
          ], 9),
          isBison || isIbex ? secondaryMat : primaryMat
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
    const eyeMatToUse = isCougar || isWolfOrFox ? SHARED_AMBER_EYE_MAT : isDeer ? SHARED_DEER_EYE_MAT : SHARED_EYE_MAT;
    const browRidgeGeo = buildSculptedLoft('quad_brow_v3', [
      { y: 0, z: -0.015 * s, rx: 0.012 * s, ry: 0.007 * s },
      { y: 0, z: 0.015 * s, rx: 0.012 * s, ry: 0.006 * s },
    ], 6);
    let glintGeo = GEOM_CACHE.get('shared_eye_glint');
    if (!glintGeo) {
      glintGeo = new THREE.SphereGeometry(0.0042, 6, 6);
      GEOM_CACHE.set('shared_eye_glint', glintGeo);
    }
    const deerEyeRingGeo = isDeer
      ? buildSculptedLoft('deer_eye_halo_v1', [
          { y: 0, z: -0.02 * s, rx: 0.024 * s, ry: 0.022 * s },
          { y: 0, z: 0.012 * s, rx: 0.021 * s, ry: 0.02 * s },
        ], 8)
      : null;
    for (const side of [-1, 1]) {
      if (deerEyeRingGeo) {
        const halo = new THREE.Mesh(deerEyeRingGeo, accentMat);
        halo.position.set(side * skullW * 0.72, 0.025 * s, 0.052 * s);
        head.add(halo);
      }
      const eyeRim = new THREE.Mesh(eyeRimGeom, SHARED_NOSE_MAT);
      eyeRim.position.set(side * skullW * 0.76, 0.025 * s, 0.055 * s);
      const eye = new THREE.Mesh(eyeGeom, eyeMatToUse);
      eye.position.set(side * skullW * 0.8, 0.025 * s, 0.055 * s);
      const glint = new THREE.Mesh(glintGeo, SHARED_EYE_GLINT_MAT);
      glint.scale.setScalar(s);
      glint.position.set(side * (skullW * 0.8 + 0.011 * s), 0.03 * s, 0.062 * s);
      const brow = new THREE.Mesh(browRidgeGeo, backMat);
      brow.position.set(side * skullW * 0.73, 0.042 * s, 0.053 * s);
      brow.rotation.z = side * -0.18;
      head.add(eyeRim, eye, glint, brow);
    }
    // Signature crisp white muzzle noseband + muntjac dark V facial glands
    if (isDeer && speciesId !== 'moose') {
      const noseBand = new THREE.Mesh(
        buildSculptedLoft(`deer_noseband_${speciesId}`, [
          { y: -0.036 * s, z: 0.068 * s + muzzleLen * 0.62, rx: muzW * 0.84, ry: skullH * 0.36 },
          { y: -0.038 * s, z: 0.072 * s + muzzleLen * 0.84, rx: muzW * 0.78, ry: skullH * 0.34 },
        ], 10),
        accentMat
      );
      head.add(noseBand);
      if (speciesId === 'muntjac') {
        for (const side of [-1, 1]) {
          const gland = new THREE.Mesh(
            buildSculptedLoft(`muntjac_gland_${side}`, [
              { y: 0.042 * s, z: 0.04 * s, rx: 0.008 * s, ry: 0.008 * s },
              { y: -0.012 * s, z: 0.14 * s, rx: 0.005 * s, ry: 0.005 * s },
            ], 6),
            SHARED_NOSE_MAT
          );
          gland.position.x = side * 0.034 * s;
          head.add(gland);
        }
      }
    }

    // Sculpted Two-Tone Ears (outer faceted shell + pale inner ear pinna + Bobcat lynx tufts)
    const earH = isRabbitOrHare
      ? speciesId === 'european_hare'
        ? 0.3 * s
        : 0.19 * s
      : speciesId === 'mule_deer'
      ? 0.25 * s
      : speciesId === 'coyote'
      ? 0.165 * s
      : speciesId === 'arctic_fox'
      ? 0.068 * s
      : speciesId === 'black_bear'
      ? 0.105 * s
      : isDeer
      ? 0.15 * s
      : isBear || speciesId === 'mountain_lion'
      ? 0.068 * s
      : isBison
      ? 0.08 * s
      : 0.115 * s;
    const earW =
      speciesId === 'mule_deer'
        ? 0.056 * s
        : isBear || isCougar
        ? 0.044 * s
        : 0.038 * s;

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
      earMesh.rotation.set(-0.22, side * 0.28, -side * (speciesId === 'mule_deer' ? 0.68 : 0.42));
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

      if (speciesId === 'bobcat') {
        const tuft = regVis(
          new THREE.Mesh(
            buildSculptedLoft(`bobcat_ear_tuft_${side}`, [
              { y: earH * 0.92, z: -0.012 * s, rx: 0.012 * s, ry: 0.01 * s },
              { y: earH + 0.052 * s, z: -0.02 * s, rx: 0.004 * s, ry: 0.004 * s },
            ], 5),
            SHARED_NOSE_MAT
          ),
          'brain',
          false
        );
        tuft.rotation.copy(earMesh.rotation);
        earG.add(tuft);
      }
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
        ? 0.13 * s
        : isSnowLeopard
        ? 0.92 * s
        : isCougar || isYak
        ? 0.72 * s
        : speciesId === 'pine_marten'
        ? 0.5 * s
        : speciesId === 'red_fox' || speciesId === 'arctic_fox'
        ? 0.52 * s
        : speciesId === 'coyote'
        ? 0.36 * s
        : isWolfOrFox || isZebra
        ? 0.44 * s
        : isBison
        ? 0.42 * s
        : isDeer
        ? speciesId === 'white_tailed_deer'
          ? 0.3 * s
          : speciesId === 'mule_deer'
          ? 0.19 * s
          : 0.14 * s
        : isBear || isRabbitOrHare || isBighorn
        ? 0.09 * s
        : 0.18 * s;

    const tailRad =
      speciesId === 'arctic_fox' || isYak
        ? 0.082 * s
        : speciesId === 'red_fox' || isSnowLeopard
        ? 0.072 * s
        : isWolfOrFox || speciesId === 'pine_marten'
        ? 0.056 * s
        : speciesId === 'mule_deer'
        ? 0.018 * s
        : isCougar
        ? 0.038 * s
        : 0.028 * s;
    const tailMat =
      speciesId === 'white_tailed_deer' || speciesId === 'mule_deer'
        ? accentMat
        : isWolfOrFox
        ? secondaryMat
        : primaryMat;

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
        : speciesId === 'mule_deer' || speciesId === 'bobcat' || speciesId === 'coyote'
        ? SHARED_NOSE_MAT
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
    const hasWhiteStockings = isBanteng;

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
        jointBallGeo = new THREE.SphereGeometry(1, 18, 12);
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
      const lMat = hasWhiteStockings ? accentMat : hasDarkStockings ? secondaryMat : primaryMat;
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

      // Hoof / Paw Terminal (authentic twin-toed cloven hooves & rear dewclaws for all deer!)
      if (isDeer) {
        for (const sideToe of [-1, 1]) {
          const toe = regVis(
            new THREE.Mesh(
              buildSculptedLoft(`cloven_hoof_${speciesId}_${sideToe}`, [
                { y: 0.012 * s, z: -lowerR * 0.52, rx: lowerR * 0.54, ry: 0.022 * s },
                { y: -0.014 * s, z: lowerR * 1.48, rx: lowerR * 0.44, ry: 0.016 * s },
              ], 8),
              SHARED_HOOF_MAT
            ),
            'limb'
          );
          toe.position.set(sideToe * lowerR * 0.46, -lAnkle, 0);
          toe.rotation.y = sideToe * 0.08;
          aG.add(toe);
        }
        const dewclaw = new THREE.Mesh(new THREE.ConeGeometry(lowerR * 0.28, 0.024 * s, 5), SHARED_HOOF_MAT);
        dewclaw.position.set(0, -lAnkle * 0.45, -lowerR * 0.92);
        dewclaw.rotation.x = -2.25;
        aG.add(dewclaw);
      } else {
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
      }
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
      mesh.scale.setScalar(isStruck ? 1.13 : 1.0);
      if (isStruck) {
        xrayMat.color.setHex(0xff3838);
        xrayMat.emissive.setHex(0xff1818);
        xrayMat.emissiveIntensity = 0.85;
        xrayMat.opacity = 1.0;
      } else if (zone === 'heart') {
        xrayMat.color.setHex(0xef4444);
        xrayMat.emissive.setHex(0x991b1b);
        xrayMat.emissiveIntensity = 0.52;
        xrayMat.opacity = 0.96;
      } else if (zone === 'lungs') {
        xrayMat.color.setHex(0xf472b6);
        xrayMat.emissive.setHex(0x9d174d);
        xrayMat.emissiveIntensity = 0.42;
        xrayMat.opacity = 0.82;
      } else if (zone === 'brain' || zone === 'spine') {
        xrayMat.color.setHex(0xfacc15);
        xrayMat.emissive.setHex(0x92400e);
        xrayMat.emissiveIntensity = 0.48;
        xrayMat.opacity = 0.95;
      } else {
        xrayMat.color.setHex(0xa855f7);
        xrayMat.emissive.setHex(0x581c87);
        xrayMat.emissiveIntensity = 0.44;
        xrayMat.opacity = 0.92;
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
      if (hips.userData.baseY === undefined) hips.userData.baseY = hips.position.y;
      const baseY = hips.userData.baseY as number;

      if (state === 'fly') {
        const flap = Math.sin(phase * 10.5);
        const outerFlap = Math.sin(phase * 10.5 - 0.55);
        const wingAngle = flap * 0.78;
        wingL.rotation.z = THREE.MathUtils.lerp(wingL.rotation.z, wingAngle, damp * 1.45);
        wingR.rotation.z = THREE.MathUtils.lerp(wingR.rotation.z, -wingAngle, damp * 1.45);
        wingOuterL.rotation.z = THREE.MathUtils.lerp(wingOuterL.rotation.z, outerFlap * 0.46, damp * 1.45);
        wingOuterR.rotation.z = THREE.MathUtils.lerp(wingOuterR.rotation.z, -outerFlap * 0.46, damp * 1.45);
        wingL.rotation.y = THREE.MathUtils.lerp(wingL.rotation.y, 0.08 + Math.cos(phase * 10.5) * 0.08, damp);
        wingR.rotation.y = THREE.MathUtils.lerp(wingR.rotation.y, -0.08 - Math.cos(phase * 10.5) * 0.08, damp);
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, baseY - flap * 0.035 * s, damp);
        hips.rotation.z = THREE.MathUtils.lerp(hips.rotation.z, Math.sin(phase * 1.8) * 0.08, damp);
        spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, -flap * 0.04, damp);
        tail.rotation.x = THREE.MathUtils.lerp(tail.rotation.x, flap * 0.14 - 0.06, damp);
        legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, 1.08, damp);
        legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, 1.08, damp);
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, 0.44 + flap * 0.05, damp);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, -0.42 - flap * 0.04, damp);
        head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, 0, damp);
        return;
      }

      // Folded wings neatly tucked on ground / water (with occasional ruffle shake)
      const ruffle = Math.pow(Math.max(0, Math.sin(phase * 0.65)), 22) * Math.sin(phase * 26) * 0.18;
      wingL.rotation.z = THREE.MathUtils.lerp(wingL.rotation.z, -1.12 + ruffle, damp);
      wingR.rotation.z = THREE.MathUtils.lerp(wingR.rotation.z, 1.12 - ruffle, damp);
      wingL.rotation.y = THREE.MathUtils.lerp(wingL.rotation.y, -0.48, damp);
      wingR.rotation.y = THREE.MathUtils.lerp(wingR.rotation.y, 0.48, damp);
      wingOuterL.rotation.z = THREE.MathUtils.lerp(wingOuterL.rotation.z, -0.35 + ruffle * 0.5, damp);
      wingOuterR.rotation.z = THREE.MathUtils.lerp(wingOuterR.rotation.z, 0.35 - ruffle * 0.5, damp);
      chest.scale.y = 1 + Math.sin(phase * 2.4) * 0.018;
      chest.scale.x = 1 + Math.sin(phase * 2.4) * 0.012;

      if (state === 'swim') {
        const padd = Math.sin(phase * 5.2);
        const wave = Math.sin(phase * 2.1);
        legBL.rotation.x = 0.55 + padd * 0.38;
        legBR.rotation.x = 0.55 - padd * 0.38;
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, baseY * 0.38 + wave * 0.018 * s, damp);
        hips.rotation.z = wave * 0.045;
        spine.rotation.x = Math.cos(phase * 2.1) * 0.03;
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, Math.sin(phase * 1.4) * 0.08, damp);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headLookYaw * 1.1 + Math.sin(phase * 0.85) * 0.24, damp);
        head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, Math.sin(phase * 1.2) * 0.07, damp);
        tail.rotation.x = Math.sin(phase * 3.4) * 0.1;
        tail.rotation.y = Math.sin(phase * 2.6) * 0.12;
        jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, Math.pow(Math.max(0, Math.sin(phase * 1.7)), 14) * 0.14, damp);
      } else if (state === 'walk' || state === 'run') {
        const spd = state === 'run' ? 11.8 : 5.6;
        const w = Math.sin(phase * spd);
        const bob = Math.sin(phase * spd * 2);
        legBL.rotation.x = w * 0.54;
        legBR.rotation.x = -w * 0.54;
        kneeBL.rotation.x = Math.max(0, -w * 0.48);
        kneeBR.rotation.x = Math.max(0, w * 0.48);
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, baseY + Math.abs(w) * 0.014 * s, damp);
        hips.rotation.z = w * 0.055;
        neck.rotation.x = bob * 0.14 + (state === 'run' ? 0.18 : 0.04);
        head.rotation.x = -bob * 0.12 + headLookPitch;
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headLookYaw * 0.7, damp);
        head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, 0, damp);
        tail.rotation.x = Math.abs(w) * 0.1 + (state === 'run' ? 0.14 : 0);
        tail.rotation.y = w * 0.14;
        if (state === 'run') {
          wingL.rotation.z = THREE.MathUtils.lerp(wingL.rotation.z, -0.58 + Math.sin(phase * 14) * 0.16, damp);
          wingR.rotation.z = THREE.MathUtils.lerp(wingR.rotation.z, 0.58 - Math.sin(phase * 14) * 0.16, damp);
        }
      } else if (state === 'eat' || state === 'drink') {
        // Quick triple-peck burst alternating with brief swallow/watch lift
        const cycle = phase % 3.8;
        const lifting = cycle > 2.85;
        const peckWave = lifting ? -0.25 : 0.72 + Math.pow(Math.max(0, Math.sin(phase * 9.5)), 2) * 0.36;
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, peckWave, damp * 1.3);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, lifting ? -0.18 : 0.28 + Math.sin(phase * 9.5) * 0.14, damp * 1.3);
        jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, lifting ? 0.02 : Math.max(0, Math.sin(phase * 9.5)) * 0.2, damp * 1.4);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, lifting ? Math.sin(phase * 4.2) * 0.38 : Math.sin(phase * 2.1) * 0.18, damp);
        tail.rotation.x = THREE.MathUtils.lerp(tail.rotation.x, lifting ? 0.14 : -0.12 + Math.sin(phase * 6.5) * 0.1, damp);
        hips.rotation.z = THREE.MathUtils.lerp(hips.rotation.z, 0, damp);
      } else if (state === 'groom') {
        // Preening dip over folded shoulder wing
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, 0.52 + Math.sin(phase * 6.2) * 0.12, damp);
        neck.rotation.y = THREE.MathUtils.lerp(neck.rotation.y, 0.78 + Math.sin(phase * 3.1) * 0.16, damp);
        head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, 0.34, damp);
        jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, Math.max(0, Math.sin(phase * 8.4)) * 0.16, damp);
        wingL.rotation.z = THREE.MathUtils.lerp(wingL.rotation.z, -0.78, damp);
      } else if (state === 'alert') {
        // Snappy avian head-tilt darting & stretched tall neck
        const snap = Math.sin(phase * 4.4);
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, -0.22, damp * 1.2);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headLookYaw * 1.4 + Math.sign(snap) * 0.24, damp * 1.4);
        head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, snap * 0.22, damp * 1.4);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, -0.1, damp);
        tail.rotation.x = THREE.MathUtils.lerp(tail.rotation.x, 0.22 + Math.sin(phase * 7.2) * 0.1, damp);
        legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, 0, damp);
        legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, 0, damp);
      } else {
        // Idle: curious head tilts, tail pump bursts, subtle weight shift & beak call
        const tailBurst = Math.pow(Math.max(0, Math.sin(phase * 1.25)), 12) * Math.sin(phase * 14) * 0.22;
        legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, 0, damp);
        legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, 0, damp);
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, baseY, damp);
        hips.rotation.z = THREE.MathUtils.lerp(hips.rotation.z, Math.sin(phase * 0.65) * 0.035, damp);
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, Math.sin(phase * 1.6) * 0.08, damp);
        neck.rotation.y = THREE.MathUtils.lerp(neck.rotation.y, Math.sin(phase * 0.55) * 0.22, damp);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, headLookPitch + Math.sin(phase * 2.3) * 0.09, damp);
        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headLookYaw * 1.2, damp);
        head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, Math.sin(phase * 1.1) * 0.18, damp);
        tail.rotation.x = THREE.MathUtils.lerp(tail.rotation.x, Math.sin(phase * 2.4) * 0.08 + tailBurst, damp);
        tail.rotation.y = THREE.MathUtils.lerp(tail.rotation.y, tailBurst * 0.8, damp);
        jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, Math.pow(Math.max(0, Math.sin(phase * 0.9)), 20) * 0.18, damp);
      }
      return;
    }

    if (isAlligator) {
      if (hips.userData.baseY === undefined) hips.userData.baseY = hips.position.y;
      const baseY = hips.userData.baseY as number;
      const gularBreath = Math.sin(phase * 1.5);
      chest.scale.y = 1 + gularBreath * 0.025;
      chest.scale.x = 1 + gularBreath * 0.015;

      if (state === 'swim') {
        const sw = phase * 4.0;
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, -0.048 * s + Math.sin(phase * 1.6) * 0.012 * s, damp);
        hips.rotation.z = Math.sin(sw) * 0.04;
        tail.rotation.y = Math.sin(sw) * 0.44;
        tailTip.rotation.y = Math.sin(sw - 0.85) * 0.62;
        spine.rotation.y = Math.sin(sw + 0.7) * 0.11;
        chest.rotation.y = -Math.sin(sw + 0.45) * 0.08;
        neck.rotation.y = Math.sin(sw + 0.15) * 0.05;
        legFL.rotation.x = THREE.MathUtils.lerp(legFL.rotation.x, 1.18, damp);
        legFR.rotation.x = THREE.MathUtils.lerp(legFR.rotation.x, 1.18, damp);
        legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, 1.28, damp);
        legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, 1.28, damp);
        jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, 0.03 + Math.pow(Math.max(0, Math.sin(phase * 0.8)), 16) * 0.12, damp);
      } else if (state === 'walk' || state === 'run' || state === 'flee' || state === 'investigate') {
        const spd = state === 'flee' || state === 'run' ? 7.2 : 3.4;
        const g = phase * spd;
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, baseY + Math.abs(Math.sin(g)) * 0.022 * s, damp);
        hips.rotation.z = Math.sin(g) * 0.055;
        legFL.rotation.x = Math.sin(g) * 0.52;
        legBR.rotation.x = Math.sin(g) * 0.52;
        legFR.rotation.x = -Math.sin(g) * 0.52;
        legBL.rotation.x = -Math.sin(g) * 0.52;
        tail.rotation.y = Math.sin(g) * 0.3;
        tailTip.rotation.y = Math.sin(g - 0.65) * 0.42;
        spine.rotation.y = Math.sin(g) * 0.12;
        chest.rotation.y = -Math.sin(g) * 0.07;
        neck.rotation.y = Math.sin(g) * 0.08;
        jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, state === 'flee' ? 0.28 + Math.sin(phase * 6) * 0.04 : 0.03, damp);
      } else if (state === 'alert') {
        // Dramatic bellow/threat gape & rhythmic tail whip
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, baseY * 0.84, damp);
        hips.rotation.z = 0;
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, -0.18 + Math.sin(phase * 2.2) * 0.04, damp);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, -0.14, damp);
        jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, 0.38 + Math.sin(phase * 3.8) * 0.08, damp);
        tail.rotation.y = Math.sin(phase * 3.8) * 0.26;
        tailTip.rotation.y = Math.sin(phase * 3.8 - 0.7) * 0.36;
        spine.rotation.y = Math.sin(phase * 2.4) * 0.05;
      } else {
        // Idle basking: lazy tail-tip flicks & periodic sunbathing jaw-gape
        const baskGape = Math.pow(Math.max(0, Math.sin(phase * 0.38)), 4) * 0.26;
        const tailTwitch = Math.pow(Math.max(0, Math.sin(phase * 0.9)), 10) * Math.sin(phase * 9) * 0.16;
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, baseY * 0.68, damp);
        hips.rotation.z = THREE.MathUtils.lerp(hips.rotation.z, 0, damp);
        neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, -0.04 * baskGape, damp);
        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, headLookPitch * 0.4, damp);
        tail.rotation.y = Math.sin(phase * 0.95) * 0.09 + tailTwitch;
        tailTip.rotation.y = Math.sin(phase * 0.95 - 0.5) * 0.14 + tailTwitch * 1.3;
        spine.rotation.y = THREE.MathUtils.lerp(spine.rotation.y, 0, damp);
        chest.rotation.y = THREE.MathUtils.lerp(chest.rotation.y, 0, damp);
        legFL.rotation.x = THREE.MathUtils.lerp(legFL.rotation.x, 0, damp);
        legFR.rotation.x = THREE.MathUtils.lerp(legFR.rotation.x, 0, damp);
        legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, 0, damp);
        legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, 0, damp);
        jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, 0.02 + baskGape, damp);
      }
      head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headLookYaw * 0.6, damp);
      return;
    }

    // Quadruped Joint Articulation (expressive multi-layer animations for every species)
    const isPredator =
      isBear ||
      speciesId.includes('wolf') ||
      speciesId.includes('fox') ||
      speciesId.includes('lion') ||
      speciesId.includes('puma') ||
      speciesId.includes('cougar') ||
      speciesId.includes('lynx') ||
      speciesId.includes('coyote') ||
      speciesId.includes('leopard');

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
    let neckYaw = headLookYaw * 0.58;
    let headYaw = headLookYaw * 0.42;
    let headRoll = 0;
    let spineFlex = 0;
    let spineYaw = 0;
    let hipRoll = 0;
    let chestRoll = 0;
    let bodyDrop = 0;
    let jawOpen = 0;
    let tailPitch = 0;

    // Independent fly-swat tail bursts & alternating ear radar sweeps
    const tailSwatEnv = Math.pow(Math.max(0, Math.sin(phase * 0.88)), 16);
    let tailYaw = Math.sin(phase * 1.8) * 0.14 + tailSwatEnv * Math.sin(phase * 15.0) * 0.55;
    const flickL = Math.pow(Math.max(0, Math.sin(phase * 1.7 + 0.3)), 10);
    const flickR = Math.pow(Math.max(0, Math.sin(phase * 1.45 + 2.4)), 10);
    let earLX = Math.sin(phase * 1.1) * 0.06 + flickL * 0.28;
    let earRX = Math.sin(phase * 1.3 + 1.2) * 0.06 - flickR * 0.26;
    let earLY = Math.sin(phase * 0.65) * 0.16;
    let earRY = Math.sin(phase * 0.72 + 1.8) * 0.16;

    // Continuous natural ribcage breathing
    let breathAmp = 0.018;
    let breathRate = 1.9;

    if (state === 'walk' || state === 'investigate') {
      const spd = isWounded ? 3.2 : state === 'investigate' ? 3.9 : 4.9;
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

      kfl = Math.max(0, -Math.cos(g)) * 0.64 * limp;
      kfr = Math.max(0, -Math.cos(g + Math.PI)) * 0.64;
      kbl = Math.max(0, Math.cos(g + Math.PI)) * 0.54 * limp;
      kbr = Math.max(0, Math.cos(g)) * 0.54;

      afl = -fl * 0.35;
      afr = -fr * 0.35;
      abl = -bl * 0.42;
      abr = -br * 0.42;

      spineFlex = Math.sin(g * 2) * 0.036;
      spineYaw = Math.sin(g) * 0.045;
      hipRoll = Math.sin(g) * 0.04;
      chestRoll = -Math.sin(g) * 0.032;
      bodyDrop = Math.abs(Math.sin(g)) * 0.024 * s;
      neckPitch += Math.sin(g) * 0.075 + (state === 'investigate' ? 0.28 : 0);
      neckUpPitch += -Math.sin(g) * 0.045 + (state === 'investigate' ? 0.16 : 0);
      if (state === 'investigate') {
        neckYaw += Math.sin(phase * 2.2) * 0.24;
        headYaw += Math.sin(phase * 3.1) * 0.18;
        earLX = 0.24 + flickL * 0.14;
        earRX = 0.24 + flickR * 0.14;
      }
      tailYaw = Math.sin(g) * 0.22 + tailSwatEnv * Math.sin(phase * 14) * 0.32;
      breathAmp = 0.024;
      breathRate = 2.6;
    } else if (state === 'run' || state === 'flee') {
      const g = phase * (isWounded ? 7.2 : 11.4);
      const limp = isWounded ? 0.64 : 1.0;

      const sF1 = Math.sin(g);
      const sF2 = Math.sin(g + 0.68);
      const sB1 = Math.sin(g + Math.PI - 0.12);
      const sB2 = Math.sin(g + Math.PI + 0.56);

      fl = sF1 * 0.9 * limp;
      fr = sF2 * 0.9;
      bl = sB1 * 0.86 * limp;
      br = sB2 * 0.86;

      const liftFL = Math.max(0, Math.cos(g));
      const liftFR = Math.max(0, Math.cos(g + 0.68));
      const liftBL = Math.max(0, -Math.cos(g + Math.PI - 0.12));
      const liftBR = Math.max(0, -Math.cos(g + Math.PI + 0.56));

      kfl = 0.16 + liftFL * 1.24 * limp;
      kfr = 0.16 + liftFR * 1.24;
      kbl = 0.22 + liftBL * 1.08 * limp;
      kbr = 0.22 + liftBR * 1.08;

      afl = -0.06 + liftFL * 0.44 * limp;
      afr = -0.06 + liftFR * 0.44;
      abl = -0.14 - liftBL * 0.62 * limp;
      abr = -0.14 - liftBR * 0.62;

      spineFlex = Math.sin(g) * 0.2;
      hipRoll = Math.sin(g * 0.5) * 0.04;
      bodyDrop = Math.sin(g * 2) * (isDeer ? 0.056 : 0.045) * s;
      neckPitch += Math.sin(g) * 0.08 + 0.06;
      jawOpen = isWounded ? 0.18 : 0.09 + Math.max(0, Math.sin(g)) * 0.05;
      // Ears pinned tightly back at full gallop
      earLX = -0.34;
      earRX = -0.34;
      earLY = -0.25;
      earRY = 0.25;
      breathAmp = 0.036;
      breathRate = 5.4;
      if (speciesId === 'white_tailed_deer') {
        tailPitch = 1.45 + Math.sin(g) * 0.12; // White-tail upright pulsing alarm flag!
      } else {
        tailPitch = 0.35 + Math.sin(g) * 0.14;
      }
      tailYaw = Math.sin(g * 0.5) * 0.24;
    } else if (state === 'eat' || state === 'drink') {
      // Multi-beat grazing/drinking cycle: reach down -> chew/lap -> brief wary head-up scan!
      const grazeCycle = phase % 8.4;
      const scanUp = grazeCycle > 6.6 && state === 'eat';
      const drinkSip = grazeCycle > 5.8 && state === 'drink';
      if (scanUp) {
        neckPitch = -0.05;
        neckUpPitch = -0.04;
        neckYaw = Math.sin(phase * 2.2) * 0.38;
        headYaw = Math.sin(phase * 3.1) * 0.28;
        earLX = 0.26;
        earRX = 0.26;
        jawOpen = Math.max(0, Math.sin(phase * 5.6)) * 0.09; // chewing cud while looking up!
      } else if (drinkSip) {
        neckPitch = 0.28;
        neckUpPitch = 0.08;
        jawOpen = Math.max(0, Math.sin(phase * 4.4)) * 0.06;
      } else {
        neckPitch = 0.8 + Math.sin(phase * 3.2) * 0.085;
        neckUpPitch = 0.34 + Math.cos(phase * 3.2) * 0.075;
        neckYaw = Math.sin(phase * 1.15) * 0.22;
        headYaw = Math.sin(phase * 2.4) * 0.14;
        jawOpen = Math.max(0, Math.sin(phase * (state === 'drink' ? 7.0 : 5.4))) * 0.13;
        if (state === 'drink') {
          // Gentle wide front-leg stance when reaching water edge
          fl = -0.18;
          fr = -0.18;
          kfl = 0.24;
          kfr = 0.24;
          bodyDrop = -0.05 * s;
        }
      }
      tailYaw = Math.sin(phase * 2.2) * 0.2 + tailSwatEnv * Math.sin(phase * 16) * 0.55;
      breathAmp = 0.022;
      breathRate = 1.8;
    } else if (state === 'groom') {
      // Flank-bend licking & rhythmic head bob with occasional quick body shake
      const lick = Math.sin(phase * 5.4);
      spineYaw = 0.18;
      neckPitch = 0.42 + lick * 0.08;
      neckUpPitch = 0.16;
      neckYaw = 0.52 + lick * 0.09;
      headYaw = 0.42 + lick * 0.14;
      headRoll = 0.22;
      jawOpen = Math.max(0, lick) * 0.12;
      tailYaw = Math.sin(phase * 3.4) * 0.24;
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
      neckPitch = 0.62 + Math.sin(phase * 1.15) * 0.03;
      neckUpPitch = 0.22;
      neckYaw = 0.26;
      headRoll = 0.12;
      earLX = Math.pow(Math.max(0, Math.sin(phase * 0.6)), 18) * 0.24;
      earRX = -Math.pow(Math.max(0, Math.sin(phase * 0.72 + 1.4)), 18) * 0.2;
      tailYaw = Math.sin(phase * 0.55) * 0.06;
      breathAmp = 0.028;
      breathRate = 1.15;
    } else if (state === 'alert') {
      neckPitch = isPredator ? 0.16 : -0.18;
      neckUpPitch = isPredator ? -0.12 : -0.1;
      earLX = 0.3 + flickL * 0.16;
      earRX = 0.3 + flickR * 0.14;
      earLY = 0.22 + Math.sin(phase * 1.9) * 0.12;
      earRY = -0.22 - Math.sin(phase * 1.9) * 0.12;
      breathAmp = 0.026;
      breathRate = 2.9;
      if (isPredator) {
        // Predator crouch-snarl & tense tail lash
        bodyDrop = -0.07 * s;
        kfl = 0.16;
        kfr = 0.16;
        jawOpen = 0.22 + Math.sin(phase * 4.2) * 0.05;
        tailYaw = Math.sin(phase * 4.6) * 0.42;
      } else {
        // Periodic warning front-hoof stomp/paw!
        const stompCycle = phase % 4.6;
        if (stompCycle > 3.6 && stompCycle < 4.15) {
          const st = Math.sin(((stompCycle - 3.6) / 0.55) * Math.PI);
          fl = -st * 0.48;
          kfl = st * 0.78;
          afl = -st * 0.2;
        }
        tailPitch = speciesId === 'white_tailed_deer' ? 0.62 : 0.18;
        tailYaw = Math.sin(phase * 3.8) * 0.24;
      }
    } else {
      // Rich living idle choreography: weight shifts, head curiosity tilts, occasional sniff dip & chew/yawn
      const sniffCycle = phase % 11.2;
      const doingSniff = sniffCycle > 8.6 && sniffCycle < 10.6;
      const doingYawn = sniffCycle > 4.2 && sniffCycle < 5.0;
      hipRoll = Math.sin(phase * 0.42) * 0.036;
      chestRoll = -Math.sin(phase * 0.42) * 0.022;
      if (doingSniff) {
        neckPitch = 0.54 + Math.sin(phase * 3.4) * 0.07;
        neckUpPitch = 0.24;
        neckYaw += Math.sin(phase * 2.8) * 0.22;
      } else {
        neckPitch += Math.sin(phase * 0.62) * 0.065;
        headRoll = Math.sin(phase * 0.78) * 0.095;
      }
      if (doingYawn) {
        jawOpen = Math.sin(((sniffCycle - 4.2) / 0.8) * Math.PI) * 0.24;
      } else {
        jawOpen = Math.pow(Math.max(0, Math.sin(phase * 1.4)), 14) * 0.06;
      }
      // Subtle casual hoof-shift pause
      const shiftCycle = phase % 7.5;
      if (shiftCycle > 6.4 && shiftCycle < 7.0) {
        const sh = Math.sin(((shiftCycle - 6.4) / 0.6) * Math.PI);
        fr = -sh * 0.16;
        kfr = sh * 0.24;
      }
    }

    const breathWave = Math.sin(phase * breathRate);
    chest.scale.y = 1 + breathWave * breathAmp;
    chest.scale.x = 1 + breathWave * breathAmp * 0.55;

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
    hips.rotation.z = THREE.MathUtils.lerp(hips.rotation.z, hipRoll, damp);
    chest.rotation.z = THREE.MathUtils.lerp(chest.rotation.z, chestRoll, damp);
    spine.rotation.x = THREE.MathUtils.lerp(spine.rotation.x, spineFlex, damp);
    spine.rotation.y = THREE.MathUtils.lerp(spine.rotation.y, spineYaw, damp);
    neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, neckPitch, damp);
    neckUpper.rotation.x = THREE.MathUtils.lerp(neckUpper.rotation.x, neckUpPitch, damp);
    neck.rotation.y = THREE.MathUtils.lerp(neck.rotation.y, neckYaw, damp);
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headYaw, damp);
    head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, headRoll, damp);
    jaw.rotation.x = THREE.MathUtils.lerp(jaw.rotation.x, jawOpen, damp);
    tail.rotation.x = THREE.MathUtils.lerp(tail.rotation.x, tailPitch, damp);
    tail.rotation.y = THREE.MathUtils.lerp(tail.rotation.y, tailYaw, damp);
    tailTip.rotation.y = THREE.MathUtils.lerp(tailTip.rotation.y, Math.sin(phase * 2.2 - 0.65) * 0.24 + tailYaw * 0.7, damp);
    earL.rotation.x = THREE.MathUtils.lerp(earL.rotation.x, earLX, damp);
    earR.rotation.x = THREE.MathUtils.lerp(earR.rotation.x, earRX, damp);
    earL.rotation.y = THREE.MathUtils.lerp(earL.rotation.y, earLY, damp);
    earR.rotation.y = THREE.MathUtils.lerp(earR.rotation.y, earRY, damp);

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
    } else if (pose === 'rearing' && !isBird && !isAlligator) {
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
