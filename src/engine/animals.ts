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

const UNIT_SPHERE_16 = new THREE.SphereGeometry(1, 16, 14);
const UNIT_SPHERE_12 = new THREE.SphereGeometry(1, 12, 10);
const UNIT_SPHERE_8 = new THREE.SphereGeometry(1, 8, 8);
const UNIT_CYL_10 = new THREE.CylinderGeometry(1, 1, 1, 10);
const UNIT_CYL_8 = new THREE.CylinderGeometry(1, 1, 1, 8);
const UNIT_CONE_8 = new THREE.ConeGeometry(1, 1, 8);

const FUR_MAT_CACHE = new Map<string, THREE.MeshPhysicalMaterial>();
const ANIMAL_QUALITY_MATS: THREE.MeshPhysicalMaterial[] = [];
let currentAnimalQuality: 'low' | 'medium' | 'high' | 'ultra' = 'high';

const SHARED_EYE_MAT = new THREE.MeshPhysicalMaterial({
  color: 0x0b0a09,
  roughness: 0.06,
  metalness: 0.12,
  clearcoat: 1.0,
  clearcoatRoughness: 0.04,
});
const SHARED_NOSE_MAT = new THREE.MeshPhysicalMaterial({
  color: 0x161312,
  roughness: 0.18,
  metalness: 0.04,
  clearcoat: 0.78,
  clearcoatRoughness: 0.14,
});
const SHARED_HOOF_MAT = new THREE.MeshPhysicalMaterial({ color: 0x1e1b18, roughness: 0.42 });
const SHARED_ANTLER_MAT = new THREE.MeshPhysicalMaterial({ color: 0xb9a27e, roughness: 0.54, clearcoat: 0.14 });
const SHARED_ANTLER_BURR_MAT = new THREE.MeshPhysicalMaterial({ color: 0x6f5a42, roughness: 0.82 });
const SHARED_ANTLER_TIP_MAT = new THREE.MeshPhysicalMaterial({ color: 0xeadbc2, roughness: 0.32, clearcoat: 0.3 });
const SHARED_COLLAR_MAT = new THREE.MeshPhysicalMaterial({ color: 0xf4f4f0, roughness: 0.82 });
const SHARED_BIRD_LEG_MAT = new THREE.MeshPhysicalMaterial({ color: 0xc97b2b, roughness: 0.56 });
const SHARED_BILL_YELLOW_MAT = new THREE.MeshPhysicalMaterial({ color: 0xd9a72e, roughness: 0.36, clearcoat: 0.25 });
const SHARED_BILL_DARK_MAT = new THREE.MeshPhysicalMaterial({ color: 0x262422, roughness: 0.38, clearcoat: 0.2 });
const SHARED_GHOST_MAT = new THREE.MeshStandardMaterial({
  color: 0x334e5e,
  transparent: true,
  opacity: 0.22,
  roughness: 0.4,
  depthWrite: false,
});

ANIMAL_QUALITY_MATS.push(
  SHARED_HOOF_MAT,
  SHARED_ANTLER_MAT,
  SHARED_ANTLER_BURR_MAT,
  SHARED_ANTLER_TIP_MAT,
  SHARED_COLLAR_MAT,
  SHARED_BIRD_LEG_MAT,
  SHARED_BILL_YELLOW_MAT,
  SHARED_BILL_DARK_MAT
);

function getCachedFurMaterial(
  colorHex: THREE.ColorRepresentation,
  roughness: number,
  spottedTexture?: THREE.Texture
): THREE.MeshPhysicalMaterial {
  const key = `${colorHex}_${roughness.toFixed(2)}_${spottedTexture ? spottedTexture.uuid : 'plain'}`;
  const existing = FUR_MAT_CACHE.get(key);
  if (existing) return existing;

  const isLow = currentAnimalQuality === 'low';
  const sheenAmt =
    currentAnimalQuality === 'ultra' ? 0.44 : currentAnimalQuality === 'high' ? 0.3 : currentAnimalQuality === 'medium' ? 0.14 : 0;
  const sheenColor = new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.35);

  const mat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    map: spottedTexture,
    roughness,
    metalness: 0.02,
    sheen: sheenAmt,
    sheenRoughness: 0.72,
    sheenColor,
    flatShading: isLow,
  });
  FUR_MAT_CACHE.set(key, mat);
  ANIMAL_QUALITY_MATS.push(mat);
  return mat;
}

export function setAnimalMaterialsQuality(quality: 'low' | 'medium' | 'high' | 'ultra'): void {
  const prevLow = currentAnimalQuality === 'low';
  currentAnimalQuality = quality;
  const isLow = quality === 'low';
  const sheenAmt = quality === 'ultra' ? 0.44 : quality === 'high' ? 0.3 : quality === 'medium' ? 0.14 : 0;

  for (const mat of ANIMAL_QUALITY_MATS) {
    if (mat.flatShading !== isLow) {
      mat.flatShading = isLow;
      mat.needsUpdate = true;
    }
    if (FUR_MAT_CACHE.size > 0 && mat.sheen !== undefined && mat !== SHARED_HOOF_MAT && mat !== SHARED_ANTLER_MAT) {
      mat.sheen = sheenAmt;
    }
  }
  if (prevLow !== isLow) {
    SHARED_NOSE_MAT.clearcoat = isLow ? 0 : 0.78;
    SHARED_NOSE_MAT.flatShading = isLow;
    SHARED_NOSE_MAT.needsUpdate = true;
  }
}

const TORSO_GEO_CACHE = new Map<string, THREE.LatheGeometry>();

function seededRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildOrganicTorsoGeometry(radius: number, length: number): THREE.LatheGeometry {
  const key = `${radius.toFixed(3)}_${length.toFixed(3)}`;
  const cached = TORSO_GEO_CACHE.get(key);
  if (cached) return cached;

  const pts: THREE.Vector2[] = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = rear, 1 = front
    const z = (t - 0.5) * length;
    // Tapered ribcage & tucked waist profile
    const waist = 1 - 0.14 * Math.sin(t * Math.PI * 1.4);
    const ends = Math.sin(Math.pow(t, 0.85) * Math.PI);
    const r = Math.max(0.01, radius * ends * waist);
    pts.push(new THREE.Vector2(r, z));
  }
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.rotateX(Math.PI / 2);
  TORSO_GEO_CACHE.set(key, geo);
  return geo;
}

