import * as THREE from 'three';
import { audioEngine } from './audio';
import { TRAINING_GROUND_Y, TRAINING_SPAWN, WATER_LEVEL } from './terrain';
import { ProceduralTexturePack } from './textures';

export interface TrainingStats {
  rangeHits: number;
  bullseyes: number;
  claysLaunched: number;
  claysHit: number;
  clayStreak: number;
  autoTrap: boolean;
  lastHitLabel: string | null;
}

export interface TrainingInteractTarget {
  type: 'clay_launch' | 'clay_double' | 'clay_auto' | 'shop';
  label: string;
  position: THREE.Vector3;
}

interface RangeTarget {
  id: string;
  label: string;
  distanceM: number;
  pivot: THREE.Group;
  innerMesh: THREE.Mesh;
  outerMesh: THREE.Mesh;
  baseX: number;
  swingVel: number;
  swingAngle: number;
  flashTimer: number;
  moving?: { amp: number; speed: number; phase: number };
}

interface ClayPigeon {
  mesh: THREE.Mesh;
  hitProxy: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  alive: boolean;
  age: number;
}

interface ClayShard {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

export interface TrainingRangeHandles {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  colliders: { minX: number; maxX: number; minZ: number; maxZ: number }[];
  floors: { minX: number; maxX: number; minZ: number; maxZ: number; y: number }[];
  interactTargets: TrainingInteractTarget[];
  skeetPadPos: THREE.Vector3;
  launchClay: (doublePair?: boolean) => void;
  toggleAutoTrap: () => boolean;
  handleShotRay: (
    raycaster: THREE.Raycaster,
    isPelletShot: boolean
  ) => { hit: boolean; label: string; bullseye: boolean; isClay: boolean } | null;
  update: (dt: number, active: boolean) => void;
  getStats: () => TrainingStats;
  resetStats: () => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

function makeRangeSignTexture(text: string, accentHex = '#d97706'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#18201a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRangeBoardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b261f';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#c89b54';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 240);
  ctx.fillStyle = '#f5c16c';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PINECREST MARKSMANSHIP RANGE', 256, 44);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '18px monospace';
  ctx.textAlign = 'left';
  const lines = [
    '• RIFLE LANES: 50m / 100m / 150m / 200m / 250m',
    '• UNLIMITED PRACTICE AMMO ON ISLAND',
    '• SKEET ARENA: [G] Single  |  [Shift+G] Double',
    '• AIM FOR CHEST VITALS ON BROADSIDES',
    '• WATCH ORANGE WIND FLAGS DOWNRANGE',
  ];
  lines.forEach((ln, idx) => ctx.fillText(ln, 38, 92 + idx * 30));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a stylized extruded 3D deer silhouette plate facing +Z (toward the south firing line).
 */
function buildDeerSilhouetteGeometry(scale = 1.0): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Standing broadside stag silhouette (in meters before scaling)
  shape.moveTo(-0.56, 0.0); // hind hoof
  shape.lineTo(-0.46, 0.0);
  shape.lineTo(-0.4, 0.44); // hind leg
  shape.lineTo(-0.46, 0.68); // rump
  shape.lineTo(-0.52, 0.88); // tail base
  shape.lineTo(-0.42, 0.96); // back hip
  shape.lineTo(0.18, 0.98); // back/withers
  shape.lineTo(0.42, 1.38); // neck front-back
  shape.lineTo(0.48, 1.46); // ear
  shape.lineTo(0.54, 1.36); // brow
  shape.lineTo(0.76, 1.24); // muzzle tip
  shape.lineTo(0.74, 1.16); // lower jaw
  shape.lineTo(0.56, 1.15); // throat
  shape.lineTo(0.42, 0.82); // chest brisket
  shape.lineTo(0.42, 0.0); // front leg front
  shape.lineTo(0.32, 0.0);
  shape.lineTo(0.28, 0.56); // front leg back
  shape.lineTo(-0.24, 0.58); // belly
  shape.lineTo(-0.32, 0.0); // inner hind leg
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -0.0275);
  geo.scale(scale, scale, 1);
  return geo;
}

export function buildTrainingRange(textures: ProceduralTexturePack): TrainingRangeHandles {
  const group = new THREE.Group();
  const baseY = TRAINING_GROUND_Y;

  // Firing line anchor centered around x = 594, z = 815 (player faces North -Z across 50m..250m lanes)
  const lineZ = 814;

  const timberMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x9b6b45,
    roughness: 0.85,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x243027, roughness: 0.72, metalness: 0.18 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x767a78, roughness: 0.92 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.45, metalness: 0.75 });
  const whitePaintMat = new THREE.MeshStandardMaterial({ color: 0xebeae4, roughness: 0.5 });
  const deerBodyMat = new THREE.MeshStandardMaterial({ color: 0x8b623f, roughness: 0.72 });
  const vitalRingMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.42 });
  const heartBullMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.36 });
  const redBullMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.45 });
  const orangeClayMat = new THREE.MeshStandardMaterial({
    color: 0xff621a,
    emissive: 0x451200,
    roughness: 0.38,
  });
  const trapHouseMat = new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.85 });
  const antlerMat = new THREE.MeshStandardMaterial({ color: 0xd4c8ae, roughness: 0.65 });
  const emeraldBtnMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x064e3b,
    roughness: 0.35,
  });
  const skyBtnMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    roughness: 0.35,
  });

  const colliders: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  const floors: { minX: number; maxX: number; minZ: number; maxZ: number; y: number }[] = [];
  const interactTargets: TrainingInteractTarget[] = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.terrainRock,
    color: 0x7c7870,
    roughness: 0.92,
  });
  const trimWoodMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x5c3c24,
    roughness: 0.86,
  });
  const matRubberMat = new THREE.MeshStandardMaterial({ color: 0x202524, roughness: 0.9 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a442, roughness: 0.35, metalness: 0.82 });
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0x2e5832, roughness: 0.86 });
  const clayRimMat = new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.5 });
  const signTextures: THREE.CanvasTexture[] = [];
  const extraDisposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [
    stoneMat,
    trimWoodMat,
    matRubberMat,
    brassMat,
    shrubMat,
    clayRimMat,
  ];
  const windFlags: THREE.Mesh[] = [];

  // 1. Grand Stone-Skirted Concrete & Timber Firing Line Pavilion (x: 564..624, z: 810.5..819.5)
  const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(60, 0.24, 9.0), concreteMat);
  floorDeck.position.set(594, baseY + 0.1, 815.0);
  floorDeck.receiveShadow = true;
  group.add(floorDeck);
  const plinthSkirt = new THREE.Mesh(new THREE.BoxGeometry(60.5, 0.34, 9.5), stoneMat);
  plinthSkirt.position.set(594, baseY - 0.08, 815.0);
  plinthSkirt.receiveShadow = true;
  group.add(plinthSkirt);
  floors.push({
    minX: 564,
    maxX: 624,
    minZ: 810.5,
    maxZ: 819.5,
    y: baseY + 0.22,
  });

  // Pitched dark-slate roof with ridge cap & front/back timber fascia
  const roof = new THREE.Mesh(new THREE.BoxGeometry(61.8, 0.24, 10.2), roofMat);
  roof.position.set(594, baseY + 3.55, 815.0);
  roof.rotation.x = 0.08;
  roof.castShadow = true;
  const fasciaFront = new THREE.Mesh(new THREE.BoxGeometry(62.0, 0.28, 0.16), trimWoodMat);
  fasciaFront.position.set(594, baseY + 3.16, 810.0);
  const fasciaBack = new THREE.Mesh(new THREE.BoxGeometry(62.0, 0.28, 0.16), trimWoodMat);
  fasciaBack.position.set(594, baseY + 3.92, 820.0);
  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(62.1, 0.14, 0.45), steelMat);
  ridgeCap.position.set(594, baseY + 3.68, 815.0);
  group.add(roof, fasciaFront, fasciaBack, ridgeCap);

  // Rear half-height timber windbreak wainscoting wall (open walkway on center/east for entrance)
  const wainscotW = new THREE.Mesh(new THREE.BoxGeometry(27.0, 1.15, 0.2), trimWoodMat);
  wainscotW.position.set(578.5, baseY + 0.78, 819.1);
  const wainscotCapW = new THREE.Mesh(new THREE.BoxGeometry(27.3, 0.1, 0.3), timberMat);
  wainscotCapW.position.set(578.5, baseY + 1.38, 819.1);
  group.add(wainscotW, wainscotCapW);

  // Framed Range Rules & Distance Board on rear wainscoting
  const boardTex = makeRangeBoardTexture();
  extraDisposables.push(boardTex);
  const rulesBoard = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.6, 0.08),
    new THREE.MeshBasicMaterial({ map: boardTex })
  );
  rulesBoard.position.set(578.5, baseY + 2.25, 819.0);
  const rulesFrame = new THREE.Mesh(new THREE.BoxGeometry(3.38, 1.78, 0.06), trimWoodMat);
  rulesFrame.position.set(578.5, baseY + 2.25, 819.05);
  group.add(rulesBoard, rulesFrame);

  for (let px = 566; px <= 622; px += 9.3) {
    // Stone pier bases under timber columns
    const pierF = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.55, 0.46), stoneMat);
    pierF.position.set(px, baseY + 0.48, 811.1);
    const pierB = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.55, 0.46), stoneMat);
    pierB.position.set(px, baseY + 0.48, 818.9);
    const postF = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.05, 0.24), timberMat);
    postF.position.set(px, baseY + 2.02, 811.1);
    postF.castShadow = true;
    const postB = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.35, 0.24), timberMat);
    postB.position.set(px, baseY + 2.18, 818.9);
    // Exposed roof truss beam linking front & back posts + diagonal knee braces
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 9.6), trimWoodMat);
    rafter.position.set(px, baseY + 3.3, 815.0);
    rafter.rotation.x = 0.08;
    const braceF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.45), trimWoodMat);
    braceF.position.set(px, baseY + 2.88, 811.55);
    braceF.rotation.x = -0.78;
    const braceB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.45), trimWoodMat);
    braceB.position.set(px, baseY + 3.22, 818.35);
    braceB.rotation.x = 0.78;
    group.add(pierF, pierB, postF, postB, rafter, braceF, braceB);
  }

  // Warm hanging pavilion dome lanterns along firing line
  const lanternBulbMat = new THREE.MeshBasicMaterial({ color: 0xffd584 });
  for (const lx of [569, 581, 593, 606, 618]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.52, 6), steelMat);
    cord.position.set(lx, baseY + 3.24, 814.4);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 10), steelMat);
    cap.position.set(lx, baseY + 2.98, 814.4);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), lanternBulbMat);
    globe.position.set(lx, baseY + 2.85, 814.4);
    group.add(cord, cap, globe);
  }

  // Pro Shooting Bays (z = 812.6, firing North -Z): benches, rubber mats, sandbags, brass buckets & spotting scopes
  const sandbagMat = new THREE.MeshStandardMaterial({ color: 0x9c8c68, roughness: 0.94 });
  const sandbagGeo = new THREE.CapsuleGeometry(0.085, 0.24, 5, 8);
  sandbagGeo.rotateZ(Math.PI / 2);
  extraDisposables.push(sandbagMat, sandbagGeo);
  const laneXs = [569, 577, 585, 593];
  laneXs.forEach((bx, li) => {
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 1.2), timberMat);
    benchTop.position.set(bx, baseY + 0.96, 812.6);
    benchTop.castShadow = true;
    const shootMat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.03, 0.95), matRubberMat);
    shootMat.position.set(bx, baseY + 1.035, 812.6);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.84, 0.95), trimWoodMat);
    legL.position.set(bx - 0.7, baseY + 0.5, 812.6);
    const legR = legL.clone();
    legR.position.x = bx + 0.7;
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), trimWoodMat);
    crossBar.position.set(bx, baseY + 0.42, 812.6);
    const bagBottom = new THREE.Mesh(sandbagGeo, sandbagMat);
    bagBottom.scale.set(1.18, 0.84, 1.12);
    bagBottom.position.set(bx, baseY + 1.09, 812.22);
    const bagTop = new THREE.Mesh(sandbagGeo, sandbagMat);
    bagTop.scale.set(0.95, 0.78, 0.92);
    bagTop.position.set(bx, baseY + 1.2, 812.22);
    // Brass spent-casing bucket beside each bench
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.34, 10), brassMat);
    bucket.position.set(bx + 1.08, baseY + 0.38, 812.7);
    // Painted lane header sign mounted on front beam
    const laneTex = makeRangeSignTexture(`LANE ${li + 1}`, '#34d399');
    signTextures.push(laneTex);
    const laneBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.46, 0.06),
      new THREE.MeshBasicMaterial({ map: laneTex })
    );
    laneBadge.position.set(bx, baseY + 2.98, 810.95);
    group.add(benchTop, shootMat, legL, legR, crossBar, bagBottom, bagTop, bucket, laneBadge);

    // Spotting scope tripod on lanes 2 & 4
    if (li === 1 || li === 3) {
      const spX = bx - 1.25;
      const spZ = 812.35;
      const spLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 1.28, 6), steelMat);
      spLeg.position.set(spX, baseY + 0.86, spZ);
      const spTube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.42, 10), steelMat);
      spTube.rotation.x = Math.PI / 2;
      spTube.position.set(spX, baseY + 1.54, spZ);
      const spLens = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.02, 10), skyBtnMat);
      spLens.rotation.x = Math.PI / 2;
      spLens.position.set(spX, baseY + 1.54, spZ - 0.21);
      group.add(spLeg, spTube, spLens);
    }

    colliders.push({ minX: bx - 0.92, maxX: bx + 0.92, minZ: 811.95, maxZ: 813.25 });
  });

  // Divider rail separating Rifle Lanes from Skeet Station (x = 599)
  const laneDivider = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.12, 9.0), trimWoodMat);
  laneDivider.position.set(599, baseY + 0.66, 815.0);
  const dividerCap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 9.1), timberMat);
  dividerCap.position.set(599, baseY + 1.22, 815.0);
  group.add(laneDivider, dividerCap);

  // Range Armory / Outfitter Supply Counter + Timber Rifle Display Rack (x = 597.6, z = 816.8)
  const supplyCrate = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.94, 0.9), trimWoodMat);
  supplyCrate.position.set(597.6, baseY + 0.68, 816.8);
  const supplyLid = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.1, 1.02), timberMat);
  supplyLid.position.set(597.6, baseY + 1.18, 816.8);
  // Green steel ammo lockers & stacked ammo crates
  const ammoBoxMat = new THREE.MeshStandardMaterial({ color: 0x364d2d, roughness: 0.68, metalness: 0.22 });
  extraDisposables.push(ammoBoxMat);
  const ammoLocker = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.85, 0.56), ammoBoxMat);
  ammoLocker.position.set(595.4, baseY + 1.14, 818.4);
  const ammoCrate1 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.4), ammoBoxMat);
  ammoCrate1.position.set(596.3, baseY + 0.38, 817.1);
  const ammoCrate2 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.3, 0.36), ammoBoxMat);
  ammoCrate2.position.set(596.3, baseY + 0.7, 817.1);
  ammoCrate2.rotation.y = 0.22;
  // Timber rifle rack holding 4 display rifles
  const rackGroup = new THREE.Group();
  rackGroup.position.set(598.7, baseY + 0.22, 817.55);
  const rackBack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 1.45), trimWoodMat);
  rackBack.position.y = 0.75;
  rackGroup.add(rackBack);
  const rackWoodMat = new THREE.MeshStandardMaterial({ color: 0x693a1d, roughness: 0.48 });
  extraDisposables.push(rackWoodMat);
  for (const rz of [-0.48, -0.16, 0.16, 0.48]) {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.1), rackWoodMat);
    stock.position.set(-0.1, 0.46, rz);
    const bbl = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.98, 7), steelMat);
    bbl.position.set(-0.1, 1.0, rz);
    rackGroup.add(stock, bbl);
  }
  group.add(supplyCrate, supplyLid, ammoLocker, ammoCrate1, ammoCrate2, rackGroup);
  colliders.push({ minX: 596.7, maxX: 598.5, minZ: 816.25, maxZ: 817.35 });
  interactTargets.push({
    type: 'shop',
    label: 'Range Outfitter & Loadout Shop',
    position: new THREE.Vector3(597.6, baseY + 1.1, 816.8),
  });

  // Evergreen planter boxes flanking pavilion front corners
  for (const plx of [564.4, 623.6]) {
    const planter = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, 1.15), trimWoodMat);
    planter.position.set(plx, baseY + 0.28, 810.5);
    const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 1), shrubMat);
    shrub.scale.set(1.0, 0.82, 1.0);
    shrub.position.set(plx, baseY + 0.85, 810.5);
    group.add(planter, shrub);
  }

  // Multiple fluttering orange range wind-flags along west berm (50m, 125m, 200m)
  for (const distM of [50, 125, 200]) {
    const fz = lineZ - distM;
    const fx = 556;
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 6.2, 8), steelMat);
    flagPole.position.set(fx, baseY + 3.1, fz);
    const flagBanner = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.68, 0.03), orangeClayMat);
    flagBanner.position.set(fx + 1.05, baseY + 5.75, fz);
    group.add(flagPole, flagBanner);
    windFlags.push(flagBanner);
  }

  // White painted yardage turf markers & split-rail safety boundary fences along firing corridor
  for (const dm of [50, 100, 150, 200, 250]) {
    const lineStrip = new THREE.Mesh(new THREE.BoxGeometry(36, 0.04, 0.28), whitePaintMat);
    lineStrip.position.set(580, baseY + 0.03, lineZ - dm + 1.6);
    group.add(lineStrip);
  }
  for (const fx of [559, 600]) {
    for (let fz = 808; fz >= lineZ - 255; fz -= 12) {
      const fPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 0.16), trimWoodMat);
      fPost.position.set(fx, baseY + 0.52, fz);
      group.add(fPost);
      if (fz > lineZ - 250) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 12.1), timberMat);
        rail.position.set(fx, baseY + 0.85, fz - 6);
        group.add(rail);
      }
    }
  }

  // Timber backstop retaining wall behind the 250m North target line
  for (let wx = 562; wx <= 602; wx += 4.0) {
    const bp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.6, 8), timberMat);
    bp.position.set(wx, baseY + 1.8, lineZ - 260);
    group.add(bp);
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(42, 2.8, 0.36), trapHouseMat);
  backWall.position.set(582, baseY + 1.4, lineZ - 260.4);
  group.add(backWall);

  // 2. Distance Signboards + Steel Gongs + 3D Deer Silhouette Targets (50m..250m North of firing line)
  const targets: RangeTarget[] = [];
  const hitMeshes: THREE.Object3D[] = [];
  const deerGeo = buildDeerSilhouetteGeometry(1.0);
  const vitalDiskGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.068, 18);
  const heartBullGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.078, 16);

  const addSignBoard = (x: number, z: number, label: string, accent = '#d97706') => {
    const tex = makeRangeSignTexture(label, accent);
    signTextures.push(tex);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.85, 8), timberMat);
    post.position.set(x, baseY + 0.92, z);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.72, 0.08),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    board.position.set(x, baseY + 1.72, z);
    group.add(post, board);
  };

  // Range welcome banner above pavilion north beam
  addSignBoard(581, 810.6, 'RIFLE 50-250m', '#f59e0b');
  addSignBoard(612, 810.6, 'CLAY SKEET', '#fb923c');

  const addSteelTarget = (
    id: string,
    label: string,
    x: number,
    z: number,
    distanceM: number,
    radius: number,
    moving?: { amp: number; speed: number; phase: number }
  ) => {
    const stand = new THREE.Group();
    stand.position.set(x, baseY, z);

    const frameH = 1.9 + radius;
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, frameH, 8), steelMat);
    postL.position.set(-radius * 1.45, frameH * 0.5, 0);
    const postR = postL.clone();
    postR.position.x = radius * 1.45;
    const barTop = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, radius * 3.1, 8), steelMat);
    barTop.rotation.z = Math.PI / 2;
    barTop.position.set(0, frameH, 0);
    stand.add(postL, postR, barTop);

    const pivot = new THREE.Group();
    pivot.position.set(0, frameH, 0);

    const outerMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.05, 22),
      whitePaintMat.clone()
    );
    outerMesh.rotation.x = Math.PI / 2;
    outerMesh.position.y = -radius * 1.45;

    const innerMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.36, radius * 0.36, 0.065, 18),
      redBullMat.clone()
    );
    innerMesh.rotation.x = Math.PI / 2;
    innerMesh.position.y = -radius * 1.45;

    const chainL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, radius * 1.1, 6), steelMat);
    chainL.position.set(-radius * 0.45, -radius * 0.55, 0);
    const chainR = chainL.clone();
    chainR.position.x = radius * 0.45;

    pivot.add(outerMesh, innerMesh, chainL, chainR);
    stand.add(pivot);

    if (moving) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(moving.amp * 2 + 1.5, 0.14, 0.18), steelMat);
      rail.position.set(x, baseY + 0.08, z);
      group.add(rail);
    }

    group.add(stand);

    const targetObj: RangeTarget = {
      id,
      label,
      distanceM,
      pivot: moving ? stand : pivot,
      innerMesh,
      outerMesh,
      baseX: x,
      swingVel: 0,
      swingAngle: 0,
      flashTimer: 0,
      moving,
    };
    if (moving) {
      outerMesh.userData.swingPivot = pivot;
    }
    outerMesh.userData.rangeTarget = targetObj;
    innerMesh.userData.rangeTarget = targetObj;
    outerMesh.userData.isBullseye = false;
    innerMesh.userData.isBullseye = true;
    targets.push(targetObj);
    hitMeshes.push(innerMesh, outerMesh);
  };

  const addDeerTarget = (
    id: string,
    label: string,
    x: number,
    z: number,
    distanceM: number,
    scale = 1.0,
    yaw = 0,
    moving?: { amp: number; speed: number; phase: number }
  ) => {
    const stand = new THREE.Group();
    stand.position.set(x, baseY, z);
    stand.rotation.y = yaw;

    // Steel timber base sled
    const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(1.35 * scale, 0.14, 0.42), timberMat);
    basePlinth.position.y = 0.07;
    stand.add(basePlinth);

    const pivot = new THREE.Group();
    pivot.position.set(0, 0.14, 0);

    const deerBody = new THREE.Mesh(deerGeo, deerBodyMat.clone());
    deerBody.scale.setScalar(scale);
    deerBody.castShadow = true;

    // Antler crown accent on head
    const rackL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.36 * scale, 6), antlerMat);
    rackL.position.set(0.46 * scale, 1.62 * scale, -0.02);
    rackL.rotation.z = -0.35;
    const rackR = rackL.clone();
    rackR.position.set(0.51 * scale, 1.61 * scale, 0.02);
    rackR.rotation.z = -0.15;

    // Vital lung ring & heart bullseye plate on broadside chest
    const vitalMesh = new THREE.Mesh(vitalDiskGeo, vitalRingMat.clone());
    vitalMesh.rotation.x = Math.PI / 2;
    vitalMesh.scale.setScalar(scale);
    vitalMesh.position.set(0.18 * scale, 0.82 * scale, 0.008);

    const heartBull = new THREE.Mesh(heartBullGeo, heartBullMat.clone());
    heartBull.rotation.x = Math.PI / 2;
    heartBull.scale.setScalar(scale);
    heartBull.position.set(0.22 * scale, 0.78 * scale, 0.012);

    pivot.add(deerBody, rackL, rackR, vitalMesh, heartBull);
    stand.add(pivot);

    if (moving) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(moving.amp * 2 + 1.8, 0.14, 0.22), steelMat);
      rail.position.set(x, baseY + 0.07, z);
      group.add(rail);
    }

    group.add(stand);

    const targetObj: RangeTarget = {
      id,
      label,
      distanceM,
      pivot: moving ? stand : pivot,
      innerMesh: heartBull,
      outerMesh: deerBody,
      baseX: x,
      swingVel: 0,
      swingAngle: 0,
      flashTimer: 0,
      moving,
    };
    if (moving) {
      deerBody.userData.swingPivot = pivot;
    }
    deerBody.userData.rangeTarget = targetObj;
    vitalMesh.userData.rangeTarget = targetObj;
    heartBull.userData.rangeTarget = targetObj;
    deerBody.userData.isBullseye = false;
    vitalMesh.userData.isBullseye = true;
    heartBull.userData.isBullseye = true;
    targets.push(targetObj);
    hitMeshes.push(heartBull, vitalMesh, deerBody);
  };

  // Distance Lanes: 50m, 100m, 150m, 200m, 250m North (-Z) from lineZ = 814
  addSignBoard(561, lineZ - 50, '50m');
  addSteelTarget('t_50_a', '50m Zero Plate', 569, lineZ - 50, 50, 0.42);
  addDeerTarget('d_50_stag', '50m Broadside Stag', 577, lineZ - 50, 50, 1.0, 0);
  addSteelTarget('t_50_b', '50m Steel Gong', 585, lineZ - 50, 50, 0.34);

  addSignBoard(561, lineZ - 100, '100m');
  addDeerTarget('d_100_stag', '100m Quartering Buck', 569, lineZ - 100, 100, 1.0, 0.25);
  addDeerTarget('d_100_run', '100m Running Deer', 582, lineZ - 100, 100, 1.02, 0, {
    amp: 6.2,
    speed: 1.35,
    phase: 0,
  });
  addSteelTarget('t_100_b', '100m Match Plate', 593, lineZ - 100, 100, 0.48);

  addSignBoard(561, lineZ - 150, '150m');
  addDeerTarget('d_150_stag', '150m Trophy Stag', 572, lineZ - 150, 150, 1.08, -0.15);
  addSteelTarget('t_150_a', '150m Steel Gong', 582, lineZ - 150, 150, 0.56);
  addSteelTarget('t_150_move', '150m Moving Target', 591, lineZ - 150, 150, 0.52, {
    amp: 4.4,
    speed: 1.15,
    phase: 1.4,
  });

  addSignBoard(561, lineZ - 200, '200m');
  addDeerTarget('d_200_stag', '200m Long-Range Stag', 573, lineZ - 200, 200, 1.12, 0.1);
  addSteelTarget('t_200_b', '200m Match Gong', 585, lineZ - 200, 200, 0.62);

  addSignBoard(561, lineZ - 250, '250m');
  addDeerTarget('d_250_stag', '250m Alpine Buck', 576, lineZ - 250, 250, 1.16, 0);
  addSteelTarget('t_250_b', '250m Extreme Gong', 589, lineZ - 250, 250, 0.72);

  // 3. Upgraded Clay Pigeon Skeet & Trap Arena (East side of Pavilion: x = 602..644, z = 813..785)
  const skeetDeck = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.14, 24), timberMat);
  skeetDeck.position.set(612, baseY + 0.14, 813.0);
  skeetDeck.receiveShadow = true;
  const skeetPadMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 0.16, 18), steelMat);
  skeetPadMesh.position.set(612, baseY + 0.22, 813.0);
  const skeetRing = new THREE.Mesh(new THREE.TorusGeometry(1.68, 0.045, 8, 28), orangeClayMat);
  skeetRing.rotation.x = Math.PI / 2;
  skeetRing.position.set(612, baseY + 0.3, 813.0);
  group.add(skeetDeck, skeetPadMesh, skeetRing);

  // Wooden spectator bench behind skeet pad
  const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.09, 0.55), timberMat);
  benchSeat.position.set(612, baseY + 0.58, 816.8);
  const benchLegL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.48), trimWoodMat);
  benchLegL.position.set(610.9, baseY + 0.34, 816.8);
  const benchLegR = benchLegL.clone();
  benchLegR.position.x = 613.1;
  group.add(benchSeat, benchLegL, benchLegR);

  // Three tactile Skeet Control Pedestals beside shooter pad (Single, Double Pair, Auto-Trap)
  const addControlPedestal = (
    px: number,
    pz: number,
    btnMat: THREE.Material,
    type: TrainingInteractTarget['type'],
    label: string
  ) => {
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.15, 0.46), steelMat);
    ped.position.set(px, baseY + 0.78, pz);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.54), brassMat);
    collar.position.set(px, baseY + 1.32, pz);
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 14), btnMat);
    btn.position.set(px, baseY + 1.38, pz);
    group.add(ped, collar, btn);
    colliders.push({ minX: px - 0.28, maxX: px + 0.28, minZ: pz - 0.28, maxZ: pz + 0.28 });
    interactTargets.push({
      type,
      label,
      position: new THREE.Vector3(px, baseY + 1.0, pz),
    });
  };
  addControlPedestal(614.4, 813.4, orangeClayMat, 'clay_launch', 'Launch Single Clay Pigeon');
  addControlPedestal(615.6, 813.4, skyBtnMat, 'clay_double', 'Launch Double Skeet Pair');
  addControlPedestal(616.8, 813.4, emeraldBtnMat, 'clay_auto', 'Toggle Auto-Trap Skeet');

  // Upgraded High House, Low House & Center Trap Box with trim, windows, & warning stripes
  const highHouse = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.5, 3.4), trapHouseMat);
  highHouse.position.set(602.5, baseY + 2.25, 794);
  highHouse.castShadow = true;
  const highTrim = new THREE.Mesh(new THREE.BoxGeometry(3.58, 0.18, 3.58), trimWoodMat);
  highTrim.position.set(602.5, baseY + 4.45, 794);
  const highRoof = new THREE.Mesh(new THREE.ConeGeometry(2.75, 1.35, 4), roofMat);
  highRoof.rotation.y = Math.PI / 4;
  highRoof.position.set(602.5, baseY + 5.15, 794);
  const highWindow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 1.25), matRubberMat);
  highWindow.position.set(604.22, baseY + 3.9, 793.5);
  const highStripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 1.4), orangeClayMat);
  highStripe.position.set(604.24, baseY + 3.36, 793.5);

  const lowHouse = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 3.2), trapHouseMat);
  lowHouse.position.set(637.5, baseY + 1.05, 791);
  lowHouse.castShadow = true;
  const lowTrim = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.16, 3.38), trimWoodMat);
  lowTrim.position.set(637.5, baseY + 2.08, 791);
  const lowRoof = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.15, 4), roofMat);
  lowRoof.rotation.y = Math.PI / 4;
  lowRoof.position.set(637.5, baseY + 2.68, 791);
  const lowWindow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 1.15), matRubberMat);
  lowWindow.position.set(635.88, baseY + 1.65, 790.8);
  const lowStripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 1.3), orangeClayMat);
  lowStripe.position.set(635.86, baseY + 1.18, 790.8);

  const centerTrap = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.25, 2.4), steelMat);
  centerTrap.position.set(620, baseY + 0.62, 796);
  const centerStripe = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 2.5), orangeClayMat);
  centerStripe.position.set(620, baseY + 1.16, 796);
  group.add(
    highHouse,
    highTrim,
    highRoof,
    highWindow,
    highStripe,
    lowHouse,
    lowTrim,
    lowRoof,
    lowWindow,
    lowStripe,
    centerTrap,
    centerStripe
  );
  colliders.push(
    { minX: 600.6, maxX: 604.4, minZ: 792.1, maxZ: 795.9 },
    { minX: 635.7, maxX: 639.3, minZ: 789.2, maxZ: 792.8 },
    { minX: 618.7, maxX: 621.3, minZ: 794.7, maxZ: 797.3 }
  );

  // 4. Upgraded Boat Dock, Flagstone Walkway & Welcome Arch (x = 576, z = 820..860)
  const dockDeckY = WATER_LEVEL + 0.72;
  const dockDeck = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.22, 18.5), timberMat);
  dockDeck.position.set(576, dockDeckY - 0.1, 851);
  dockDeck.castShadow = true;
  dockDeck.receiveShadow = true;
  group.add(dockDeck);
  for (const px of [574.6, 577.4]) {
    for (const pz of [843, 848, 853, 858]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.0, 8), trimWoodMat);
      piling.position.set(px, dockDeckY - 0.85, pz);
      group.add(piling);
    }
  }
  const dockPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.85, 8), trimWoodMat);
  dockPost.position.set(574.6, dockDeckY + 0.92, 859.2);
  const dockBulb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd07b })
  );
  dockBulb.position.set(574.6, dockDeckY + 1.88, 859.2);
  // Life-preserver ring mounted on east dock post
  const lifeRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 10, 20), orangeClayMat);
  lifeRing.rotation.y = Math.PI / 2;
  lifeRing.position.set(577.42, dockDeckY + 0.72, 857);
  // Dock safety railing & mooring cleats along east edge
  const railEast = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 16.8), timberMat);
  railEast.position.set(577.4, dockDeckY + 0.96, 851);
  group.add(dockPost, dockBulb, lifeRing, railEast);
  for (const cz of [845, 851, 857]) {
    const rPost = new THREE.BoxGeometry(0.15, 1.05, 0.15);
    const rPostMesh = new THREE.Mesh(rPost, trimWoodMat);
    rPostMesh.position.set(577.4, dockDeckY + 0.48, cz);
    const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.12), steelMat);
    cleat.position.set(574.75, dockDeckY + 0.08, cz);
    group.add(rPostMesh, cleat);
    extraDisposables.push(rPost);
  }
  floors.push({ minX: 574.4, maxX: 577.6, minZ: 842.0, maxZ: 860.0, y: dockDeckY });

  // Stone flagstone walkway linking dock straight to the Firing Line Pavilion with warm bollard path lights
  for (let wz = 821; wz <= 841; wz += 2.2) {
    const stone = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 1.7), stoneMat);
    stone.position.set(576 + Math.sin(wz * 0.25) * 0.12, baseY + 0.03, wz);
    stone.receiveShadow = true;
    group.add(stone);
    if ((wz - 821) % 6.6 < 0.2) {
      for (const side of [-1.65, 1.65]) {
        const bPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.14), trimWoodMat);
        bPost.position.set(576 + side, baseY + 0.36, wz);
        const bGlow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), lanternBulbMat);
        bGlow.position.set(576 + side, baseY + 0.74, wz);
        group.add(bPost, bGlow);
      }
    }
  }

  // Timber Welcome Archway at dock entrance
  const archPostL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.3, 0.24), trimWoodMat);
  archPostL.position.set(574.1, baseY + 1.65, 841.5);
  const archPostR = archPostL.clone();
  archPostR.position.x = 577.9;
  const archBeam = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 0.28), trimWoodMat);
  archBeam.position.set(576, baseY + 3.25, 841.5);
  const welcomeTex = makeRangeSignTexture('PINECREST RANGE', '#f59e0b');
  signTextures.push(welcomeTex);
  const welcomeSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.72, 0.09),
    new THREE.MeshBasicMaterial({ map: welcomeTex })
  );
  welcomeSign.position.set(576, baseY + 3.25, 841.68);
  group.add(archPostL, archPostR, archBeam, welcomeSign);

  // Active Clay Pigeons (BIGGER high-contrast discs + generous invisible hit sphere + floatier arcs!)
  const clays: ClayPigeon[] = [];
  const shards: ClayShard[] = [];
  const clayGeo = new THREE.CylinderGeometry(0.46, 0.40, 0.11, 20);
  const clayRimGeo = new THREE.TorusGeometry(0.45, 0.045, 8, 22);
  clayRimGeo.rotateX(Math.PI / 2);
  const clayHitProxyGeo = new THREE.SphereGeometry(0.78, 8, 8);
  const clayHitProxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const shardGeo = new THREE.TetrahedronGeometry(0.11, 0);
  extraDisposables.push(clayRimGeo, clayHitProxyGeo, clayHitProxyMat);

  const stats: TrainingStats = {
    rangeHits: 0,
    bullseyes: 0,
    claysLaunched: 0,
    claysHit: 0,
    clayStreak: 0,
    autoTrap: false,
    lastHitLabel: null,
  };
  let autoTrapTimer = 2.0;

  const spawnSingleClay = (launcher: 'high' | 'low' | 'center') => {
    const mesh = new THREE.Mesh(clayGeo, orangeClayMat);
    const rim = new THREE.Mesh(clayRimGeo, clayRimMat);
    rim.position.y = -0.02;
    mesh.add(rim);

    // Forgiving invisible hit sphere so leading fast clays with birdshot or rifle feels fair and fun
    const hitProxy = new THREE.Mesh(clayHitProxyGeo, clayHitProxyMat);
    hitProxy.userData.isClay = true;
    mesh.add(hitProxy);

    const startPos = new THREE.Vector3();
    const vel = new THREE.Vector3();

    // Slower, gentler, higher hang-time flight paths so clays are easy & satisfying to track and break
    if (launcher === 'high') {
      startPos.set(604.2, baseY + 4.1, 793.5);
      vel.set(7.4 + Math.random() * 2.2, 8.2 + Math.random() * 1.4, -7.8 - Math.random() * 2.4);
    } else if (launcher === 'low') {
      startPos.set(635.8, baseY + 2.0, 790.8);
      vel.set(-7.4 - Math.random() * 2.2, 8.8 + Math.random() * 1.4, -7.2 - Math.random() * 2.2);
    } else {
      startPos.set(620.0, baseY + 1.5, 795.5);
      vel.set((Math.random() - 0.5) * 8.0, 10.2 + Math.random() * 1.4, -10.0 - Math.random() * 2.6);
    }

    mesh.position.copy(startPos);
    mesh.rotation.x = 0.25;
    mesh.userData.isClay = true;
    group.add(mesh);

    const clayObj: ClayPigeon = { mesh, hitProxy, pos: startPos, vel, alive: true, age: 0 };
    mesh.userData.clayObj = clayObj;
    hitProxy.userData.clayObj = clayObj;
    clays.push(clayObj);
    hitMeshes.push(hitProxy);
    stats.claysLaunched += 1;
  };

  const launchClay = (doublePair = false) => {
    audioEngine.playClayLaunch();
    if (doublePair) {
      spawnSingleClay('high');
      spawnSingleClay('low');
    } else {
      const modes: ('high' | 'low' | 'center')[] = ['high', 'low', 'center'];
      spawnSingleClay(modes[Math.floor(Math.random() * modes.length)]);
    }
  };

  const shatterClay = (c: ClayPigeon) => {
    if (!c.alive) return;
    c.alive = false;
    group.remove(c.mesh);
    const idx = hitMeshes.indexOf(c.hitProxy);
    if (idx !== -1) hitMeshes.splice(idx, 1);

    for (let i = 0; i < 12; i++) {
      const sm = new THREE.Mesh(shardGeo, i % 3 === 0 ? clayRimMat : orangeClayMat);
      sm.position.copy(c.pos);
      group.add(sm);
      shards.push({
        mesh: sm,
        vel: new THREE.Vector3(
          c.vel.x * 0.4 + (Math.random() - 0.5) * 9,
          c.vel.y * 0.3 + Math.random() * 5.0,
          c.vel.z * 0.4 + (Math.random() - 0.5) * 9
        ),
        rotVel: new THREE.Vector3(Math.random() * 14, Math.random() * 14, Math.random() * 14),
        life: 1.25,
      });
    }

    stats.claysHit += 1;
    stats.clayStreak += 1;
    const dist = Math.round(
      Math.hypot(c.pos.x - TRAINING_SPAWN.x, c.pos.z - TRAINING_SPAWN.z)
    );
    stats.lastHitLabel = `Clay Shattered (${dist}m)`;
    audioEngine.playClayShatter();
  };

  const handleShotRay = (raycaster: THREE.Raycaster, _isPelletShot: boolean) => {
    if (hitMeshes.length === 0) return null;
    const intersects = raycaster.intersectObjects(hitMeshes, false);
    if (intersects.length === 0) return null;
    const hit = intersects[0];
    const obj = hit.object;

    if (obj.userData.clayObj) {
      const clay = obj.userData.clayObj as ClayPigeon;
      if (!clay.alive) return null;
      shatterClay(clay);
      return {
        hit: true,
        label: `Clay Pigeon Shattered! (Streak ${stats.clayStreak})`,
        bullseye: true,
        isClay: true,
      };
    }

    if (obj.userData.rangeTarget) {
      const rt = obj.userData.rangeTarget as RangeTarget;
      const isBull = Boolean(obj.userData.isBullseye);
      rt.swingVel += isBull ? 5.8 : 4.1;
      rt.flashTimer = 0.25;
      stats.rangeHits += 1;
      if (isBull) stats.bullseyes += 1;
      stats.lastHitLabel = `${isBull ? 'Vital / Bullseye' : 'Target Hit'} · ${rt.distanceM}m`;
      audioEngine.playSteelPing(isBull);
      return {
        hit: true,
        label: `${rt.label} — ${isBull ? 'VITAL BULLSEYE!' : 'Target Hit'} (${rt.distanceM}m)`,
        bullseye: isBull,
        isClay: false,
      };
    }

    return null;
  };

  const update = (dt: number, active: boolean) => {
    const t = performance.now() * 0.001;
    for (let fi = 0; fi < windFlags.length; fi++) {
      windFlags[fi].rotation.y = Math.sin(t * 2.8 + fi * 1.1) * 0.14;
    }

    for (const rt of targets) {
      if (rt.moving) {
        rt.pivot.position.x =
          rt.baseX + Math.sin(t * rt.moving.speed + rt.moving.phase) * rt.moving.amp;
      }
      const swingTarget = (rt.outerMesh.userData.swingPivot as THREE.Group | undefined) || rt.pivot;
      if (Math.abs(rt.swingAngle) > 0.001 || Math.abs(rt.swingVel) > 0.001) {
        rt.swingVel += (-rt.swingAngle * 24 - rt.swingVel * 4.2) * dt;
        rt.swingAngle += rt.swingVel * dt;
        swingTarget.rotation.x = rt.swingAngle;
      }
      if (rt.flashTimer > 0) {
        rt.flashTimer = Math.max(0, rt.flashTimer - dt);
        const mat = rt.innerMesh.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(rt.flashTimer > 0 ? 0xf59e0b : 0x000000);
        mat.emissiveIntensity = rt.flashTimer * 4;
      }
    }

    if (!active) return;

    if (stats.autoTrap) {
      autoTrapTimer -= dt;
      if (autoTrapTimer <= 0) {
        autoTrapTimer = 3.8;
        launchClay(false);
      }
    }

    for (let i = clays.length - 1; i >= 0; i--) {
      const c = clays[i];
      if (!c.alive) {
        clays.splice(i, 1);
        continue;
      }
      c.age += dt;
      // Gentle lower gravity gives big orange clays smooth hang-time for enjoyable shooting
      c.vel.y -= 6.2 * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.mesh.position.copy(c.pos);
      c.mesh.rotation.y += dt * 7.5;

      if (c.pos.y <= baseY + 0.1 || c.age > 9.0) {
        c.alive = false;
        group.remove(c.mesh);
        const idx = hitMeshes.indexOf(c.hitProxy);
        if (idx !== -1) hitMeshes.splice(idx, 1);
        clays.splice(i, 1);
        stats.clayStreak = 0;
      }
    }

    for (let i = shards.length - 1; i >= 0; i--) {
      const sh = shards[i];
      sh.life -= dt;
      sh.vel.y -= 9.81 * dt;
      sh.mesh.position.addScaledVector(sh.vel, dt);
      sh.mesh.rotation.x += sh.rotVel.x * dt;
      sh.mesh.rotation.y += sh.rotVel.y * dt;
      if (sh.life <= 0 || sh.mesh.position.y < baseY) {
        group.remove(sh.mesh);
        shards.splice(i, 1);
      }
    }
  };

  return {
    group,
    hitMeshes,
    colliders,
    floors,
    interactTargets,
    skeetPadPos: new THREE.Vector3(612, baseY + 0.5, 813.0),
    launchClay,
    toggleAutoTrap: () => {
      stats.autoTrap = !stats.autoTrap;
      autoTrapTimer = 0.6;
      return stats.autoTrap;
    },
    handleShotRay,
    update,
    getStats: () => ({ ...stats }),
    resetStats: () => {
      stats.rangeHits = 0;
      stats.bullseyes = 0;
      stats.claysLaunched = 0;
      stats.claysHit = 0;
      stats.clayStreak = 0;
      stats.autoTrap = false;
      stats.lastHitLabel = null;
      for (const c of clays) {
        group.remove(c.mesh);
        const idx = hitMeshes.indexOf(c.hitProxy);
        if (idx !== -1) hitMeshes.splice(idx, 1);
      }
      clays.length = 0;
    },
    setVisible: (visible: boolean) => {
      group.visible = visible;
    },
    dispose: () => {
      signTextures.forEach((t) => t.dispose());
      extraDisposables.forEach((d) => d.dispose());
      deerGeo.dispose();
      vitalDiskGeo.dispose();
      heartBullGeo.dispose();
      clayGeo.dispose();
      shardGeo.dispose();
      timberMat.dispose();
      roofMat.dispose();
      concreteMat.dispose();
      steelMat.dispose();
      whitePaintMat.dispose();
      deerBodyMat.dispose();
      vitalRingMat.dispose();
      heartBullMat.dispose();
      redBullMat.dispose();
      orangeClayMat.dispose();
      trapHouseMat.dispose();
      antlerMat.dispose();
      emeraldBtnMat.dispose();
      skyBtnMat.dispose();
    },
  };
}