function buildTaperedAntlerBeam(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  tubularSegs = 12,
  radialSegs = 7
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ringStride = radialSegs + 1;
  const tmpPt = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, tmpPt);
    const radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.82));
    for (let j = 0; j < ringStride; j++) {
      const idx = i * ringStride + j;
      if (idx >= pos.count) break;
      const vx = pos.getX(idx) - tmpPt.x;
      const vy = pos.getY(idx) - tmpPt.y;
      const vz = pos.getZ(idx) - tmpPt.z;
      pos.setXYZ(idx, tmpPt.x + vx * radius, tmpPt.y + vy * radius, tmpPt.z + vz * radius);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function addAntlerTine(
  parent: THREE.Group,
  base: THREE.Vector3,
  mid: THREE.Vector3,
  tip: THREE.Vector3,
  rBase: number,
  rTip: number,
  antlerMat: THREE.Material
) {
  const mainLen = base.distanceTo(tip);
  const stalkPts = [base, mid, mid.clone().lerp(tip, 0.72)];
  const stalk = new THREE.Mesh(buildTaperedAntlerBeam(stalkPts, rBase, Math.max(rTip * 1.4, rBase * 0.42), 7, 6), antlerMat);
  parent.add(stalk);

  // Polished ivory tine tip cone seamlessly capping the end
  const tipStart = stalkPts[2];
  const dir = tip.clone().sub(tipStart);
  const tipLen = Math.max(0.025, dir.length() || mainLen * 0.28);
  const tipGeo = new THREE.ConeGeometry(Math.max(rTip * 1.4, rBase * 0.44), tipLen, 7);
  tipGeo.translate(0, tipLen * 0.5, 0);
  const tipMesh = new THREE.Mesh(tipGeo, SHARED_ANTLER_TIP_MAT);
  tipMesh.position.copy(tipStart);
  tipMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(tipMesh);
}

function buildAntlers(
  speciesId: SpeciesId,
  antlerMat: THREE.Material,
  scale: number,
  seed: number,
  sideSign: number
): THREE.Group {
  const g = new THREE.Group();
  const rnd = seededRand(seed + (sideSign > 0 ? 77 : 13));
  const s = sideSign;
  const spreadVar = 0.9 + rnd() * 0.22;

  // Pearled Coronet Burr Base
  const burr = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.024, 10), SHARED_ANTLER_BURR_MAT);
  burr.position.set(s * 0.018, 0.008, 0);
  burr.rotation.z = -s * 0.35;
  g.add(burr);

  if (speciesId === 'moose') {
    // Sweeping outward stem into sculpted concave bevelled palm shovel + 7 upward-swept ivory-tipped tines
    const stemPts = [
      new THREE.Vector3(s * 0.02, 0.01, 0),
      new THREE.Vector3(s * 0.14, 0.04, -0.02),
      new THREE.Vector3(s * 0.28, 0.09, -0.04),
    ];
    g.add(new THREE.Mesh(buildTaperedAntlerBeam(stemPts, 0.034, 0.028, 8, 8), antlerMat));

    const palmShape = new THREE.Shape();
    palmShape.moveTo(-0.18, -0.14);
    palmShape.quadraticCurveTo(-0.24, 0.02, -0.14, 0.18);
    palmShape.quadraticCurveTo(0.05, 0.24, 0.23, 0.14);
    palmShape.quadraticCurveTo(0.28, -0.04, 0.18, -0.18);
    palmShape.quadraticCurveTo(0.0, -0.22, -0.18, -0.14);
    const palmGeo = new THREE.ExtrudeGeometry(palmShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.018,
      bevelSegments: 2,
    });
    const palm = new THREE.Mesh(palmGeo, antlerMat);
    palm.rotation.set(-Math.PI / 2 + 0.32, s * 0.18, -s * 0.42);
    palm.position.set(s * 0.39, 0.14, -0.05);
    g.add(palm);

    // Brow tines jutting forward + 5 sweeping main palm points
    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.25, 0.08, 0.05),
      new THREE.Vector3(s * 0.31, 0.15, 0.18),
      new THREE.Vector3(s * 0.33, 0.26, 0.25),
      0.017,
      0.004,
      antlerMat
    );
    for (let t = 0; t < 6; t++) {
      const f = t / 5;
      const bx = s * (0.29 + Math.sin(f * Math.PI) * 0.24);
      const bz = -0.23 + f * 0.36;
      const by = 0.14 + f * 0.04;
      addAntlerTine(
        g,
        new THREE.Vector3(bx, by, bz),
        new THREE.Vector3(bx + s * 0.08, by + 0.11, bz - 0.01),
        new THREE.Vector3(bx + s * 0.05, by + 0.22 + rnd() * 0.07, bz + 0.03),
        0.018,
        0.004,
        antlerMat
      );
    }
  } else if (speciesId === 'fallow_deer') {
    // Graceful lyre curve leading into broad vertical bevelled palmate paddle with rear spellers
    const beamPts = [
      new THREE.Vector3(s * 0.02, 0.01, 0),
      new THREE.Vector3(s * 0.09 * spreadVar, 0.14, -0.07),
      new THREE.Vector3(s * 0.16 * spreadVar, 0.28, -0.14),
    ];
    g.add(new THREE.Mesh(buildTaperedAntlerBeam(beamPts, 0.022, 0.015, 10, 8), antlerMat));

    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.04, 0.06, 0.0),
      new THREE.Vector3(s * 0.06, 0.1, 0.09),
      new THREE.Vector3(s * 0.07, 0.17, 0.13),
      0.011,
      0.003,
      antlerMat
    );
    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.11 * spreadVar, 0.18, -0.08),
      new THREE.Vector3(s * 0.14 * spreadVar, 0.24, 0.01),
      new THREE.Vector3(s * 0.14 * spreadVar, 0.31, 0.06),
      0.011,
      0.003,
      antlerMat
    );

    const fShape = new THREE.Shape();
    fShape.moveTo(0, -0.11);
    fShape.quadraticCurveTo(-0.07, 0.02, -0.05, 0.15);
    fShape.quadraticCurveTo(0.02, 0.18, 0.08, 0.09);
    fShape.quadraticCurveTo(0.11, -0.04, 0.05, -0.12);
    fShape.closePath();
    const fPalm = new THREE.Mesh(
      new THREE.ExtrudeGeometry(fShape, { depth: 0.015, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008 }),
      antlerMat
    );
    fPalm.rotation.set(-0.22, s * 0.25, -s * 0.22);
    fPalm.position.set(s * 0.19 * spreadVar, 0.38, -0.18);
    g.add(fPalm);

    for (let i = 0; i < 4; i++) {
      const sy = 0.29 + i * 0.065;
      addAntlerTine(
        g,
        new THREE.Vector3(s * 0.19 * spreadVar, sy, -0.21),
        new THREE.Vector3(s * 0.21 * spreadVar, sy + 0.03, -0.26),
        new THREE.Vector3(s * 0.2 * spreadVar, sy + 0.075, -0.29),
        0.009,
        0.0025,
        antlerMat
      );
    }
  } else if (speciesId === 'reindeer') {
    // Sweeping C-shaped caribou beam + distinct forward brow shovel + high multi-point back crown
    const cPts = [
      new THREE.Vector3(s * 0.02, 0.01, 0),
      new THREE.Vector3(s * 0.11 * spreadVar, 0.16, -0.14),
      new THREE.Vector3(s * 0.19 * spreadVar, 0.36, -0.22),
      new THREE.Vector3(s * 0.22 * spreadVar, 0.52, -0.11),
      new THREE.Vector3(s * 0.2 * spreadVar, 0.62, 0.02),
    ];
    g.add(new THREE.Mesh(buildTaperedAntlerBeam(cPts, 0.024, 0.011, 14, 8), antlerMat));

    // Brow shovel over forehead
    const shShape = new THREE.Shape();
    shShape.moveTo(0, -0.02);
    shShape.lineTo(0.08, 0.09);
    shShape.lineTo(0.14, 0.04);
    shShape.lineTo(0.09, -0.07);
    shShape.closePath();
    const shovel = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shShape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.005 }),
      antlerMat
    );
    shovel.rotation.y = Math.PI / 2 - s * 0.18;
    shovel.position.set(s * 0.035, 0.09, 0.06);
    g.add(shovel);

    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.1 * spreadVar, 0.18, -0.12),
      new THREE.Vector3(s * 0.12, 0.24, 0.03),
      new THREE.Vector3(s * 0.11, 0.32, 0.13),
      0.012,
      0.003,
      antlerMat
    );
    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.19 * spreadVar, 0.38, -0.21),
      new THREE.Vector3(s * 0.21, 0.45, -0.3),
      new THREE.Vector3(s * 0.2, 0.54, -0.34),
      0.011,
      0.003,
      antlerMat
    );
    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.21 * spreadVar, 0.56, -0.04),
      new THREE.Vector3(s * 0.22, 0.65, -0.07),
      new THREE.Vector3(s * 0.21, 0.74, -0.03),
      0.01,
      0.003,
      antlerMat
    );
  } else if (speciesId === 'roe_deer' || speciesId === 'muntjac') {
    const beamPts = [
      new THREE.Vector3(s * 0.018, 0.01, 0),
      new THREE.Vector3(s * 0.038 * spreadVar, 0.11, -0.02),
      new THREE.Vector3(s * 0.048 * spreadVar, 0.22, -0.04),
    ];
    g.add(new THREE.Mesh(buildTaperedAntlerBeam(beamPts, 0.015, 0.005, 8, 7), antlerMat));
    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.036, 0.11, -0.015),
      new THREE.Vector3(s * 0.048, 0.15, 0.03),
      new THREE.Vector3(s * 0.045, 0.195, 0.06),
      0.009,
      0.0025,
      antlerMat
    );
    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.043, 0.15, -0.03),
      new THREE.Vector3(s * 0.052, 0.19, -0.07),
      new THREE.Vector3(s * 0.048, 0.235, -0.09),
      0.008,
      0.0025,
      antlerMat
    );
  } else {
    // Red Deer / Elk / Sika: Majestic 3D curved lyre beam + brow/bez/trez tines + royal crown cup
    const sw = speciesId === 'elk' ? 1.2 : 1.0;
    const mainPts = [
      new THREE.Vector3(s * 0.02, 0.01, 0),
      new THREE.Vector3(s * 0.11 * spreadVar * sw, 0.14, -0.11),
      new THREE.Vector3(s * 0.21 * spreadVar * sw, 0.31, -0.22),
      new THREE.Vector3(s * 0.25 * spreadVar * sw, 0.48, -0.27),
      new THREE.Vector3(s * 0.22 * spreadVar * sw, 0.62, -0.22),
    ];
    g.add(new THREE.Mesh(buildTaperedAntlerBeam(mainPts, 0.025, 0.011, 14, 8), antlerMat));

    // Brow tine
    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.04, 0.04, -0.02),
      new THREE.Vector3(s * 0.07, 0.09, 0.08),
      new THREE.Vector3(s * 0.06, 0.17, 0.15),
      0.013,
      0.003,
      antlerMat
    );
    // Bez tine
    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.09 * spreadVar, 0.12, -0.08),
      new THREE.Vector3(s * 0.12 * spreadVar, 0.2, 0.02),
      new THREE.Vector3(s * 0.11 * spreadVar, 0.29, 0.08),
      0.012,
      0.003,
      antlerMat
    );
    // Trez tine
    addAntlerTine(
      g,
      new THREE.Vector3(s * 0.18 * spreadVar * sw, 0.27, -0.19),
      new THREE.Vector3(s * 0.21 * spreadVar * sw, 0.37, -0.09),
      new THREE.Vector3(s * 0.2 * spreadVar * sw, 0.47, -0.02),
      0.012,
      0.003,
      antlerMat
    );
    // Royal crown tines (front-top + outer + back-top)
    addAntlerTine(
      g,
      mainPts[3],
      new THREE.Vector3(s * 0.27 * spreadVar * sw, 0.59, -0.18),
      new THREE.Vector3(s * 0.24 * spreadVar * sw, 0.72, -0.12),
      0.01,
      0.003,
      antlerMat
    );
    addAntlerTine(
      g,
      mainPts[3],
      new THREE.Vector3(s * 0.26 * spreadVar * sw, 0.58, -0.34),
      new THREE.Vector3(s * 0.23 * spreadVar * sw, 0.69, -0.39),
      0.01,
      0.003,
      antlerMat
    );
  }

  g.scale.setScalar(scale);
  return g;
}

export function buildArticulatedAnimal(
  speciesId: SpeciesId,
  gender: 'Male' | 'Female',
  fur: FurVariation,
  antlerSeed = 101,
  antlerScale = 1.0,
  spottedTexture?: THREE.Texture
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
  const wingL = new THREE.Group();
  const wingOuterL = new THREE.Group();
  const wingR = new THREE.Group();
  const wingOuterR = new THREE.Group();

  const hitMeshes: { mesh: THREE.Object3D; zone: AnatomicalZone }[] = [];
  const registerHit = (mesh: THREE.Object3D, zone: AnatomicalZone) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    hitMeshes.push({ mesh, zone });
    return mesh;
  };

  const usesSpots = (speciesId === 'fallow_deer' || speciesId === 'sika_deer') && fur.rarity === 'Common';
  const furPrimary = getCachedFurMaterial(fur.primaryHex, 0.82, usesSpots ? spottedTexture : undefined);
  const furSecondary = getCachedFurMaterial(fur.secondaryHex, 0.86);
  const furBelly = getCachedFurMaterial(fur.bellyHex, 0.88);
  const furAccent = getCachedFurMaterial(fur.accentHex || fur.secondaryHex, 0.8);
  const eyeMat = SHARED_EYE_MAT;
  const irisMat = getCachedFurMaterial(speciesId === 'grey_wolf' ? 0xd49b2a : 0x3b2818, 0.28);
  const noseMat = SHARED_NOSE_MAT;
  const hoofMat = SHARED_HOOF_MAT;
  const antlerMat = SHARED_ANTLER_MAT;

  const isBird = spec.category === 'bird';
  if (isBird) {
    const hipY = 0.36 * s;
    hips.position.set(0, hipY, 0);
    root.add(hips);
    hips.add(spine);
    spine.add(chest);

    const bodyLen = speciesId === 'pheasant' ? 0.54 : 0.44;
    const torso = registerHit(
      new THREE.Mesh(buildOrganicTorsoGeometry(0.22 * s, bodyLen * s * 1.9), furPrimary),
      'lungs'
    );
    torso.scale.set(0.92, 0.84, 1);
    chest.add(torso);

    const breast = registerHit(new THREE.Mesh(new THREE.SphereGeometry(0.18 * s, 12, 10), furAccent), 'heart');
    breast.position.set(0, -0.025 * s, 0.15 * s);
    breast.scale.set(0.84, 0.8, 0.9);
    chest.add(breast);

    // Speculum / wing-bar & back plumage
    const backMantle = new THREE.Mesh(new THREE.SphereGeometry(0.17 * s, 10, 8), furSecondary);
    backMantle.position.set(0, 0.08 * s, -0.04 * s);
    backMantle.scale.set(0.8, 0.45, 1.35);
    chest.add(backMantle);

    // Multi-segment tail feathers
    tail.position.set(0, 0.03 * s, -0.24 * s);
    const tailLen = speciesId === 'pheasant' ? 0.85 * s : 0.28 * s;
    const tailBase = registerHit(
      new THREE.Mesh(new THREE.ConeGeometry(0.085 * s, tailLen * 0.55, 7), furSecondary),
      'flesh'
    );
    tailBase.rotation.x = -Math.PI / 2 - 0.14;
    tailBase.position.z = -tailLen * 0.26;
    tailTip.position.set(0, 0.04 * s, -tailLen * 0.52);
    const tailEnd = new THREE.Mesh(new THREE.ConeGeometry(0.055 * s, tailLen * 0.5, 6), furPrimary);
    tailEnd.rotation.x = -Math.PI / 2 - 0.12;
    tailEnd.position.z = -tailLen * 0.22;
    tailTip.add(tailEnd);
    tail.add(tailBase, tailTip);
    hips.add(tail);

    // 2-Segment Articulated Neck -> Head + Jaw
    const neckLen = speciesId === 'canada_goose' ? 0.42 * s : 0.2 * s;
    neck.position.set(0, 0.08 * s, 0.21 * s);
    const neckL = registerHit(
      new THREE.Mesh(new THREE.CylinderGeometry(0.068 * s, 0.098 * s, neckLen * 0.55, 10), furSecondary),
      'neck'
    );
    neckL.position.set(0, neckLen * 0.25, 0.02 * s);
    neckL.rotation.x = 0.24;
    neckUpper.position.set(0, neckLen * 0.48, 0.05 * s);
    const neckU = registerHit(
      new THREE.Mesh(new THREE.CylinderGeometry(0.058 * s, 0.068 * s, neckLen * 0.55, 10), furSecondary),
      'neck'
    );
    neckU.position.set(0, neckLen * 0.25, 0.01 * s);
    neckUpper.add(neckU);
    neck.add(neckL, neckUpper);
    chest.add(neck);

    if (speciesId === 'mallard_duck' || speciesId === 'pheasant') {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.068 * s, 0.014 * s, 6, 14), SHARED_COLLAR_MAT);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, neckLen * 0.36, 0.01 * s);
      neckUpper.add(collar);
    }

    head.position.set(0, neckLen * 0.5, 0.02 * s);
    const headMesh = registerHit(new THREE.Mesh(UNIT_SPHERE_12, furSecondary), 'brain');
    headMesh.scale.set(0.088 * s, 0.092 * s, 0.12 * s);
    head.add(headMesh);

    if (speciesId === 'canada_goose') {
      const chin = new THREE.Mesh(UNIT_SPHERE_8, furAccent);
      chin.scale.set(0.062 * s, 0.026 * s, 0.048 * s);
      chin.position.set(0, -0.02 * s, 0.022 * s);
      head.add(chin);
    }

    const billMat = speciesId === 'mallard_duck' ? SHARED_BILL_YELLOW_MAT : SHARED_BILL_DARK_MAT;
    const isWaterfowl = speciesId === 'mallard_duck' || speciesId === 'canada_goose';
    const upperBill = new THREE.Mesh(isWaterfowl ? UNIT_SPHERE_12 : UNIT_CONE_8, billMat);
    if (isWaterfowl) {
      upperBill.scale.set(0.036 * s, 0.014 * s, 0.075 * s);
    } else {
      upperBill.scale.set(0.034 * s, 0.085 * s, 0.034 * s);
      upperBill.rotation.x = Math.PI / 2;
    }
    upperBill.position.set(0, -0.006 * s, 0.128 * s);
    jaw.position.set(0, -0.022 * s, 0.078 * s);
    const lowerBill = new THREE.Mesh(UNIT_SPHERE_8, billMat);
    lowerBill.scale.set(0.028 * s, 0.0075 * s, 0.056 * s);
    lowerBill.position.z = 0.044 * s;
    jaw.add(lowerBill);
    head.add(upperBill, jaw);

    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(UNIT_SPHERE_8, eyeMat);
      eye.scale.setScalar(0.018 * s);
      eye.position.set(side * 0.072 * s, 0.026 * s, 0.058 * s);
      head.add(eye);
    });
    neckUpper.add(head);

    // 2-Segment Articulated Sculpted Airfoil Feathered Wings (no boxy slabs!)
    const wingSpan = speciesId === 'canada_goose' ? 0.78 * s : 0.54 * s;
    const buildWing = (wg: THREE.Group, outerWg: THREE.Group, side: number) => {
      wg.position.set(side * 0.14 * s, 0.06 * s, 0.04 * s);
      const inner = registerHit(new THREE.Mesh(UNIT_SPHERE_12, furPrimary), 'flesh');
      inner.scale.set(wingSpan * 0.3, 0.022 * s, 0.125 * s);
      inner.position.set(side * wingSpan * 0.25, 0, -0.025 * s);
      inner.rotation.y = -side * 0.12;

      const secFeathers = new THREE.Mesh(UNIT_CONE_8, furSecondary);
      secFeathers.scale.set(0.11 * s, wingSpan * 0.52, 0.014 * s);
      secFeathers.rotation.z = side * Math.PI * 0.5;
      secFeathers.rotation.y = -side * 0.18;
      secFeathers.position.set(side * wingSpan * 0.24, -0.004 * s, -0.095 * s);

      outerWg.position.set(side * wingSpan * 0.5, 0, -0.03 * s);
      const outer = registerHit(new THREE.Mesh(UNIT_CONE_8, furSecondary), 'flesh');
      outer.scale.set(0.09 * s, wingSpan * 0.56, 0.012 * s);
      outer.rotation.z = side * Math.PI * 0.5;
      outer.rotation.y = -side * 0.26;
      outer.position.set(side * wingSpan * 0.25, -0.005 * s, -0.05 * s);
      outerWg.add(outer);
      wg.add(inner, secFeathers, outerWg);
      chest.add(wg);
    };
    buildWing(wingL, wingOuterL, -1);
    buildWing(wingR, wingOuterR, 1);

    // 3-Joint Bird Legs
    const legMat = SHARED_BIRD_LEG_MAT;
    const buildBirdLeg = (lg: THREE.Group, kn: THREE.Group, ak: THREE.Group, side: number) => {
      lg.position.set(side * 0.09 * s, -0.13 * s, -0.02 * s);
      const upper = new THREE.Mesh(UNIT_CYL_8, legMat);
      upper.scale.set(0.019 * s, 0.13 * s, 0.019 * s);
      upper.position.y = -0.06 * s;
      kn.position.y = -0.12 * s;
      const lower = new THREE.Mesh(UNIT_CYL_8, legMat);
      lower.scale.set(0.0125 * s, 0.11 * s, 0.0125 * s);
      lower.position.y = -0.055 * s;
      ak.position.y = -0.11 * s;
      const foot = new THREE.Mesh(UNIT_SPHERE_8, legMat);
      foot.scale.set(0.04 * s, 0.009 * s, 0.05 * s);
      foot.position.set(0, 0, 0.025 * s);
      ak.add(foot);
      kn.add(lower, ak);
      lg.add(upper, kn);
      hips.add(lg);
    };
    buildBirdLeg(legBL, kneeBL, ankleBL, -1);
    buildBirdLeg(legBR, kneeBR, ankleBR, 1);
  } else {
    // ================= SCULPTED MULTI-JOINT QUADRUPED ANATOMY =================
    const isDeer = spec.category === 'deer';
    const isRabbit = speciesId === 'rabbit' || speciesId === 'european_hare';
    const isBoar = speciesId === 'wild_boar';
    const isBadger = speciesId === 'european_badger';
    const isMarten = speciesId === 'pine_marten';

    const legUpperLen = isDeer ? 0.36 * s : isRabbit ? 0.2 * s : isBadger ? 0.16 * s : 0.26 * s;
    const legMidLen = isDeer ? 0.34 * s : isRabbit ? 0.2 * s : isBadger ? 0.14 * s : 0.22 * s;
    const legAnkleLen = isDeer ? 0.18 * s : isRabbit ? 0.12 * s : 0.08 * s;
    const hipY = (legUpperLen + legMidLen + legAnkleLen) * 0.92;
    const bodyLen = isMarten ? 1.2 * s : isBoar ? 1.0 * s : 1.08 * s;

    hips.position.set(0, hipY, -bodyLen * 0.32);
    root.add(hips);

    // Sculpted Haunches / Pelvis
    const pelvisMesh = registerHit(new THREE.Mesh(new THREE.SphereGeometry(0.24 * s, 16, 14), furPrimary), 'flesh');
    pelvisMesh.scale.set(0.95, 1.04, 1.32);
    hips.add(pelvisMesh);

    if (speciesId === 'roe_deer' || speciesId === 'red_deer' || speciesId === 'elk' || speciesId === 'rabbit') {
      const rump = new THREE.Mesh(new THREE.SphereGeometry(0.16 * s, 10, 8), furAccent);
      rump.position.set(0, 0.02 * s, -0.21 * s);
      hips.add(rump);
    }

    // Flexible Mid-Spine + Organic Tapered Barrel
    spine.position.set(0, 0.015 * s, bodyLen * 0.33);
    hips.add(spine);
    const midTorso = registerHit(
      new THREE.Mesh(buildOrganicTorsoGeometry(0.24 * s, bodyLen * 0.72), furPrimary),
      'liver'
    );
    midTorso.position.set(0, -0.01 * s, 0.02 * s);
    midTorso.scale.set(0.92, 1.02, 1);
    const bellyUnder = new THREE.Mesh(new THREE.SphereGeometry(0.2 * s, 12, 10), furBelly);
    bellyUnder.position.set(0, -0.08 * s, 0);
    bellyUnder.scale.set(0.86, 0.65, 1.65);
    spine.add(midTorso, bellyUnder);

    // Broad Ribcage / Chest + Muscular Shoulders
    chest.position.set(0, 0.025 * s, bodyLen * 0.33);
    spine.add(chest);
    const chestMesh = registerHit(
      new THREE.Mesh(new THREE.SphereGeometry(isBoar ? 0.3 * s : 0.275 * s, 16, 14), furPrimary),
      'lungs'
    );
    chestMesh.scale.set(0.94, isBoar ? 1.15 : 1.1, 1.38);
    const brisket = registerHit(new THREE.Mesh(new THREE.SphereGeometry(0.19 * s, 12, 10), furBelly), 'heart');
    brisket.position.set(0, -0.09 * s, 0.14 * s);
    chest.add(chestMesh, brisket);

    if (speciesId === 'moose' || speciesId === 'elk') {
      const hump = new THREE.Mesh(new THREE.SphereGeometry(0.23 * s, 12, 10), furSecondary);
      hump.position.set(0, 0.22 * s, 0.06 * s);
      hump.scale.set(0.76, 0.92, 1.15);
      chest.add(hump);
    }
    if (isBoar) {
      const ridge = new THREE.Mesh(UNIT_SPHERE_12, furSecondary);
      ridge.scale.set(0.042 * s, 0.075 * s, 0.42 * s);
      ridge.position.set(0, 0.27 * s, -0.16 * s);
      chest.add(ridge);
    }

    // 2-Segment Articulated Neck (Neck Base -> Neck Upper -> Head + Jaw)
    const neckLen = isDeer ? 0.48 * s : isBoar ? 0.2 * s : 0.28 * s;
    neck.position.set(0, 0.11 * s, 0.22 * s);
    chest.add(neck);
    const neckMat = speciesId === 'red_deer' || speciesId === 'elk' ? furSecondary : furPrimary;
    const neckLower = registerHit(
      new THREE.Mesh(new THREE.CylinderGeometry(0.135 * s, 0.195 * s, neckLen * 0.56, 12), neckMat),
      'neck'
    );
    neckLower.position.set(0, neckLen * 0.24, neckLen * 0.12);
    neckLower.rotation.x = isDeer ? 0.48 : 0.85;
    neck.add(neckLower);

    neckUpper.position.set(0, neckLen * (isDeer ? 0.44 : 0.26), neckLen * (isDeer ? 0.24 : 0.34));
    neck.add(neckUpper);
    const neckUpMesh = registerHit(
      new THREE.Mesh(new THREE.CylinderGeometry(0.105 * s, 0.135 * s, neckLen * 0.52, 12), neckMat),
      'neck'
    );
    neckUpMesh.position.set(0, neckLen * 0.22, neckLen * 0.08);
    neckUpMesh.rotation.x = isDeer ? 0.32 : 0.6;
    neckUpper.add(neckUpMesh);

    if (speciesId === 'moose') {
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.055 * s, 0.25 * s, 8), furSecondary);
      bell.position.set(0, -0.02 * s, 0.12 * s);
      bell.rotation.x = Math.PI;
      neckUpper.add(bell);
    }
    if (isMarten) {
      const bib = new THREE.Mesh(new THREE.SphereGeometry(0.12 * s, 10, 8), furAccent);
      bib.position.set(0, 0.02 * s, 0.15 * s);
      neck.add(bib);
    }

    head.position.set(0, neckLen * (isDeer ? 0.44 : 0.28), neckLen * (isDeer ? 0.18 : 0.26));
    neckUpper.add(head);

    const skull = registerHit(new THREE.Mesh(new THREE.SphereGeometry(0.15 * s, 14, 12), furPrimary), 'brain');
    skull.scale.set(0.84, 0.88, 1.24);
    head.add(skull);

    // Subtle brow & cheek fullness for distinct silhouette (canids get cheek ruffs, deer get sleek nasal bridge)
    if (speciesId === 'grey_wolf' || speciesId === 'red_fox' || speciesId === 'arctic_fox') {
      [-1, 1].forEach((side) => {
        const ruff = new THREE.Mesh(UNIT_SPHERE_8, furBelly);
        ruff.scale.set(0.065 * s, 0.058 * s, 0.08 * s);
        ruff.position.set(side * 0.085 * s, -0.025 * s, 0.02 * s);
        head.add(ruff);
      });
    } else if (isDeer) {
      const nasal = new THREE.Mesh(UNIT_SPHERE_8, furSecondary);
      nasal.scale.set(0.044 * s, 0.042 * s, 0.12 * s);
      nasal.position.set(0, 0.026 * s, 0.14 * s);
      head.add(nasal);
    }

    // Sculpted Upper Snout + Articulated Lower Jaw
    const muzzleLen = isBoar ? 0.24 * s : isDeer ? 0.23 * s : 0.165 * s;
    const muzzle = new THREE.Mesh(
      new THREE.CylinderGeometry(isBoar ? 0.062 * s : 0.042 * s, 0.095 * s, muzzleLen, 12),
      isBadger ? furAccent : furPrimary
    );
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, -0.014 * s, 0.155 * s);
    head.add(muzzle);

    jaw.position.set(0, -0.046 * s, 0.06 * s);
    const jawMesh = new THREE.Mesh(UNIT_SPHERE_8, furBelly);
    jawMesh.scale.set(0.042 * s, 0.022 * s, muzzleLen * 0.48);
    jawMesh.position.z = muzzleLen * 0.44;
    jaw.add(jawMesh);
    head.add(jaw);

    if (isBadger) {
      [-1, 1].forEach((side) => {
        const stripe = new THREE.Mesh(UNIT_SPHERE_8, furSecondary);
        stripe.scale.set(0.022 * s, 0.03 * s, 0.13 * s);
        stripe.position.set(side * 0.068 * s, 0.02 * s, 0.11 * s);
        head.add(stripe);
      });
    }

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035 * s, 8, 8), noseMat);
    nose.position.set(0, -0.01 * s, 0.15 * s + muzzleLen * 0.5);
    head.add(nose);

    if (spec.hasTusks && gender === 'Male') {
      [-1, 1].forEach((side) => {
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.016 * s, 0.105 * s, 7), antlerMat);
        tusk.position.set(side * 0.065 * s, -0.02 * s, 0.22 * s);
        tusk.rotation.set(0.55, 0, -side * 0.45);
        head.add(tusk);
      });
    }

    // Expressive Eyes with Iris Ring
    [-1, 1].forEach((side) => {
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.026 * s, 8, 8), irisMat);
      iris.position.set(side * 0.092 * s, 0.035 * s, 0.08 * s);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.016 * s, 8, 8), eyeMat);
      pupil.position.set(side * 0.102 * s, 0.036 * s, 0.084 * s);
      head.add(iris, pupil);
    });

    // Articulated Ears
    const earH = isRabbit ? 0.25 * s : isDeer ? 0.15 * s : 0.095 * s;
    const earW = isRabbit ? 0.038 * s : 0.046 * s;
    const buildEar = (eg: THREE.Group, side: number) => {
      eg.position.set(side * 0.09 * s, 0.1 * s, -0.03 * s);
      const earMesh = new THREE.Mesh(new THREE.ConeGeometry(earW, earH, 7), furPrimary);
      earMesh.position.y = earH * 0.5;
      earMesh.scale.set(0.52, 1, 1.15);
      const earInner = new THREE.Mesh(new THREE.ConeGeometry(earW * 0.55, earH * 0.72, 6), furBelly);
      earInner.position.set(0, earH * 0.46, 0.01 * s);
      eg.rotation.z = -side * (isRabbit ? 0.18 : 0.45);
      eg.rotation.x = isRabbit ? -0.25 : 0.15;
      eg.add(earMesh, earInner);
      head.add(eg);
    };
    buildEar(earL, -1);
    buildEar(earR, 1);

    if (spec.hasAntlers && (gender === 'Male' || speciesId === 'reindeer')) {
      const aScale = s * (gender === 'Male' ? antlerScale : antlerScale * 0.55);
      const leftAntler = buildAntlers(speciesId, antlerMat, aScale, antlerSeed, -1);
      const rightAntler = buildAntlers(speciesId, antlerMat, aScale, antlerSeed, 1);
      leftAntler.position.set(-0.04 * s, 0.11 * s, -0.01 * s);
      rightAntler.position.set(0.04 * s, 0.11 * s, -0.01 * s);
      head.add(leftAntler, rightAntler);
    }

    // 2-Segment Articulated Tail
    tail.position.set(0, 0.06 * s, -0.26 * s);
    hips.add(tail);
    const tailLen =
      speciesId === 'red_fox' || speciesId === 'arctic_fox' || speciesId === 'pine_marten'
        ? 0.46 * s
        : speciesId === 'grey_wolf'
        ? 0.38 * s
        : 0.13 * s;
    const tailRadius = speciesId === 'red_fox' || speciesId === 'arctic_fox' ? 0.075 * s : 0.038 * s;
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(tailRadius * 0.7, tailRadius, tailLen * 0.55, 8), furPrimary);
    tBase.rotation.x = Math.PI / 2 + 0.35;
    tBase.position.set(0, -tailLen * 0.09, -tailLen * 0.24);
    tailTip.position.set(0, -tailLen * 0.18, -tailLen * 0.48);
    const tEnd = new THREE.Mesh(
      new THREE.CylinderGeometry(tailRadius * 0.4, tailRadius * 0.75, tailLen * 0.5, 8),
      speciesId === 'red_fox' ? furAccent : furSecondary
    );
    tEnd.rotation.x = Math.PI / 2 + 0.2;
    tEnd.position.set(0, -tailLen * 0.05, -tailLen * 0.24);
    tailTip.add(tEnd);
    tail.add(tBase, tailTip);

    // 3-Joint Articulated Legs (Hip/Shoulder -> Rounded Knee/Hock Joint -> Ankle -> Hoof/Paw)
    const buildQuadLeg = (
      hipGroup: THREE.Group,
      kneeGroup: THREE.Group,
      ankleGroup: THREE.Group,
      parent: THREE.Group,
      x: number,
      z: number,
      isHind: boolean
    ) => {
      hipGroup.position.set(x, -0.04 * s, z);
      const shoulderBall = new THREE.Mesh(UNIT_SPHERE_8, furPrimary);
      shoulderBall.scale.set(isHind ? 0.092 * s : 0.08 * s, 0.095 * s, isHind ? 0.11 * s : 0.088 * s);
      const thigh = registerHit(
        new THREE.Mesh(
          new THREE.CylinderGeometry(isHind ? 0.092 * s : 0.08 * s, 0.052 * s, legUpperLen, 10),
          furPrimary
        ),
        'limb'
      );
      thigh.position.y = -legUpperLen * 0.5;
      kneeGroup.position.y = -legUpperLen;
      const kneeJoint = new THREE.Mesh(UNIT_SPHERE_8, furSecondary);
      kneeJoint.scale.set(0.048 * s, 0.05 * s, 0.054 * s);
      const shin = registerHit(
        new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.034 * s, legMidLen, 9), furSecondary),
        'limb'
      );
      shin.position.y = -legMidLen * 0.5;
      ankleGroup.position.y = -legMidLen;
      const ankleJoint = new THREE.Mesh(UNIT_SPHERE_8, furSecondary);
      ankleJoint.scale.set(0.033 * s, 0.035 * s, 0.038 * s);
      const pastern = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032 * s, 0.028 * s, legAnkleLen, 8),
        furSecondary
      );
      pastern.position.y = -legAnkleLen * 0.5;
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.036 * s, 0.044 * s, 0.05 * s, 8), hoofMat);
      hoof.position.y = -legAnkleLen;
      ankleGroup.add(ankleJoint, pastern, hoof);
      kneeGroup.add(kneeJoint, shin, ankleGroup);
      hipGroup.add(shoulderBall, thigh, kneeGroup);
      parent.add(hipGroup);
    };

    const legX = isBoar ? 0.175 * s : 0.135 * s;
    buildQuadLeg(legFL, kneeFL, ankleFL, chest, -legX, 0.09 * s, false);
    buildQuadLeg(legFR, kneeFR, ankleFR, chest, legX, 0.09 * s, false);
    buildQuadLeg(legBL, kneeBL, ankleBL, hips, -legX, -0.02 * s, true);
    buildQuadLeg(legBR, kneeBR, ankleBR, hips, legX, -0.02 * s, true);
  }

  // ================= TRUE ANATOMICAL X-RAY ORGANS (Parented directly to Skeleton Bones!) =================
  const organMatBrain = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.92, depthTest: false });
  const organMatHeart = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.95, depthTest: false });
  const organMatLung = new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.72, depthTest: false });
  const organMatLiver = new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.78, depthTest: false });
  const organMatSpine = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88, depthTest: false });
  const organMatRibs = new THREE.MeshBasicMaterial({ color: 0x94a3b8, wireframe: true, transparent: true, opacity: 0.5, depthTest: false });

  const xBrain = new THREE.Mesh(new THREE.SphereGeometry(0.075 * s, 12, 10), organMatBrain.clone());
  head.add(xBrain);

  const xHeart = new THREE.Mesh(new THREE.SphereGeometry(0.088 * s, 12, 10), organMatHeart.clone());
  xHeart.position.set(0, -0.055 * s, 0.09 * s);
  xHeart.scale.set(0.85, 1.15, 0.9);
  chest.add(xHeart);

  const xLungL = new THREE.Mesh(new THREE.SphereGeometry(0.125 * s, 12, 10), organMatLung.clone());
  xLungL.position.set(-0.075 * s, 0.025 * s, 0.02 * s);
  xLungL.scale.set(0.75, 0.95, 1.45);
  const xLungR = xLungL.clone();
  xLungR.position.x = 0.075 * s;
  chest.add(xLungL, xLungR);

  const xRibcage = new THREE.Mesh(new THREE.SphereGeometry(0.245 * s, 10, 8), organMatRibs);
  xRibcage.scale.set(0.88, 1.0, 1.32);
  chest.add(xRibcage);

  const xLiver = new THREE.Mesh(new THREE.SphereGeometry(0.115 * s, 12, 10), organMatLiver.clone());
  xLiver.position.set(0.03 * s, -0.02 * s, 0.05 * s);
  xLiver.scale.set(1.0, 0.8, 1.2);
  const xSpine = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.03 * s, 0.85 * s, 8), organMatSpine.clone());
  xSpine.rotation.x = Math.PI / 2;
  xSpine.position.set(0, 0.13 * s, 0);
  spine.add(xLiver, xSpine);

  const organZoneList: { mesh: THREE.Mesh; zone: AnatomicalZone }[] = [
    { mesh: xBrain, zone: 'brain' },
    { mesh: xHeart, zone: 'heart' },
    { mesh: xLungL, zone: 'lungs' },
    { mesh: xLungR, zone: 'lungs' },
    { mesh: xLiver, zone: 'liver' },
    { mesh: xSpine, zone: 'spine' },
    { mesh: xRibcage, zone: 'flesh' },
  ];
  const xrayMeshes: THREE.Mesh[] = organZoneList.map((o) => o.mesh);
  xrayMeshes.forEach((m) => {
    m.visible = false;
    m.renderOrder = 50;
  });

  const allBodyMeshes: { mesh: THREE.Mesh; origMat: THREE.Material | THREE.Material[] }[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && !xrayMeshes.includes(obj as THREE.Mesh)) {
      allBodyMeshes.push({ mesh: obj as THREE.Mesh, origMat: (obj as THREE.Mesh).material });
    }
  });
  const ghostMat = SHARED_GHOST_MAT;

  let lastCastShadow = true;
  const setCastShadow = (cast: boolean) => {
    if (lastCastShadow === cast) return;
    lastCastShadow = cast;
    for (let i = 0; i < allBodyMeshes.length; i++) {
      allBodyMeshes[i].mesh.castShadow = cast;
    }
  };

  const setXrayMode = (enabled: boolean, hitZones: AnatomicalZone[] = []) => {
    organZoneList.forEach(({ mesh, zone }) => {
      mesh.visible = enabled;
      if (enabled && zone !== 'flesh') {
        const mat = mesh.material as THREE.MeshBasicMaterial;
        const wasHit = hitZones.includes(zone);
        mat.opacity = wasHit ? 1.0 : 0.65;
        if (wasHit) mat.color.setHex(0xff3b30);
      }
    });
    allBodyMeshes.forEach(({ mesh, origMat }) => {
      mesh.material = enabled ? ghostMat : origMat;
    });
  };

  const applyAnimation = (
    state: AnimalBehaviorState,
    phase: number,
    dt: number,
    headLookYaw: number,
    headLookPitch: number,
    isWounded = false
  ) => {
    const damp = 1 - Math.exp(-11 * dt);
    if (isBird) {
      let targetNeckPitch = headLookPitch;
      let wingFlap = 0;
      let wingOuterFlap = 0;
      let legWalk = 0;

      if (state === 'fly') {
        wingFlap = Math.sin(phase * 14) * 0.85;
        wingOuterFlap = Math.sin(phase * 14 - 0.65) * 0.55;
        targetNeckPitch = -0.35;
      } else if (state === 'swim') {
        chest.position.y = Math.sin(phase * 2.2) * 0.015;
      } else if (state === 'walk' || state === 'run' || state === 'flee') {
        legWalk = Math.sin(phase * 7.5) * 0.48;
      } else if (state === 'eat' || state === 'drink') {
        targetNeckPitch = 0.95 + Math.sin(phase * 4) * 0.22;
      }

      wingL.rotation.z = THREE.MathUtils.lerp(wingL.rotation.z, wingFlap, damp);
      wingR.rotation.z = THREE.MathUtils.lerp(wingR.rotation.z, -wingFlap, damp);
      wingOuterL.rotation.z = THREE.MathUtils.lerp(wingOuterL.rotation.z, wingOuterFlap, damp);
      wingOuterR.rotation.z = THREE.MathUtils.lerp(wingOuterR.rotation.z, -wingOuterFlap, damp);
      legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, legWalk, damp);
      legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, -legWalk, damp);
      neck.rotation.x = THREE.MathUtils.lerp(neck.rotation.x, targetNeckPitch, damp);
      neck.rotation.y = THREE.MathUtils.lerp(neck.rotation.y, headLookYaw, damp);
      tail.rotation.x = Math.sin(phase * 2.5) * 0.08;
      return;
    }

    // Natural athletic resting angulation so quadruped legs never appear stiff like vertical twigs
    let fl = -0.09, fr = -0.09, bl = -0.22, br = -0.22;
    let kfl = 0.16, kfr = 0.16, kbl = 0.44, kbr = 0.44;
    let afl = -0.07, afr = -0.07, abl = -0.24, abr = -0.24;
    let neckPitch = headLookPitch;
    let neckUpPitch = 0;
    let spineFlex = 0;
    let bodyDrop = 0;
    let jawOpen = 0;
    let earTwitch = Math.sin(phase * 0.85) * 0.1;

    if (state === 'walk' || state === 'investigate') {
      const w = phase * (isWounded ? 3.2 : 4.8);
      const limp = isWounded ? 0.62 : 1.0;
      const liftFL = Math.pow(Math.max(0, -Math.cos(w)), 0.72);
      const liftFR = Math.pow(Math.max(0, -Math.cos(w + Math.PI)), 0.72);
      const liftBL = Math.pow(Math.max(0, Math.cos(w + 0.45)), 0.72);
      const liftBR = Math.pow(Math.max(0, -Math.cos(w + 0.45)), 0.72);

      fl = -0.08 + Math.sin(w) * 0.46 * limp;
      fr = -0.08 + Math.sin(w + Math.PI) * 0.46;
      bl = -0.2 + Math.sin(w + Math.PI + 0.45) * 0.48 * limp;
      br = -0.2 + Math.sin(w + 0.45) * 0.48;

      kfl = 0.14 + liftFL * 0.96 * limp;
      kfr = 0.14 + liftFR * 0.96;
      kbl = 0.34 + liftBL * 0.82 * limp;
      kbr = 0.34 + liftBR * 0.82;

      afl = -0.06 + liftFL * 0.34 * limp;
      afr = -0.06 + liftFR * 0.34;
      abl = -0.22 - liftBL * 0.56 * limp;
      abr = -0.22 - liftBR * 0.56;

      spineFlex = Math.sin(w) * 0.06 + (isWounded ? Math.sin(w) * 0.08 : 0);
      bodyDrop = -Math.abs(Math.sin(w)) * 0.014 * s;
      neckPitch += Math.sin(w) * 0.06;
    } else if (state === 'run' || state === 'flee') {
      const g = phase * (isWounded ? 7.2 : 10.2);
      const limp = isWounded ? 0.65 : 1.0;
      const liftFL = Math.pow(Math.max(0, -Math.cos(g)), 0.68);
      const liftFR = Math.pow(Math.max(0, -Math.cos(g + 0.42)), 0.68);
      const liftBL = Math.pow(Math.max(0, -Math.cos(g + Math.PI * 0.92)), 0.68);
      const liftBR = Math.pow(Math.max(0, -Math.cos(g + Math.PI * 0.92 + 0.38)), 0.68);

      fl = -0.14 + Math.sin(g) * 0.86 * limp;
      fr = -0.14 + Math.sin(g + 0.42) * 0.86;
      bl = -0.24 + Math.sin(g + Math.PI * 0.92) * 0.9 * limp;
      br = -0.24 + Math.sin(g + Math.PI * 0.92 + 0.38) * 0.9;

      kfl = 0.18 + liftFL * 1.32 * limp;
      kfr = 0.18 + liftFR * 1.32;
      kbl = 0.24 + liftBL * 1.12 * limp;
      kbr = 0.24 + liftBR * 1.12;

      afl = -0.08 + liftFL * 0.46 * limp;
      afr = -0.08 + liftFR * 0.46;
      abl = -0.18 - liftBL * 0.72 * limp;
      abr = -0.18 - liftBR * 0.72;

      spineFlex = Math.sin(g) * 0.2;
      bodyDrop = Math.sin(g * 2) * 0.048 * s;
      jawOpen = isWounded ? 0.18 : 0.08;
    } else if (state === 'eat' || state === 'drink') {
      neckPitch = 0.82 + Math.sin(phase * 3.5) * 0.1;
      neckUpPitch = 0.35 + Math.cos(phase * 3.5) * 0.08;
      jawOpen = Math.max(0, Math.sin(phase * 5.2)) * 0.12;
    } else if (state === 'groom') {
      neckPitch = 0.45;
      headLookYaw = 0.8 + Math.sin(phase * 5) * 0.16;
    } else if (state === 'sleep') {
      bodyDrop = -0.38 * s;
      fl = -1.1; fr = -1.1; bl = 1.1; br = 1.1;
      kfl = 2.0; kfr = 2.0; kbl = -1.9; kbr = -1.9;
      neckPitch = 0.65;
      neckUpPitch = 0.25;
    } else if (state === 'alert') {
      neckPitch = -0.15;
      neckUpPitch = -0.08;
      earTwitch = 0.24;
    } else {
      chest.scale.y = 1 + Math.sin(phase * 1.9) * 0.022;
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
    tail.rotation.y = Math.sin(phase * 2.2) * 0.16;
    tailTip.rotation.y = Math.sin(phase * 2.2 - 0.6) * 0.22;
    earL.rotation.x = earTwitch;
    earR.rotation.x = -earTwitch * 0.5;
    if (hips.userData.baseY === undefined) hips.userData.baseY = hips.position.y;
    hips.position.y = (hips.userData.baseY as number) + bodyDrop;
  };

  const applyTaxidermyPose = (pose: TaxidermyPose, headOnly = false) => {
    if (headOnly) {
      hips.position.set(0, -0.15 * s, -0.25 * s);
      legFL.visible = false;
      legFR.visible = false;
      legBL.visible = false;
      legBR.visible = false;
      tail.visible = false;
      spine.visible = false;
      const chestChildren = [...chest.children];
      chestChildren.forEach((c) => {
        if (c !== neck) c.visible = false;
      });
      neck.position.set(0, 0, 0);
      neck.rotation.set(0.08, 0.15, 0);
      head.rotation.set(-0.1, 0.1, 0);
      return;
    }

    if (pose === 'walking') {
      applyAnimation('walk', 0.85, 1, 0.15, 0);
    } else if (pose === 'grazing') {
      applyAnimation('eat', 0.2, 1, -0.1, 0);
    } else if (pose === 'rearing' && !isBird) {
      hips.rotation.x = -0.55;
      legFL.rotation.x = -0.7;
      legFR.rotation.x = -0.9;
      kneeFL.rotation.x = 1.2;
      kneeFR.rotation.x = 1.1;
      neck.rotation.x = 0.25;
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
