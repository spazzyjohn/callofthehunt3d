import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';

export type ActiveEquipmentVisual =
  | 'rifle_walnut'
  | 'rifle_synthetic'
  | 'rifle_camo'
  | 'rifle_blued'
  | 'rifle_lever'
  | 'rifle_338'
  | 'shotgun'
  | 'shotgun_pump'
  | 'bow_compound'
  | 'binoculars'
  | 'caller'
  | 'camera'
  | 'consumable'
  | 'phone'
  | 'none';

export type ShootAnimKind = boolean | 'bolt' | 'lever' | 'pump' | 'bow' | 'break';
export type ReloadAnimKind = boolean | 'rifle' | 'shotgun' | 'pump' | 'lever' | 'bow';

export interface WeaponRigHandles {
  root: THREE.Group;
  setVisual: (mode: ActiveEquipmentVisual) => void;
  triggerShoot: (kind: ShootAnimKind) => void;
  triggerReload: (kind: ReloadAnimKind) => void;
  triggerCaller: () => void;
  setAiming: (ads: boolean) => void;
  getAdsBlend: () => number;
  update: (dt: number, moveSpeed: number, isSprinting: boolean, isCrouching: boolean, swayPhase: number) => void;
  getMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
}

interface StockStation {
  z: number;
  yTop: number;
  yBot: number;
  wTop: number;
  wBot: number;
  cheekSwelL?: number;
}

/**
 * Builds a smooth, ergonomically contoured 3D gunstock by lofting rounded cross-sections
 * from recoil pad -> comb/cheekpiece -> slim wrist -> receiver cradle -> forend tip.
 */
function buildLoftedGunstock(stations: StockStation[], ringSegments = 18): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const minZ = stations[0].z;
  const maxZ = stations[stations.length - 1].z;
  const spanZ = maxZ - minZ || 1;

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const cy = (st.yTop + st.yBot) * 0.5;
    const ry = Math.max(0.004, (st.yTop - st.yBot) * 0.5);
    const vCoord = (st.z - minZ) / spanZ;

    for (let r = 0; r <= ringSegments; r++) {
      const t = (r / ringSegments) * Math.PI * 2;
      const cosT = Math.cos(t);
      const sinT = Math.sin(t);

      const blendTop = cosT * 0.5 + 0.5;
      const rx = THREE.MathUtils.lerp(st.wBot, st.wTop, blendTop);

      const sy = Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.78);
      const sx = Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.82);

      let vx = sx * rx;
      const vy = cy + sy * ry;

      if (st.cheekSwelL && sinT < -0.15 && cosT > -0.2) {
        vx -= st.cheekSwelL * Math.pow(Math.abs(sinT), 1.2);
      }

      positions.push(vx, vy, st.z);
      uvs.push(r / ringSegments, vCoord * 2.2);
    }
  }

  const stride = ringSegments + 1;
  for (let s = 0; s < stations.length - 1; s++) {
    for (let r = 0; r < ringSegments; r++) {
      const a = s * stride + r;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, d, c, b);
    }
  }

  const rearCenterIdx = positions.length / 3;
  const st0 = stations[0];
  positions.push(0, (st0.yTop + st0.yBot) * 0.5, st0.z);
  uvs.push(0.5, 0);
  for (let r = 0; r < ringSegments; r++) {
    indices.push(rearCenterIdx, r, r + 1);
  }

  const frontCenterIdx = positions.length / 3;
  const stLast = stations[stations.length - 1];
  const lastBase = (stations.length - 1) * stride;
  positions.push(0, (stLast.yTop + stLast.yBot) * 0.5, stLast.z);
  uvs.push(0.5, 1);
  for (let r = 0; r < ringSegments; r++) {
    indices.push(frontCenterIdx, lastBase + r + 1, lastBase + r);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createFirstPersonWeaponRig(textures: ProceduralTexturePack): WeaponRigHandles {
  const root = new THREE.Group();

  // High-contrast PBR Materials
  const walnutMat = new THREE.MeshPhysicalMaterial({
    map: textures.walnutStock,
    color: 0x724022,
    roughness: 0.38,
    metalness: 0.04,
    clearcoat: 0.28,
    clearcoatRoughness: 0.35,
  });
  const syntheticMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d2023,
    roughness: 0.72,
    metalness: 0.06,
    clearcoat: 0.08,
    clearcoatRoughness: 0.68,
  });
  const camoMat = new THREE.MeshPhysicalMaterial({
    map: textures.spottedFur,
    color: 0x566442,
    roughness: 0.82,
    metalness: 0.04,
    clearcoat: 0.06,
  });
  const bluedSlateMat = new THREE.MeshPhysicalMaterial({
    color: 0x222934,
    roughness: 0.42,
    metalness: 0.28,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
  });
  const checkeringMat = new THREE.MeshStandardMaterial({
    color: 0x3b2214,
    roughness: 0.95,
    metalness: 0.02,
  });
  const bluedSteelMat = new THREE.MeshPhysicalMaterial({
    map: textures.brushedSteel,
    color: 0x1b232d,
    roughness: 0.19,
    metalness: 0.94,
    anisotropy: 0.68,
    clearcoat: 0.22,
    clearcoatRoughness: 0.24,
  });
  const matteSteelMat = new THREE.MeshStandardMaterial({
    map: textures.brushedSteel,
    color: 0x262c33,
    roughness: 0.38,
    metalness: 0.86,
  });
  const engravedSteelMat = new THREE.MeshPhysicalMaterial({
    map: textures.engravedMetal,
    color: 0x676f78,
    roughness: 0.23,
    metalness: 0.91,
    anisotropy: 0.58,
    clearcoat: 0.26,
    clearcoatRoughness: 0.22,
  });
  const stainlessMat = new THREE.MeshPhysicalMaterial({
    map: textures.brushedSteel,
    color: 0xb2bac2,
    roughness: 0.17,
    metalness: 0.95,
    anisotropy: 0.72,
  });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad4e, roughness: 0.2, metalness: 0.92 });
  const darkBoreMat = new THREE.MeshBasicMaterial({ color: 0x050607 });
  const fiberOpticFrontMat = new THREE.MeshBasicMaterial({ color: 0xff9d28 });
  const greenFiberMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  const tritiumDotMat = new THREE.MeshBasicMaterial({ color: 0xdcfce7 });
  const bowStringMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.5 });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f3b3e,
    roughness: 0.04,
    metalness: 0.15,
    clearcoat: 1.0,
    reflectivity: 0.96,
  });
  const shellRedMat = new THREE.MeshStandardMaterial({ color: 0x991d1d, roughness: 0.36 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x141618, roughness: 0.92 });

  // Procedural tactile fabric & leather textures for realistic close-up first-person arms & gloves
  const makeFabricTextures = () => {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const b = document.createElement('canvas');
    b.width = size;
    b.height = size;
    const bctx = b.getContext('2d')!;

    ctx.fillStyle = '#33402c';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    // Subtle olive herringbone / ripstop weave
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const diag = ((x + y) >> 1) & 1;
        const rip = (x % 16 === 0 || y % 16 === 0) ? 1 : 0;
        const n = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        const jitter = (Math.abs(n) - 0.5) * 14;
        const v = diag ? 6 : -4;
        const boost = rip ? 11 : 0;
        ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, 52 + v + boost + jitter))}, ${Math.max(0, Math.min(255, 65 + v + boost + jitter))}, ${Math.max(0, Math.min(255, 44 + v + jitter * 0.7))})`;
        ctx.fillRect(x, y, 2, 2);
        const bv = Math.max(0, Math.min(255, 128 + (diag ? 22 : -18) + (rip ? 36 : 0) + jitter * 1.4));
        bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bctx.fillRect(x, y, 2, 2);
      }
    }
    // Soft diagonal jacket fold shadows
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, 'rgba(0,0,0,0.22)');
    grad.addColorStop(0.25, 'rgba(255,255,240,0.06)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.14)');
    grad.addColorStop(0.82, 'rgba(255,255,240,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0.2)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Double-stitched seam lines running lengthwise
    for (const sx of [62, 68, 190, 196]) {
      ctx.strokeStyle = 'rgba(28,32,22,0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, size);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const colorTex = new THREE.CanvasTexture(c);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.wrapS = colorTex.wrapT = THREE.RepeatWrapping;
    colorTex.repeat.set(2, 2);
    const bumpTex = new THREE.CanvasTexture(b);
    bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(2, 2);
    return { colorTex, bumpTex };
  };

  const makeLeatherTextures = () => {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const b = document.createElement('canvas');
    b.width = size;
    b.height = size;
    const bctx = b.getContext('2d')!;

    ctx.fillStyle = '#604530';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    // Pebble-grain deerskin leather cells
    for (let i = 0; i < 1900; i++) {
      const px = (Math.sin(i * 19.13) * 0.5 + 0.5) * size;
      const py = (Math.cos(i * 47.71) * 0.5 + 0.5) * size;
      const r = 1.4 + ((i * 17) % 10) * 0.22;
      const shade = ((i * 31) % 24) - 12;
      ctx.fillStyle = `rgba(${98 + shade},${70 + shade * 0.7},${48 + shade * 0.5},0.55)`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = `rgba(${158 + shade},${158 + shade},${158 + shade},0.65)`;
      bctx.beginPath();
      bctx.arc(px, py, r * 0.9, 0, Math.PI * 2);
      bctx.fill();
    }
    // Fine flex creases
    ctx.strokeStyle = 'rgba(38,24,14,0.28)';
    bctx.strokeStyle = 'rgba(40,40,40,0.45)';
    for (let k = 0; k < 14; k++) {
      const y = 16 + k * 17;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(size * 0.5, y + (k % 2 === 0 ? 5 : -5), size, y);
      ctx.stroke();
      bctx.lineWidth = 1.2;
      bctx.beginPath();
      bctx.moveTo(0, y);
      bctx.quadraticCurveTo(size * 0.5, y + (k % 2 === 0 ? 5 : -5), size, y);
      bctx.stroke();
    }

    const colorTex = new THREE.CanvasTexture(c);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.wrapS = colorTex.wrapT = THREE.RepeatWrapping;
    const bumpTex = new THREE.CanvasTexture(b);
    bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
    return { colorTex, bumpTex };
  };

  const fabricTex = makeFabricTextures();
  const leatherTex = makeLeatherTextures();

  const jacketSleeveMat = new THREE.MeshStandardMaterial({
    map: fabricTex.colorTex,
    bumpMap: fabricTex.bumpTex,
    bumpScale: 0.0045,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
  });
  const cuffKnitMat = new THREE.MeshStandardMaterial({
    color: 0x293224,
    bumpMap: fabricTex.bumpTex,
    bumpScale: 0.006,
    roughness: 0.94,
    metalness: 0.0,
  });
  const gloveLeatherMat = new THREE.MeshPhysicalMaterial({
    map: leatherTex.colorTex,
    bumpMap: leatherTex.bumpTex,
    bumpScale: 0.0036,
    color: 0xbc9672,
    roughness: 0.56,
    metalness: 0.04,
    clearcoat: 0.14,
    clearcoatRoughness: 0.58,
  });
  const gloveSuedeMat = new THREE.MeshStandardMaterial({
    color: 0x2b231d,
    bumpMap: leatherTex.bumpTex,
    bumpScale: 0.005,
    roughness: 0.94,
    metalness: 0.0,
  });
  const gloveArmorMat = new THREE.MeshPhysicalMaterial({
    color: 0x272320,
    roughness: 0.40,
    metalness: 0.16,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
  });
  const cuffRecessMat = new THREE.MeshStandardMaterial({
    color: 0x10130f,
    roughness: 0.98,
    side: THREE.DoubleSide,
  });
  const strapBrassMat = new THREE.MeshStandardMaterial({
    color: 0xc9a04c,
    roughness: 0.24,
    metalness: 0.92,
  });

  // Shared contoured LatheGeometry forearm sleeve with organic fabric folds & elbow swell
  const buildSculptedSleeveGeo = () => {
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.031, 0.0),
      new THREE.Vector2(0.0345, 0.018),
      new THREE.Vector2(0.0332, 0.042),
      new THREE.Vector2(0.0378, 0.072),
      new THREE.Vector2(0.0362, 0.105),
      new THREE.Vector2(0.0422, 0.148),
      new THREE.Vector2(0.0455, 0.195),
      new THREE.Vector2(0.0440, 0.238),
      new THREE.Vector2(0.0498, 0.295),
      new THREE.Vector2(0.0535, 0.365),
      new THREE.Vector2(0.0568, 0.445),
      new THREE.Vector2(0.0585, 0.56),
      new THREE.Vector2(0.062, 0.68),
      new THREE.Vector2(0.066, 0.78),
    ];
    const g = new THREE.LatheGeometry(pts, 20);
    g.rotateX(Math.PI / 2);
    return g;
  };
  const sharedSleeveGeo = buildSculptedSleeveGeo();

  // Shared sculpted glove gauntlet flaring smoothly from wrist into jacket cuff
  const buildGauntletGeo = () => {
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.0225, 0.0),
      new THREE.Vector2(0.0242, 0.014),
      new THREE.Vector2(0.0258, 0.028),
      new THREE.Vector2(0.0288, 0.044),
      new THREE.Vector2(0.0312, 0.058),
      new THREE.Vector2(0.0298, 0.068),
    ];
    const g = new THREE.LatheGeometry(pts, 18);
    g.rotateX(Math.PI / 2);
    return g;
  };
  const sharedGauntletGeo = buildGauntletGeo();

  // Shared rounded anatomical finger phalanx segment (tapered capsule silhouette)
  const buildPhalanx = (rBase: number, rTip: number, len: number, mat: THREE.Material) => {
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.0004, -rBase * 0.65),
      new THREE.Vector2(rBase * 0.85, -rBase * 0.42),
      new THREE.Vector2(rBase, 0.0),
      new THREE.Vector2(rBase * 0.94, len * 0.45),
      new THREE.Vector2(rTip * 1.02, len * 0.85),
      new THREE.Vector2(rTip * 0.82, len),
      new THREE.Vector2(0.0004, len + rTip * 0.62),
    ];
    const geo = new THREE.LatheGeometry(pts, 10);
    return new THREE.Mesh(geo, mat);
  };

  interface ArmHandle {
    arm: THREE.Group;
    forearm: THREE.Group;
    isRight: boolean;
  }

  // Helper: 3-segment articulated finger chain with knuckle joint beads
  const buildArticulatedFinger = (
    lengths: [number, number, number],
    radii: [number, number, number, number],
    curls: [number, number, number],
    splayZ: number,
    mat: THREE.Material,
    padMat: THREE.Material
  ) => {
    const rootF = new THREE.Group();
    rootF.rotation.z = splayZ;

    const k1 = new THREE.Mesh(new THREE.SphereGeometry(radii[0] * 1.04, 10, 8), padMat);
    rootF.add(k1);

    const p1 = new THREE.Group();
    p1.rotation.x = curls[0];
    p1.add(buildPhalanx(radii[0], radii[1], lengths[0], mat));
    rootF.add(p1);

    const p2 = new THREE.Group();
    p2.position.y = lengths[0];
    p2.rotation.x = curls[1];
    p2.add(new THREE.Mesh(new THREE.SphereGeometry(radii[1] * 1.02, 9, 8), mat));
    p2.add(buildPhalanx(radii[1], radii[2], lengths[1], mat));
    p1.add(p2);

    const p3 = new THREE.Group();
    p3.position.y = lengths[1];
    p3.rotation.x = curls[2];
    p3.add(new THREE.Mesh(new THREE.SphereGeometry(radii[2] * 1.0, 9, 8), mat));
    p3.add(buildPhalanx(radii[2], radii[3], lengths[2], mat));
    p2.add(p3);

    return rootF;
  };

  // Orient finger using explicit bone growth direction (+Y) and inward curl direction (+Z)
  const orientFinger = (
    finger: THREE.Object3D,
    boneDir: [number, number, number],
    curlDir: [number, number, number]
  ) => {
    const by = new THREE.Vector3(...boneDir).normalize();
    const cz = new THREE.Vector3(...curlDir).normalize();
    const bx = new THREE.Vector3().crossVectors(by, cz).normalize();
    const bz = new THREE.Vector3().crossVectors(bx, by).normalize();
    const m = new THREE.Matrix4().makeBasis(bx, by, bz);
    finger.quaternion.setFromRotationMatrix(m);
  };

  // Sculpted, textured tactical hunting glove + articulated fingers + creased wool/ripstop jacket sleeve
  const buildArm = (isRight: boolean, gripMode: 'pistol' | 'underhand' = 'pistol'): ArmHandle => {
    const arm = new THREE.Group();
    const s = isRight ? 1 : -1;

    // Anchor forearm pivot directly inside the wrist socket so wrist -> palm never opens a seam
    const forearm = new THREE.Group();
    if (gripMode === 'underhand') {
      forearm.position.set(0.0, -0.009, 0.028);
    } else {
      forearm.position.set(s * 0.015, -0.004, 0.028);
    }

    // Anatomical wrist ball seated inside palm heel
    const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.0235, 14, 12), gloveLeatherMat);
    wristJoint.scale.set(1.06, 0.80, 1.12);

    // Sculpted flared leather gauntlet + stitched cinch strap & tiny brass buckle
    const gauntlet = new THREE.Mesh(sharedGauntletGeo, gloveLeatherMat);
    gauntlet.scale.set(1.06, 0.86, 1.0);

    const wristStrap = new THREE.Mesh(new THREE.TorusGeometry(0.0278, 0.0036, 8, 20), gloveArmorMat);
    wristStrap.scale.set(1.06, 0.88, 1.0);
    wristStrap.position.z = 0.036;

    const buckleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0048, 0.012), strapBrassMat);
    buckleFrame.position.set(s * 0.008, 0.025, 0.036);

    // Dark recessed sleeve interior ring (prevents flat solid-tube look)
    const cuffRecess = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.032, 0.018, 18, 1, true), cuffRecessMat);
    cuffRecess.rotation.x = Math.PI / 2;
    cuffRecess.position.z = 0.056;

    // Ribbed knit inner storm cuff + folded outer jacket cuff with brass snap button
    const knitCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.0308, 0.0325, 0.028, 18), cuffKnitMat);
    knitCuff.rotation.x = Math.PI / 2;
    knitCuff.position.z = 0.062;

    const outerCuffFold = new THREE.Mesh(new THREE.TorusGeometry(0.0342, 0.0052, 8, 20), jacketSleeveMat);
    outerCuffFold.position.z = 0.076;

    const cuffSnap = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.004, 12), strapBrassMat);
    cuffSnap.position.set(s * 0.034, 0.004, 0.079);
    cuffSnap.rotation.z = Math.PI / 2;

    const sleeve = new THREE.Mesh(sharedSleeveGeo, jacketSleeveMat);
    sleeve.position.z = 0.076;
    sleeve.scale.set(1.02, 0.96, 1.0);

    forearm.add(wristJoint, gauntlet, wristStrap, buckleFrame, cuffRecess, knitCuff, outerCuffFold, cuffSnap, sleeve);
    arm.add(forearm);

    if (gripMode === 'underhand') {
      // Cupped metacarpal palm cradling underside of rifle/shotgun forend
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.020, 0.068), gloveLeatherMat);
      palm.position.set(0.0, -0.012, -0.006);
      // Soft rounded metacarpal side bolsters
      const bolsterL = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.052, 8, 12), gloveLeatherMat);
      bolsterL.rotation.x = Math.PI / 2;
      bolsterL.position.set(-0.028, -0.008, -0.006);
      const bolsterR = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.052, 8, 12), gloveLeatherMat);
      bolsterR.rotation.x = Math.PI / 2;
      bolsterR.position.set(0.028, -0.008, -0.006);
      // Dark suede inner friction patch pressed under forend
      const suedePad = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.0045, 0.056), gloveSuedeMat);
      suedePad.position.set(0.0, -0.001, -0.006);
      // Molded dorsal knuckle armor bar under hand
      const knuckleBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.044, 6, 12), gloveArmorMat);
      knuckleBar.rotation.z = Math.PI / 2;
      knuckleBar.position.set(0.0, -0.023, -0.018);

      // Thenar eminence muscle pad blending thumb into palm
      const thenarPad = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 12, 10), gloveLeatherMat);
      thenarPad.scale.set(0.95, 0.85, 1.38);
      thenarPad.position.set(-0.025, -0.002, 0.012);

      // 4 articulated fingers wrapping cleanly UP the far side of the forend
      const fingerSpecs: { z: number; lens: [number, number, number]; rads: [number, number, number, number]; curls: [number, number, number] }[] = [
        { z: -0.025, lens: [0.023, 0.016, 0.013], rads: [0.0074, 0.0068, 0.0061, 0.0052], curls: [0.22, 0.34, 0.25] }, // index
        { z: -0.009, lens: [0.026, 0.018, 0.014], rads: [0.0076, 0.0070, 0.0063, 0.0054], curls: [0.18, 0.30, 0.22] }, // middle
        { z: 0.007,  lens: [0.024, 0.017, 0.013], rads: [0.0073, 0.0066, 0.0059, 0.0050], curls: [0.22, 0.36, 0.28] }, // ring
        { z: 0.022,  lens: [0.019, 0.013, 0.011], rads: [0.0064, 0.0058, 0.0052, 0.0044], curls: [0.28, 0.42, 0.32] }, // pinky
      ];
      for (const fs of fingerSpecs) {
        const finger = buildArticulatedFinger(fs.lens, fs.rads, fs.curls, 0, gloveLeatherMat, gloveArmorMat);
        finger.position.set(0.032, -0.005, fs.z);
        orientFinger(finger, [0.12, 0.99, -0.04], [-1.0, 0.0, 0.0]);
        arm.add(finger);
      }

      // Opposing articulated thumb cradling near side (-X) of forend
      const thumb = buildArticulatedFinger(
        [0.026, 0.021, 0.014],
        [0.0092, 0.0080, 0.0070, 0.0058],
        [0.24, 0.26, 0.16],
        0,
        gloveLeatherMat,
        gloveLeatherMat
      );
      thumb.position.set(-0.031, -0.001, 0.008);
      orientFinger(thumb, [-0.14, 0.56, -0.82], [0.95, 0.22, 0.15]);

      arm.add(palm, bolsterL, bolsterR, suedePad, knuckleBar, thenarPad, thumb);
      return { arm, forearm, isRight };
    }

    // Pistol / upright grip sculpted hand
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.062, 0.056), gloveLeatherMat);
    palm.position.set(s * 0.018, -0.004, 0.004);
    const palmHeel = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), gloveLeatherMat);
    palmHeel.scale.set(0.72, 1.38, 1.05);
    palmHeel.position.set(s * 0.017, -0.006, 0.022);
    const suedeGrip = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.052, 0.044), gloveSuedeMat);
    suedeGrip.position.set(s * 0.006, -0.004, 0.002);

    // Molded dorsal knuckle armor plate across back of grip hand
    const knuckleBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.044, 6, 12), gloveArmorMat);
    knuckleBar.position.set(s * 0.0285, -0.001, -0.018);

    // Thenar thumb muscle pad seamlessly connecting thumb into palm heel
    const thenarPad = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), gloveLeatherMat);
    thenarPad.scale.set(0.88, 0.92, 1.32);
    thenarPad.position.set(s * 0.008, 0.022, 0.010);

    // Index finger naturally indexed along trigger guard with gentle curl onto trigger
    const indexFinger = buildArticulatedFinger(
      [0.026, 0.019, 0.014],
      [0.0074, 0.0066, 0.0058, 0.0050],
      [0.08, 0.34, 0.38],
      0,
      gloveLeatherMat,
      gloveArmorMat
    );
    indexFinger.position.set(s * 0.024, 0.021, -0.021);
    orientFinger(indexFinger, [-0.14 * s, 0.05, -0.99], [-s, -0.15, 0.0]);

    // Middle, ring, and pinky fingers wrapped around front & far side of grip
    const gripFingers: { y: number; lens: [number, number, number]; rads: [number, number, number, number]; curls: [number, number, number] }[] = [
      { y: 0.004,  lens: [0.025, 0.018, 0.014], rads: [0.0076, 0.0068, 0.0060, 0.0052], curls: [0.78, 0.92, 0.62] },
      { y: -0.012, lens: [0.023, 0.017, 0.013], rads: [0.0072, 0.0064, 0.0057, 0.0049], curls: [0.84, 0.98, 0.66] },
      { y: -0.027, lens: [0.019, 0.014, 0.011], rads: [0.0064, 0.0056, 0.0050, 0.0042], curls: [0.92, 1.04, 0.70] },
    ];
    for (const gf of gripFingers) {
      const f = buildArticulatedFinger(gf.lens, gf.rads, gf.curls, 0, gloveLeatherMat, gloveArmorMat);
      f.position.set(s * 0.023, gf.y, -0.020);
      orientFinger(f, [-0.18 * s, -0.08, -0.98], [-s, -0.1, 0.0]);
      arm.add(f);
    }

    // Opposing thumb wrapped across top/side of wrist grip
    const thumb = buildArticulatedFinger(
      [0.024, 0.019, 0.014],
      [0.0090, 0.0078, 0.0068, 0.0056],
      [0.24, 0.28, 0.22],
      0,
      gloveLeatherMat,
      gloveLeatherMat
    );
    thumb.position.set(s * 0.002, 0.028, 0.006);
    orientFinger(thumb, [-0.42 * s, 0.36, -0.83], [-s * 0.65, -0.75, 0.0]);

    arm.add(palm, palmHeel, suedeGrip, knuckleBar, thenarPad, indexFinger, thumb);
    return { arm, forearm, isRight };
  };

  // Helper: sealed front telescopic scope (no hollow cylinder glitch!)
  const buildRifleOptic = (bellRadius = 0.0278, tubeLen = 0.275, brassTrim = true) => {
    const scopeGroup = new THREE.Group();
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, tubeLen, 20), bluedSteelMat);
    scopeTube.rotation.x = Math.PI / 2;
    const scopeSaddle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.044), matteSteelMat);
    const scopeBellFront = new THREE.Mesh(new THREE.CylinderGeometry(0.017, bellRadius, 0.085, 22), bluedSteelMat);
    scopeBellFront.rotation.x = Math.PI / 2;
    scopeBellFront.position.z = -0.155;
    const scopeFrontBackplate = new THREE.Mesh(new THREE.CircleGeometry(bellRadius - 0.0012, 22), matteSteelMat);
    scopeFrontBackplate.rotation.y = Math.PI;
    scopeFrontBackplate.position.z = -0.194;
    const scopeLensFront = new THREE.Mesh(new THREE.CircleGeometry(bellRadius - 0.0022, 22), lensMat);
    scopeLensFront.rotation.y = Math.PI;
    scopeLensFront.position.z = -0.197;
    const scopeBellLip = new THREE.Mesh(new THREE.TorusGeometry(bellRadius - 0.001, 0.0016, 10, 22), matteSteelMat);
    scopeBellLip.position.z = -0.197;

    const scopeSunshadeMat = matteSteelMat.clone();
    scopeSunshadeMat.side = THREE.FrontSide;
    const scopeSunshade = new THREE.Mesh(
      new THREE.CylinderGeometry(bellRadius + 0.0005, bellRadius + 0.0005, 0.044, 22, 1, true),
      scopeSunshadeMat
    );
    scopeSunshade.rotation.x = Math.PI / 2;
    scopeSunshade.position.z = -0.21;
    const scopeBaffleMat = new THREE.MeshStandardMaterial({
      color: 0x0b0d10,
      roughness: 0.94,
      metalness: 0.1,
      side: THREE.BackSide,
    });
    const scopeSunshadeInner = new THREE.Mesh(
      new THREE.CylinderGeometry(bellRadius - 0.002, bellRadius - 0.002, 0.044, 22, 1, true),
      scopeBaffleMat
    );
    scopeSunshadeInner.rotation.x = Math.PI / 2;
    scopeSunshadeInner.position.z = -0.21;
    const scopeSunshadeFace = new THREE.Mesh(
      new THREE.RingGeometry(bellRadius - 0.002, bellRadius + 0.0005, 22),
      matteSteelMat
    );
    scopeSunshadeFace.rotation.y = Math.PI;
    scopeSunshadeFace.position.z = -0.232;
    const scopeSunshadeLip = new THREE.Mesh(
      new THREE.TorusGeometry(bellRadius - 0.0008, 0.0014, 10, 22),
      matteSteelMat
    );
    scopeSunshadeLip.position.z = -0.232;

    const scopeBellRear = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.017, 0.07, 22), bluedSteelMat);
    scopeBellRear.rotation.x = Math.PI / 2;
    scopeBellRear.position.z = 0.138;
    const scopeZoomRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.018, 20), matteSteelMat);
    scopeZoomRing.rotation.x = Math.PI / 2;
    scopeZoomRing.position.z = 0.095;
    const scopeLensRear = new THREE.Mesh(new THREE.CircleGeometry(0.0195, 22), lensMat);
    scopeLensRear.position.z = 0.174;

    const turretElev = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.021, 16), matteSteelMat);
    turretElev.position.set(0, 0.024, 0);
    const turretCapTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.004, 16),
      brassTrim ? brassMat : stainlessMat
    );
    turretCapTop.position.set(0, 0.035, 0);
    const turretWind = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.018, 16), matteSteelMat);
    turretWind.rotation.z = Math.PI / 2;
    turretWind.position.set(0.022, 0, 0);
    const turretSide = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.016, 16), matteSteelMat);
    turretSide.rotation.z = Math.PI / 2;
    turretSide.position.set(-0.021, 0, 0);

    for (const rz of [-0.065, 0.055]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.0215, 0.0215, 0.019, 18), matteSteelMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0, rz);
      const ringBase = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.028, 0.021), matteSteelMat);
      ringBase.position.set(0, -0.018, rz);
      scopeGroup.add(ring, ringBase);
    }
    scopeGroup.add(
      scopeTube,
      scopeSaddle,
      scopeBellFront,
      scopeFrontBackplate,
      scopeLensFront,
      scopeBellLip,
      scopeSunshade,
      scopeSunshadeInner,
      scopeSunshadeFace,
      scopeSunshadeLip,
      scopeBellRear,
      scopeZoomRing,
      scopeLensRear,
      turretElev,
      turretCapTop,
      turretWind,
      turretSide
    );
    return scopeGroup;
  };

  // ================= 1. TIKKA T3X BOLT-ACTION RIFLE =================
  const rifleGroup = new THREE.Group();
  const rifleStockGeo = buildLoftedGunstock([
    { z: 0.49, yTop: -0.002, yBot: -0.114, wTop: 0.022, wBot: 0.024 },
    { z: 0.39, yTop: 0.01, yBot: -0.092, wTop: 0.021, wBot: 0.023, cheekSwelL: 0.007 },
    { z: 0.31, yTop: 0.014, yBot: -0.075, wTop: 0.02, wBot: 0.022, cheekSwelL: 0.008 },
    { z: 0.24, yTop: 0.003, yBot: -0.06, wTop: 0.017, wBot: 0.019, cheekSwelL: 0.003 },
    { z: 0.19, yTop: -0.008, yBot: -0.052, wTop: 0.0155, wBot: 0.016 },
    { z: 0.12, yTop: -0.004, yBot: -0.044, wTop: 0.019, wBot: 0.02 },
    { z: 0.04, yTop: 0.008, yBot: -0.038, wTop: 0.023, wBot: 0.024 },
    { z: -0.12, yTop: 0.01, yBot: -0.035, wTop: 0.0235, wBot: 0.022 },
    { z: -0.32, yTop: 0.01, yBot: -0.028, wTop: 0.02, wBot: 0.017 },
    { z: -0.41, yTop: 0.007, yBot: -0.018, wTop: 0.015, wBot: 0.011 },
    { z: -0.44, yTop: 0.0, yBot: -0.012, wTop: 0.009, wBot: 0.006 },
  ]);
  const rifleStockMesh = new THREE.Mesh(rifleStockGeo, walnutMat);
  rifleGroup.add(rifleStockMesh);

  const pistolGripGeo = new THREE.CylinderGeometry(0.0155, 0.019, 0.088, 14);
  pistolGripGeo.scale(0.88, 1, 1.15);
  const pistolGripMesh = new THREE.Mesh(pistolGripGeo, walnutMat);
  pistolGripMesh.rotation.x = -0.42;
  pistolGripMesh.position.set(0, -0.056, 0.155);
  const gripCap = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.011, 14), rubberMat);
  gripCap.rotation.x = -0.42;
  gripCap.position.set(0, -0.095, 0.174);
  const rifleRecPad = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.114, 0.022), rubberMat);
  rifleRecPad.position.set(0, -0.058, 0.501);
  const forendCheckering = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0238, 0.0215, 0.16, 12, 1, false, -0.8, 1.6),
    checkeringMat
  );
  forendCheckering.rotation.x = Math.PI / 2;
  forendCheckering.position.set(0, -0.012, -0.24);
  const slingStudFront = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.0018, 6, 12), bluedSteelMat);
  slingStudFront.position.set(0, -0.031, -0.36);
  rifleGroup.add(pistolGripMesh, gripCap, rifleRecPad, forendCheckering, slingStudFront);

  const trigGuard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0028, 8, 16, Math.PI * 1.1), bluedSteelMat);
  trigGuard.rotation.y = Math.PI / 2;
  trigGuard.rotation.z = Math.PI;
  trigGuard.position.set(0, -0.03, 0.092);
  const triggerBlade = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.021, 0.007), stainlessMat);
  triggerBlade.rotation.x = 0.25;
  triggerBlade.position.set(0, -0.03, 0.095);
  rifleGroup.add(trigGuard, triggerBlade);

  const rifleReceiver = new THREE.Mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.215, 20), bluedSteelMat);
  rifleReceiver.rotation.x = Math.PI / 2;
  rifleReceiver.position.set(0, 0.021, -0.015);
  const ejectionPort = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.015, 0.078), matteSteelMat);
  ejectionPort.position.set(0.014, 0.023, -0.022);
  const chamberBrassHint = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.042, 10), brassMat);
  chamberBrassHint.rotation.x = Math.PI / 2;
  chamberBrassHint.position.set(0.008, 0.021, -0.022);
  const recoilLug = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 18), matteSteelMat);
  recoilLug.rotation.x = Math.PI / 2;
  recoilLug.position.set(0, 0.021, -0.126);

  const rifleBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0152, 0.0108, 0.64, 20), bluedSteelMat);
  rifleBarrel.rotation.x = Math.PI / 2;
  rifleBarrel.position.set(0, 0.022, -0.45);
  const muzzleCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.0116, 0.0124, 0.036, 18), matteSteelMat);
  muzzleCrown.rotation.x = Math.PI / 2;
  muzzleCrown.position.set(0, 0.022, -0.782);
  const rifleBore = new THREE.Mesh(new THREE.CircleGeometry(0.0042, 12), darkBoreMat);
  rifleBore.rotation.y = Math.PI;
  rifleBore.position.set(0, 0.022, -0.801);
  for (let f = 0; f < 6; f++) {
    const ang = (f / 6) * Math.PI * 2;
    const flute = new THREE.Mesh(new THREE.BoxGeometry(0.0022, 0.0022, 0.42), matteSteelMat);
    flute.position.set(Math.cos(ang) * 0.0128, 0.022 + Math.sin(ang) * 0.0128, -0.44);
    rifleGroup.add(flute);
  }
  const rifleMuzzle = new THREE.Object3D();
  rifleMuzzle.position.set(0, 0.022, -0.802);
  rifleGroup.add(rifleReceiver, ejectionPort, chamberBrassHint, recoilLug, rifleBarrel, muzzleCrown, rifleBore, rifleMuzzle);

  const boltGroup = new THREE.Group();
  boltGroup.position.set(0.005, 0.024, 0.02);
  const boltBody = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.13, 16), stainlessMat);
  boltBody.rotation.x = Math.PI / 2;
  const boltShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.013, 0.038, 16), bluedSteelMat);
  boltShroud.rotation.x = Math.PI / 2;
  boltShroud.position.z = 0.072;
  const boltHandleArm = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0052, 0.048, 10), stainlessMat);
  boltHandleArm.rotation.z = -Math.PI / 2.25;
  boltHandleArm.rotation.y = -0.2;
  boltHandleArm.position.set(0.024, -0.005, 0.048);
  const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.013, 14, 14), matteSteelMat);
  boltKnob.scale.set(1.18, 0.92, 0.92);
  boltKnob.position.set(0.046, -0.014, 0.055);
  boltGroup.add(boltBody, boltShroud, boltHandleArm, boltKnob);
  rifleGroup.add(boltGroup);

  const picRail = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.008, 0.185), matteSteelMat);
  picRail.position.set(0, 0.041, -0.02);
  rifleGroup.add(picRail);
  for (let s = -0.085; s <= 0.065; s += 0.015) {
    const notch = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.004, 0.007), bluedSteelMat);
    notch.position.set(0, 0.045, s);
    rifleGroup.add(notch);
  }

  const scopeGroup = buildRifleOptic(0.0278, 0.275, true);
  scopeGroup.position.set(0, 0.073, -0.035);
  rifleGroup.add(scopeGroup);

  const rifleMag = new THREE.Group();
  rifleMag.position.set(0, -0.044, -0.025);
  const rifleMagBody = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.058, 0.076), syntheticMat);
  const rifleMagBase = new THREE.Mesh(new THREE.BoxGeometry(0.033, 0.012, 0.084), rubberMat);
  rifleMagBase.position.y = -0.032;
  const magBrassTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0055, 0.052, 8), brassMat);
  magBrassTip.rotation.x = Math.PI / 2;
  magBrassTip.position.set(0, 0.031, 0);
  rifleMag.add(rifleMagBody, rifleMagBase, magBrassTip);
  rifleGroup.add(rifleMag);

  const brassCasing = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.0055, 0.045, 8), brassMat);
  brassCasing.visible = false;
  rifleGroup.add(brassCasing);

  const rifleRightRestPos = new THREE.Vector3(0.0, -0.072, 0.152);
  const rifleRightRestRot = new THREE.Euler(-0.35, 0.0, 0.0);
  const rifleRightArmHandle = buildArm(true, 'pistol');
  const rifleRightArm = rifleRightArmHandle.arm;
  rifleRightArm.position.copy(rifleRightRestPos);
  rifleRightArm.rotation.copy(rifleRightRestRot);

  const rifleLeftRestPos = new THREE.Vector3(0.0, -0.052, -0.24);
  const rifleLeftRestRot = new THREE.Euler(0.0, 0.0, 0.0);
  const rifleLeftArmHandle = buildArm(false, 'underhand');
  const rifleLeftArm = rifleLeftArmHandle.arm;
  rifleLeftArm.position.copy(rifleLeftRestPos);
  rifleLeftArm.rotation.copy(rifleLeftRestRot);

  rifleGroup.add(rifleRightArm, rifleLeftArm);
  root.add(rifleGroup);

  // ================= 1B. MARLIN 1895 .45-70 LEVER-ACTION CARBINE =================
  const leverRifleGroup = new THREE.Group();
  const leverStockGeo = buildLoftedGunstock([
    { z: 0.46, yTop: -0.008, yBot: -0.114, wTop: 0.021, wBot: 0.023 },
    { z: 0.34, yTop: -0.002, yBot: -0.088, wTop: 0.02, wBot: 0.022 },
    { z: 0.22, yTop: 0.0, yBot: -0.064, wTop: 0.017, wBot: 0.018 },
    { z: 0.14, yTop: -0.008, yBot: -0.048, wTop: 0.0145, wBot: 0.0155 },
    { z: 0.07, yTop: 0.006, yBot: -0.04, wTop: 0.019, wBot: 0.02 },
    { z: 0.02, yTop: 0.014, yBot: -0.032, wTop: 0.021, wBot: 0.021 },
  ]);
  const leverStockMesh = new THREE.Mesh(leverStockGeo, walnutMat);
  const leverForendGeo = buildLoftedGunstock([
    { z: -0.09, yTop: 0.009, yBot: -0.028, wTop: 0.021, wBot: 0.019 },
    { z: -0.24, yTop: 0.009, yBot: -0.027, wTop: 0.021, wBot: 0.019 },
    { z: -0.37, yTop: 0.008, yBot: -0.024, wTop: 0.018, wBot: 0.016 },
  ], 14);
  const leverForendMesh = new THREE.Mesh(leverForendGeo, walnutMat);
  const leverBarrelBand = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.018, 16), brassMat);
  leverBarrelBand.rotation.x = Math.PI / 2;
  leverBarrelBand.position.set(0, -0.002, -0.34);

  const leverReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.056, 0.175), bluedSteelMat);
  leverReceiver.position.set(0, 0.014, -0.01);
  const leverLoadingGate = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.014, 0.038), brassMat);
  leverLoadingGate.position.set(0.019, 0.012, 0.005);
  const leverSaddleRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0022, 8, 16), brassMat);
  leverSaddleRing.rotation.y = Math.PI / 2;
  leverSaddleRing.position.set(-0.021, 0.006, 0.045);

  // Heavy Octagonal Barrel + Full-Length Under-Tube Magazine
  const leverBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.012, 0.56, 8), bluedSteelMat);
  leverBarrel.rotation.x = Math.PI / 2;
  leverBarrel.position.set(0, 0.024, -0.38);
  const leverMagTube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.53, 14), matteSteelMat);
  leverMagTube.rotation.x = Math.PI / 2;
  leverMagTube.position.set(0, -0.003, -0.365);
  const leverMagPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.016, 12), brassMat);
  leverMagPlug.rotation.x = Math.PI / 2;
  leverMagPlug.position.set(0, -0.003, -0.635);
  const leverBore = new THREE.Mesh(new THREE.CircleGeometry(0.0058, 12), darkBoreMat);
  leverBore.rotation.y = Math.PI;
  leverBore.position.set(0, 0.024, -0.661);
  const leverHammer = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.018), stainlessMat);
  leverHammer.position.set(0, 0.038, 0.085);
  leverHammer.rotation.x = -0.35;

  const leverScopeGroup = buildRifleOptic(0.022, 0.23, true);
  leverScopeGroup.position.set(0, 0.068, -0.025);

  const leverLoopPivot = new THREE.Group();
  leverLoopPivot.position.set(0, -0.015, 0.015);
  const leverFrontArm = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.024, 0.016), bluedSteelMat);
  leverFrontArm.position.set(0, -0.012, 0.018);
  const leverBigLoop = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.0045, 8, 18), bluedSteelMat);
  leverBigLoop.rotation.y = Math.PI / 2;
  leverBigLoop.scale.set(1.85, 0.72, 1);
  leverBigLoop.position.set(0, -0.026, 0.09);
  leverLoopPivot.add(leverFrontArm, leverBigLoop);

  const leverMuzzle = new THREE.Object3D();
  leverMuzzle.position.set(0, 0.024, -0.662);

  const leverRightRestPos = new THREE.Vector3(0.0, -0.05, 0.128);
  const leverRightArmHandle = buildArm(true, 'pistol');
  const leverRightArm = leverRightArmHandle.arm;
  leverRightArm.position.copy(leverRightRestPos);
  leverRightArm.rotation.set(-0.24, 0, 0);

  const leverLeftRestPos = new THREE.Vector3(0.0, -0.044, -0.22);
  const leverLeftArmHandle = buildArm(false, 'underhand');
  const leverLeftArm = leverLeftArmHandle.arm;
  leverLeftArm.position.copy(leverLeftRestPos);

  leverRifleGroup.add(
    leverStockMesh,
    leverForendMesh,
    leverBarrelBand,
    leverReceiver,
    leverLoadingGate,
    leverSaddleRing,
    leverBarrel,
    leverMagTube,
    leverMagPlug,
    leverBore,
    leverHammer,
    leverScopeGroup,
    leverLoopPivot,
    leverMuzzle,
    leverRightArm,
    leverLeftArm
  );
  root.add(leverRifleGroup);

  // ================= 1C. SAKO TRG .338 ALPINE PRECISION RIFLE =================
  const magnum338Group = new THREE.Group();
  const mag338StockGeo = buildLoftedGunstock([
    { z: 0.51, yTop: 0.002, yBot: -0.118, wTop: 0.023, wBot: 0.024 },
    { z: 0.39, yTop: 0.02, yBot: -0.088, wTop: 0.022, wBot: 0.022 }, // high cheek riser
    { z: 0.25, yTop: 0.004, yBot: -0.058, wTop: 0.017, wBot: 0.019 },
    { z: 0.18, yTop: -0.006, yBot: -0.048, wTop: 0.016, wBot: 0.017 },
    { z: 0.04, yTop: 0.01, yBot: -0.04, wTop: 0.024, wBot: 0.024 },
    { z: -0.15, yTop: 0.012, yBot: -0.038, wTop: 0.024, wBot: 0.023 },
    { z: -0.38, yTop: 0.011, yBot: -0.032, wTop: 0.022, wBot: 0.02 },
    { z: -0.45, yTop: 0.006, yBot: -0.022, wTop: 0.018, wBot: 0.015 },
  ]);
  const mag338Stock = new THREE.Mesh(mag338StockGeo, bluedSlateMat);
  const mag338Grip = new THREE.Mesh(pistolGripMesh.geometry, rubberMat);
  mag338Grip.position.copy(pistolGripMesh.position);
  mag338Grip.rotation.copy(pistolGripMesh.rotation);
  const mag338Pad = rifleRecPad.clone();
  mag338Pad.position.z = 0.52;
  const mag338Receiver = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.048, 0.23), matteSteelMat);
  mag338Receiver.position.set(0, 0.022, -0.015);
  const mag338Barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0135, 0.72, 20), stainlessMat);
  mag338Barrel.rotation.x = Math.PI / 2;
  mag338Barrel.position.set(0, 0.023, -0.48);
  // 3-Chamber Tactical Muzzle Brake
  const mag338Brake = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.026, 0.068), matteSteelMat);
  mag338Brake.position.set(0, 0.023, -0.87);
  const mag338Bore = new THREE.Mesh(new THREE.CircleGeometry(0.0048, 12), darkBoreMat);
  mag338Bore.rotation.y = Math.PI;
  mag338Bore.position.set(0, 0.023, -0.905);
  const mag338BoxMag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.078, 0.088), matteSteelMat);
  mag338BoxMag.position.set(0, -0.052, -0.025);
  const mag338Scope = buildRifleOptic(0.031, 0.305, false);
  mag338Scope.position.set(0, 0.075, -0.038);
  const mag338BoltPivot = new THREE.Group();
  mag338BoltPivot.position.set(0.005, 0.025, 0.025);
  const mag338BoltBody = boltBody.clone();
  const mag338BoltArm = boltHandleArm.clone();
  const mag338BoltKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.026, 12), rubberMat);
  mag338BoltKnob.position.set(0.048, -0.015, 0.055);
  mag338BoltPivot.add(mag338BoltBody, mag338BoltArm, mag338BoltKnob);

  const mag338Muzzle = new THREE.Object3D();
  mag338Muzzle.position.set(0, 0.023, -0.906);

  const mag338RightArmHandle = buildArm(true, 'pistol');
  const mag338RightArm = mag338RightArmHandle.arm;
  mag338RightArm.position.copy(rifleRightRestPos);
  mag338RightArm.rotation.copy(rifleRightRestRot);
  const mag338LeftArmHandle = buildArm(false, 'underhand');
  const mag338LeftArm = mag338LeftArmHandle.arm;
  mag338LeftArm.position.set(0, -0.054, -0.26);

  magnum338Group.add(
    mag338Stock,
    mag338Grip,
    mag338Pad,
    mag338Receiver,
    mag338Barrel,
    mag338Brake,
    mag338Bore,
    mag338BoxMag,
    mag338Scope,
    mag338BoltPivot,
    mag338Muzzle,
    mag338RightArm,
    mag338LeftArm
  );
  root.add(magnum338Group);

  // ================= 2. VINTAGE DOUBLE-BARREL SHOTGUN =================
  const shotgunGroup = new THREE.Group();
  const sgStockGeo = buildLoftedGunstock([
    { z: 0.47, yTop: -0.012, yBot: -0.118, wTop: 0.021, wBot: 0.023 },
    { z: 0.34, yTop: -0.008, yBot: -0.092, wTop: 0.02, wBot: 0.021 },
    { z: 0.22, yTop: -0.006, yBot: -0.068, wTop: 0.017, wBot: 0.018 },
    { z: 0.14, yTop: -0.011, yBot: -0.054, wTop: 0.0145, wBot: 0.0155 },
    { z: 0.08, yTop: 0.004, yBot: -0.044, wTop: 0.019, wBot: 0.02 },
    { z: 0.02, yTop: 0.012, yBot: -0.036, wTop: 0.023, wBot: 0.023 },
  ]);
  const sgStock = new THREE.Mesh(sgStockGeo, walnutMat);
  const sgButtPlate = new THREE.Mesh(new THREE.BoxGeometry(0.041, 0.106, 0.014), rubberMat);
  sgButtPlate.position.set(0, -0.065, 0.476);

  const sgReceiverGeo = buildLoftedGunstock([
    { z: -0.046, yTop: 0.0235, yBot: -0.02, wTop: 0.024, wBot: 0.021 },
    { z: 0.015, yTop: 0.024, yBot: -0.021, wTop: 0.0245, wBot: 0.022 },
    { z: 0.065, yTop: 0.021, yBot: -0.022, wTop: 0.022, wBot: 0.021 },
    { z: 0.088, yTop: 0.014, yBot: -0.026, wTop: 0.018, wBot: 0.019 },
  ], 20);
  const sgReceiver = new THREE.Mesh(sgReceiverGeo, engravedSteelMat);

  const sgBolsterL = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 14, 12), bluedSteelMat);
  sgBolsterL.scale.set(0.95, 1.05, 1.25);
  sgBolsterL.position.set(-0.013, 0.015, -0.042);
  const sgBolsterR = sgBolsterL.clone();
  sgBolsterR.position.x = 0.013;

  const sgActionShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.05, 18), bluedSteelMat);
  sgActionShoulder.rotation.z = Math.PI / 2;
  sgActionShoulder.position.set(0, 0.008, -0.044);
  const sgHingePinL = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.052, 10), brassMat);
  sgHingePinL.rotation.z = Math.PI / 2;
  sgHingePinL.position.set(0, 0.004, -0.036);

  const sgTopTang = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.0085, 0.072, 12), bluedSteelMat);
  sgTopTang.rotation.x = Math.PI / 2 - 0.14;
  sgTopTang.scale.set(1.0, 1.0, 0.52);
  sgTopTang.position.set(0, 0.021, 0.065);
  const sgSafety = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.0045, 0.014), brassMat);
  sgSafety.position.set(0, 0.0235, 0.082);

  const sgTopLever = new THREE.Group();
  sgTopLever.position.set(0, 0.025, 0.032);
  const leverArm = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0042, 0.044, 10), bluedSteelMat);
  leverArm.rotation.x = Math.PI / 2;
  leverArm.scale.set(1.0, 1.0, 0.65);
  leverArm.position.set(0.0015, 0, 0.02);
  leverArm.rotation.y = 0.06;
  const leverThumb = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), bluedSteelMat);
  leverThumb.scale.set(1.15, 0.55, 1.35);
  leverThumb.position.set(0.0035, 0.001, 0.041);
  sgTopLever.add(leverArm, leverThumb);

  const sgTrigGuard = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0028, 8, 16, Math.PI * 1.1), bluedSteelMat);
  sgTrigGuard.rotation.y = Math.PI / 2;
  sgTrigGuard.rotation.z = Math.PI;
  sgTrigGuard.position.set(0, -0.026, 0.068);
  const sgTrig1 = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.019, 0.0065), brassMat);
  sgTrig1.position.set(0, -0.026, 0.062);
  const sgTrig2 = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.019, 0.0065), brassMat);
  sgTrig2.position.set(0, -0.026, 0.076);

  shotgunGroup.add(
    sgStock,
    sgButtPlate,
    sgReceiver,
    sgBolsterL,
    sgBolsterR,
    sgActionShoulder,
    sgHingePinL,
    sgTopTang,
    sgSafety,
    sgTopLever,
    sgTrigGuard,
    sgTrig1,
    sgTrig2
  );

  const sgBreakPivot = new THREE.Group();
  sgBreakPivot.position.set(0, 0.01, -0.045);

  const sgBreechBlock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.031, 0.062), bluedSteelMat);
  sgBreechBlock.position.set(0, 0.011, -0.033);
  const chamberBoreL = new THREE.Mesh(new THREE.CircleGeometry(0.0094, 14), darkBoreMat);
  chamberBoreL.position.set(-0.0128, 0.013, -0.0012);
  const chamberBoreR = chamberBoreL.clone();
  chamberBoreR.position.x = 0.0128;

  const sgBarrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0114, 0.66, 20), bluedSteelMat);
  sgBarrelL.rotation.x = Math.PI / 2;
  sgBarrelL.position.set(-0.0128, 0.013, -0.33);
  const sgBarrelR = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0114, 0.66, 20), bluedSteelMat);
  sgBarrelR.rotation.x = Math.PI / 2;
  sgBarrelR.position.set(0.0128, 0.013, -0.33);

  const boreL = new THREE.Mesh(new THREE.CircleGeometry(0.0086, 14), darkBoreMat);
  boreL.rotation.y = Math.PI;
  boreL.position.set(-0.0128, 0.013, -0.661);
  const boreR = boreL.clone();
  boreR.position.x = 0.0128;

  const sgRib = new THREE.Mesh(new THREE.BoxGeometry(0.0085, 0.0045, 0.64), matteSteelMat);
  sgRib.position.set(0, 0.028, -0.33);
  for (let p = 0; p < 14; p++) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.008, 0.016), bluedSteelMat);
    pillar.position.set(0, 0.0225, -0.05 - p * 0.044);
    sgBreakPivot.add(pillar);
  }

  const rearSightGroup = new THREE.Group();
  rearSightGroup.position.set(0, 0.0315, -0.055);
  const rearBase = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.0032, 0.014), matteSteelMat);
  rearSightGroup.add(rearBase);
  const rearBladeL = new THREE.Mesh(new THREE.BoxGeometry(0.0056, 0.0058, 0.006), bluedSteelMat);
  rearBladeL.position.set(-0.0056, 0.0032, 0);
  const rearBladeR = rearBladeL.clone();
  rearBladeR.position.x = 0.0056;
  const rearDotL = new THREE.Mesh(new THREE.CircleGeometry(0.0009, 8), tritiumDotMat);
  rearDotL.position.set(-0.0056, 0.0036, 0.0033);
  const rearDotR = rearDotL.clone();
  rearDotR.position.x = 0.0056;
  rearSightGroup.add(rearBladeL, rearBladeR, rearDotL, rearDotR);

  const sgBeadBase = new THREE.Mesh(new THREE.BoxGeometry(0.0052, 0.004, 0.018), matteSteelMat);
  sgBeadBase.position.set(0, 0.0315, -0.635);
  const sgBrassCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0028, 0.006, 12), brassMat);
  sgBrassCollar.rotation.x = Math.PI / 2;
  sgBrassCollar.position.set(0, 0.0352, -0.635);
  const sgBead = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 12, 12), fiberOpticFrontMat);
  sgBead.position.set(0, 0.0355, -0.631);

  const sgForendGeo = buildLoftedGunstock([
    { z: -0.06, yTop: 0.01, yBot: -0.023, wTop: 0.022, wBot: 0.019 },
    { z: -0.15, yTop: 0.01, yBot: -0.023, wTop: 0.023, wBot: 0.019 },
    { z: -0.25, yTop: 0.009, yBot: -0.02, wTop: 0.021, wBot: 0.016 },
    { z: -0.31, yTop: 0.007, yBot: -0.013, wTop: 0.016, wBot: 0.01 },
  ], 14);
  const sgForend = new THREE.Mesh(sgForendGeo, walnutMat);
  const sgForendTip = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), bluedSteelMat);
  sgForendTip.scale.set(1.15, 0.72, 1.35);
  sgForendTip.position.set(0, -0.003, -0.312);

  const sgMuzzle = new THREE.Object3D();
  sgMuzzle.position.set(0, 0.013, -0.665);

  const shellGroup = new THREE.Group();
  const makeShell = (xOff: number, spent = false) => {
    const s = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0088, 0.0088, spent ? 0.056 : 0.052, 12),
      shellRedMat
    );
    hull.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.0094, 0.0094, 0.014, 12), brassMat);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.022;
    s.add(hull, head);
    s.position.set(xOff, 0.013, -0.024);
    return s;
  };
  const sgShellL = makeShell(-0.0128);
  const sgShellR = makeShell(0.0128);
  shellGroup.add(sgShellL, sgShellR);

  const sgEjectL = makeShell(-0.0128, true);
  const sgEjectR = makeShell(0.0128, true);
  sgEjectL.visible = false;
  sgEjectR.visible = false;

  sgBreakPivot.add(
    sgBreechBlock,
    chamberBoreL,
    chamberBoreR,
    sgBarrelL,
    sgBarrelR,
    boreL,
    boreR,
    sgRib,
    rearSightGroup,
    sgBeadBase,
    sgBrassCollar,
    sgBead,
    sgForend,
    sgForendTip,
    sgMuzzle,
    shellGroup,
    sgEjectL,
    sgEjectR
  );

  const sgRightArmHandle = buildArm(true, 'pistol');
  const sgRightArm = sgRightArmHandle.arm;
  sgRightArm.position.set(0.0, -0.052, 0.126);
  sgRightArm.rotation.set(-0.25, 0.0, 0.0);
  const sgLeftRestPos = new THREE.Vector3(0.0, -0.042, -0.195);
  const sgLeftArmHandle = buildArm(false, 'underhand');
  const sgLeftArm = sgLeftArmHandle.arm;
  sgLeftArm.position.copy(sgLeftRestPos);

  shotgunGroup.add(sgBreakPivot, sgRightArm, sgLeftArm);
  root.add(shotgunGroup);

  // ================= 2B. TIMBERWOLF 12G PUMP SHOTGUN =================
  const pumpShotgunGroup = new THREE.Group();
  const pumpStock = new THREE.Mesh(sgStockGeo, syntheticMat);
  const pumpButt = sgButtPlate.clone();
  const pumpReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.058, 0.19), matteSteelMat);
  pumpReceiver.position.set(0, 0.012, 0.01);
  const pumpEjectBolt = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.072), stainlessMat);
  pumpEjectBolt.position.set(0.02, 0.022, 0.015);
  const pumpBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0135, 0.68, 20), bluedSteelMat);
  pumpBarrel.rotation.x = Math.PI / 2;
  pumpBarrel.position.set(0, 0.026, -0.41);
  const pumpMagTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0132, 0.0132, 0.54, 16), matteSteelMat);
  pumpMagTube.rotation.x = Math.PI / 2;
  pumpMagTube.position.set(0, -0.004, -0.34);
  const pumpTubeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 16), rubberMat);
  pumpTubeCap.rotation.x = Math.PI / 2;
  pumpTubeCap.position.set(0, -0.004, -0.615);
  const pumpBore = new THREE.Mesh(new THREE.CircleGeometry(0.0095, 14), darkBoreMat);
  pumpBore.rotation.y = Math.PI;
  pumpBore.position.set(0, 0.026, -0.751);

  const pumpRib = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.005, 0.66), matteSteelMat);
  pumpRib.position.set(0, 0.042, -0.41);
  // Ghost-ring rear sight + front hi-viz sight aligned cleanly on optical axis y=0.0455
  const pumpGhostRing = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0018, 8, 18), matteSteelMat);
  pumpGhostRing.position.set(0, 0.0455, -0.045);
  const pumpFrontBead = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 12, 12), fiberOpticFrontMat);
  pumpFrontBead.position.set(0, 0.0455, -0.725);

  const pumpSlideGroup = new THREE.Group();
  pumpSlideGroup.position.set(0, -0.005, -0.25);
  const pumpCorncob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.17, 16), rubberMat);
  pumpCorncob.rotation.x = Math.PI / 2;
  pumpSlideGroup.add(pumpCorncob);
  for (let r = -0.068; r <= 0.068; r += 0.017) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.0225, 0.002, 6, 16), syntheticMat);
    rib.position.z = r;
    pumpSlideGroup.add(rib);
  }
  const pumpLeftArmHandle = buildArm(false, 'underhand');
  const pumpLeftArm = pumpLeftArmHandle.arm;
  pumpLeftArm.position.set(0, -0.036, 0.01);
  pumpSlideGroup.add(pumpLeftArm);

  const pumpRightArmHandle = buildArm(true, 'pistol');
  const pumpRightArm = pumpRightArmHandle.arm;
  pumpRightArm.position.set(0, -0.052, 0.126);
  pumpRightArm.rotation.set(-0.25, 0, 0);

  const pumpMuzzle = new THREE.Object3D();
  pumpMuzzle.position.set(0, 0.026, -0.752);

  pumpShotgunGroup.add(
    pumpStock,
    pumpButt,
    pumpReceiver,
    pumpEjectBolt,
    pumpBarrel,
    pumpMagTube,
    pumpTubeCap,
    pumpBore,
    pumpRib,
    pumpGhostRing,
    pumpFrontBead,
    pumpSlideGroup,
    pumpRightArm,
    pumpMuzzle
  );
  root.add(pumpShotgunGroup);

  // ================= 2C. APEX 70LB COMPOUND BOW =================
  const bowGroup = new THREE.Group();
  // Cutout aluminum riser
  const bowRiser = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.38, 0.052), camoMat);
  const bowGrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.044), rubberMat);
  bowGrip.position.set(0, -0.03, 0.012);
  const bowSightHousing = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0035, 8, 20), matteSteelMat);
  bowSightHousing.position.set(-0.042, 0.075, -0.07);
  const bowSightArm = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.009, 0.065), matteSteelMat);
  bowSightArm.position.set(-0.022, 0.075, -0.04);
  const pinGreen = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 8, 8), greenFiberMat);
  pinGreen.position.set(-0.042, 0.079, -0.07);
  const pinAmber = new THREE.Mesh(new THREE.SphereGeometry(0.002, 8, 8), fiberOpticFrontMat);
  pinAmber.position.set(-0.042, 0.072, -0.07);
  const bowArrowRest = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.003, 8, 16), rubberMat);
  bowArrowRest.position.set(-0.03, 0.025, -0.018);

  // Quad split limbs + dual eccentric cam wheels
  const bowLimbTop = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.25, 0.014), matteSteelMat);
  bowLimbTop.position.set(0, 0.28, 0.045);
  bowLimbTop.rotation.x = -0.36;
  const bowLimbBot = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.25, 0.014), matteSteelMat);
  bowLimbBot.position.set(0, -0.28, 0.045);
  bowLimbBot.rotation.x = 0.36;
  const bowCamTop = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.014, 16), brassMat);
  bowCamTop.rotation.z = Math.PI / 2;
  bowCamTop.position.set(0, 0.38, 0.088);
  const bowCamBot = bowCamTop.clone();
  bowCamBot.position.set(0, -0.38, 0.088);

  // Dynamic upper & lower bowstring halves anchored at nock point
  const bowStringTopPivot = new THREE.Group();
  bowStringTopPivot.position.set(0, 0.38, 0.098);
  const bowStringTop = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.36, 6), bowStringMat);
  bowStringTop.position.y = -0.18;
  bowStringTopPivot.add(bowStringTop);

  const bowStringBotPivot = new THREE.Group();
  bowStringBotPivot.position.set(0, -0.38, 0.098);
  const bowStringBot = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.41, 6), bowStringMat);
  bowStringBot.position.y = 0.205;
  bowStringBotPivot.add(bowStringBot);

  // Nocked Carbon Broadhead Arrow
  const bowArrow = new THREE.Group();
  bowArrow.position.set(-0.028, 0.026, -0.16);
  const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.62, 10), matteSteelMat);
  arrowShaft.rotation.x = Math.PI / 2;
  const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.042, 4), stainlessMat);
  arrowHead.rotation.x = -Math.PI / 2;
  arrowHead.position.z = -0.32;
  const arrowFletch1 = new THREE.Mesh(new THREE.BoxGeometry(0.0015, 0.018, 0.045), greenFiberMat);
  arrowFletch1.position.set(0, 0.009, 0.26);
  const arrowFletch2 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.0015, 0.045), fiberOpticFrontMat);
  arrowFletch2.position.set(0, -0.005, 0.26);
  bowArrow.add(arrowShaft, arrowHead, arrowFletch1, arrowFletch2);

  const bowMuzzle = new THREE.Object3D();
  bowMuzzle.position.set(-0.028, 0.026, -0.49);

  const bowLeftArmHandle = buildArm(false, 'pistol');
  const bowLeftArm = bowLeftArmHandle.arm;
  bowLeftArm.position.set(0.018, -0.032, 0.015);
  bowLeftArm.rotation.set(0, 0.15, 0.05);

  const bowRightRestPos = new THREE.Vector3(-0.02, 0.022, 0.14);
  const bowRightArmHandle = buildArm(true, 'pistol');
  const bowRightArm = bowRightArmHandle.arm;
  bowRightArm.position.copy(bowRightRestPos);
  bowRightArm.rotation.set(-0.2, 0.35, -0.9);

  bowGroup.add(
    bowRiser,
    bowGrip,
    bowSightHousing,
    bowSightArm,
    pinGreen,
    pinAmber,
    bowArrowRest,
    bowLimbTop,
    bowLimbBot,
    bowCamTop,
    bowCamBot,
    bowStringTopPivot,
    bowStringBotPivot,
    bowArrow,
    bowMuzzle,
    bowLeftArm,
    bowRightArm
  );
  root.add(bowGroup);

  // ================= 3. FIELD BINOCULARS =================
  const binoGroup = new THREE.Group();
  const binoBodyL = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.15, 16), syntheticMat);
  binoBodyL.rotation.x = Math.PI / 2;
  binoBodyL.position.set(-0.038, 0, -0.02);
  const binoBodyR = binoBodyL.clone();
  binoBodyR.position.x = 0.038;

  const binoObjBellL = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.04, 16), rubberMat);
  binoObjBellL.rotation.x = Math.PI / 2;
  binoObjBellL.position.set(-0.038, 0, -0.095);
  const binoObjBellR = binoObjBellL.clone();
  binoObjBellR.position.x = 0.038;
  const binoObjGlassL = new THREE.Mesh(new THREE.CircleGeometry(0.024, 16), lensMat);
  binoObjGlassL.rotation.y = Math.PI;
  binoObjGlassL.position.set(-0.038, 0, -0.116);
  const binoObjGlassR = binoObjGlassL.clone();
  binoObjGlassR.position.x = 0.038;

  const binoEyepieceL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.021, 0.035, 14), matteSteelMat);
  binoEyepieceL.rotation.x = Math.PI / 2;
  binoEyepieceL.position.set(-0.038, 0, 0.065);
  const binoEyepieceR = binoEyepieceL.clone();
  binoEyepieceR.position.x = 0.038;

  const binoBridgeTop = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.012, 0.04), matteSteelMat);
  binoBridgeTop.position.set(0, 0.012, -0.01);
  const binoBridgeBot = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.012, 0.04), matteSteelMat);
  binoBridgeBot.position.set(0, -0.012, -0.01);
  const binoFocusWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 14), rubberMat);
  binoFocusWheel.position.set(0, 0.024, -0.01);

  const binoArmLHandle = buildArm(false, 'pistol');
  const binoArmL = binoArmLHandle.arm;
  binoArmL.position.set(-0.056, -0.014, -0.01);
  binoArmL.rotation.set(-0.08, -0.12, 0.14);
  const binoArmRHandle = buildArm(true, 'pistol');
  const binoArmR = binoArmRHandle.arm;
  binoArmR.position.set(0.056, -0.014, -0.01);
  binoArmR.rotation.set(-0.08, 0.12, -0.14);

  binoGroup.add(
    binoBodyL,
    binoBodyR,
    binoObjBellL,
    binoObjBellR,
    binoObjGlassL,
    binoObjGlassR,
    binoEyepieceL,
    binoEyepieceR,
    binoBridgeTop,
    binoBridgeBot,
    binoFocusWheel,
    binoArmL,
    binoArmR
  );
  root.add(binoGroup);

  // ================= 4. ANIMAL CALLER =================
  const callerGroup = new THREE.Group();
  const callerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.14, 14), walnutMat);
  callerTube.rotation.x = Math.PI / 2.2;
  const callerReed = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.04, 12), brassMat);
  callerReed.rotation.x = Math.PI / 2.2;
  callerReed.position.set(0, 0.015, 0.075);
  const callerArmHandle = buildArm(true, 'pistol');
  const callerArm = callerArmHandle.arm;
  callerArm.position.set(0.0, -0.008, 0.01);
  callerArm.rotation.set(-0.1, 0.08, -0.08);
  callerGroup.add(callerTube, callerReed, callerArm);
  root.add(callerGroup);

  // ================= 5. WILDERNESS DSLR CAMERA =================
  const cameraGroup = new THREE.Group();
  const camBodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.085, 0.06), syntheticMat);
  const camGripBump = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.075, 0.038), rubberMat);
  camGripBump.position.set(0.056, -0.002, 0.015);
  const camPrismHump = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.018, 0.042), syntheticMat);
  camPrismHump.position.set(0, 0.051, -0.005);
  const camHotShoe = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.003, 0.018), matteSteelMat);
  camHotShoe.position.set(0, 0.044, -0.005);
  const camModeDial = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 14), matteSteelMat);
  camModeDial.position.set(0.038, 0.046, -0.008);
  const camShutterBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.007, 12), stainlessMat);
  camShutterBtn.position.set(0.052, 0.046, 0.012);

  const camLensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.11, 20), bluedSteelMat);
  camLensBarrel.rotation.x = Math.PI / 2;
  camLensBarrel.position.set(0, -0.005, -0.065);
  const camLensFocusRing = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.028, 20, 1, true), rubberMat);
  camLensFocusRing.rotation.x = Math.PI / 2;
  camLensFocusRing.position.set(0, -0.005, -0.09);
  const camGlassFront = new THREE.Mesh(new THREE.CircleGeometry(0.03, 20), lensMat);
  camGlassFront.rotation.y = Math.PI;
  camGlassFront.position.set(0, -0.005, -0.121);

  const camArmLHandle = buildArm(false, 'pistol');
  const camArmL = camArmLHandle.arm;
  camArmL.position.set(-0.064, -0.014, 0.005);
  camArmL.rotation.set(-0.08, -0.14, 0.14);
  const camArmRHandle = buildArm(true, 'pistol');
  const camArmR = camArmRHandle.arm;
  camArmR.position.set(0.064, -0.014, 0.005);
  camArmR.rotation.set(-0.08, 0.14, -0.14);

  cameraGroup.add(
    camBodyMesh,
    camGripBump,
    camPrismHump,
    camHotShoe,
    camModeDial,
    camShutterBtn,
    camLensBarrel,
    camLensFocusRing,
    camGlassFront,
    camArmL,
    camArmR
  );
  root.add(cameraGroup);

  // ================= 6. SMARTPHONE IN HAND =================
  const phoneGroup = new THREE.Group();
  const phoneChassis = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.148, 0.012), syntheticMat);
  const phoneScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.068, 0.134),
    new THREE.MeshBasicMaterial({ color: 0x16241a })
  );
  phoneScreen.position.z = 0.007;
  const phoneArmHandle = buildArm(true, 'pistol');
  const phoneArm = phoneArmHandle.arm;
  phoneArm.position.set(0.022, -0.04, 0.015);
  phoneArm.rotation.set(-0.18, 0.06, -0.08);
  phoneGroup.add(phoneChassis, phoneScreen, phoneArm);
  root.add(phoneGroup);

  // ================= 7. CONSUMABLE / FIELD SPRAY BOTTLE =================
  const consumableGroup = new THREE.Group();
  const bottleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.11, 16), camoMat);
  const bottleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.018, 0.024, 14), matteSteelMat);
  bottleNeck.position.y = 0.065;
  const bottleNozzle = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.02, 0.032), brassMat);
  bottleNozzle.position.set(0, 0.082, -0.006);
  const consArmHandle = buildArm(true, 'pistol');
  const consArm = consArmHandle.arm;
  consArm.position.set(0.015, -0.024, 0.014);
  consArm.rotation.set(-0.15, 0.08, -0.08);
  consumableGroup.add(bottleBody, bottleNeck, bottleNozzle, consArm);
  root.add(consumableGroup);

  const allArmHandles: { handle: ArmHandle; parentGroup: THREE.Group }[] = [
    { handle: rifleRightArmHandle, parentGroup: rifleGroup },
    { handle: rifleLeftArmHandle, parentGroup: rifleGroup },
    { handle: leverRightArmHandle, parentGroup: leverRifleGroup },
    { handle: leverLeftArmHandle, parentGroup: leverRifleGroup },
    { handle: mag338RightArmHandle, parentGroup: magnum338Group },
    { handle: mag338LeftArmHandle, parentGroup: magnum338Group },
    { handle: sgRightArmHandle, parentGroup: shotgunGroup },
    { handle: sgLeftArmHandle, parentGroup: shotgunGroup },
    { handle: pumpLeftArmHandle, parentGroup: pumpSlideGroup },
    { handle: pumpRightArmHandle, parentGroup: pumpShotgunGroup },
    { handle: bowLeftArmHandle, parentGroup: bowGroup },
    { handle: bowRightArmHandle, parentGroup: bowGroup },
    { handle: binoArmLHandle, parentGroup: binoGroup },
    { handle: binoArmRHandle, parentGroup: binoGroup },
    { handle: callerArmHandle, parentGroup: callerGroup },
    { handle: camArmLHandle, parentGroup: cameraGroup },
    { handle: camArmRHandle, parentGroup: cameraGroup },
    { handle: phoneArmHandle, parentGroup: phoneGroup },
    { handle: consArmHandle, parentGroup: consumableGroup },
  ];

  const _shoulderRightCam = new THREE.Vector3(0.32, -0.34, 0.14);
  const _shoulderLeftCam = new THREE.Vector3(-0.28, -0.34, 0.14);
  const _tmpAnchor = new THREE.Vector3();
  const _tmpInvQ = new THREE.Quaternion();
  const _tmpZ = new THREE.Vector3();
  const _tmpX = new THREE.Vector3();
  const _tmpY = new THREE.Vector3();
  const _tmpUp = new THREE.Vector3(0, 1, 0);
  const _tmpMat = new THREE.Matrix4();

  const alignForearmToShoulder = (handle: ArmHandle, parentGroup: THREE.Group) => {
    const targetCam = handle.isRight ? _shoulderRightCam : _shoulderLeftCam;
    _tmpAnchor.copy(targetCam).sub(root.position);
    _tmpInvQ.copy(root.quaternion).invert();
    _tmpAnchor.applyQuaternion(_tmpInvQ);

    // Handle 1 or 2 levels (e.g. pumpLeftArm inside pumpSlideGroup inside pumpShotgunGroup)
    if (parentGroup.parent && parentGroup.parent !== root) {
      _tmpAnchor.sub(parentGroup.parent.position);
      _tmpInvQ.copy(parentGroup.parent.quaternion).invert();
      _tmpAnchor.applyQuaternion(_tmpInvQ);
    }

    _tmpAnchor.sub(parentGroup.position);
    _tmpInvQ.copy(parentGroup.quaternion).invert();
    _tmpAnchor.applyQuaternion(_tmpInvQ);

    _tmpAnchor.sub(handle.arm.position);
    _tmpInvQ.copy(handle.arm.quaternion).invert();
    _tmpAnchor.applyQuaternion(_tmpInvQ);

    _tmpZ.copy(_tmpAnchor).sub(handle.forearm.position);
    if (_tmpZ.lengthSq() < 0.0001) return;
    _tmpZ.normalize();

    _tmpX.crossVectors(_tmpUp, _tmpZ);
    if (_tmpX.lengthSq() < 0.0001) _tmpX.set(1, 0, 0);
    else _tmpX.normalize();
    _tmpY.crossVectors(_tmpZ, _tmpX).normalize();

    _tmpMat.makeBasis(_tmpX, _tmpY, _tmpZ);
    handle.forearm.quaternion.setFromRotationMatrix(_tmpMat);
  };

  // Muzzle flash glow mesh
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), flashMat);
  muzzleFlash.scale.set(1, 1, 2.2);
  root.add(muzzleFlash);

  let visualMode: ActiveEquipmentVisual = 'rifle_walnut';
  let isAds = false;
  let adsBlend = 0;
  let bowDrawBlend = 0;
  let recoilAmt = 0;
  let boltTimer = 0;
  let leverTimer = 0;
  let pumpTimer = 0;
  let reloadTimer = 0;
  let reloadDuration = 1.85;
  let reloadMode: ReloadAnimKind = 'rifle';
  let callTimer = 0;
  let switchDip = 0;
  let flashTimer = 0;

  const basePos = new THREE.Vector3(0.2, -0.185, -0.38);
  const scopeAdsPos = new THREE.Vector3(0.0, -0.073, -0.26);
  const shotgunAdsPos = new THREE.Vector3(0.0, -0.0455, -0.30);
  const bowHipPos = new THREE.Vector3(0.24, -0.12, -0.44);
  const bowAdsPos = new THREE.Vector3(0.042, -0.074, -0.42);
  const curPos = basePos.clone();
  const targetPosVec = new THREE.Vector3();

  const setVisual = (mode: ActiveEquipmentVisual) => {
    if (visualMode !== mode) {
      switchDip = 1.0;
    }
    visualMode = mode;
    const isTikka =
      mode === 'rifle_walnut' ||
      mode === 'rifle_synthetic' ||
      mode === 'rifle_camo' ||
      mode === 'rifle_blued';
    rifleGroup.visible = isTikka;
    if (isTikka) {
      const mat =
        mode === 'rifle_synthetic'
          ? syntheticMat
          : mode === 'rifle_camo'
          ? camoMat
          : mode === 'rifle_blued'
          ? bluedSlateMat
          : walnutMat;
      rifleStockMesh.material = mat;
      pistolGripMesh.material = mat;
    }
    leverRifleGroup.visible = mode === 'rifle_lever';
    magnum338Group.visible = mode === 'rifle_338';
    shotgunGroup.visible = mode === 'shotgun';
    pumpShotgunGroup.visible = mode === 'shotgun_pump';
    bowGroup.visible = mode === 'bow_compound';
    binoGroup.visible = mode === 'binoculars';
    callerGroup.visible = mode === 'caller';
    cameraGroup.visible = mode === 'camera';
    phoneGroup.visible = mode === 'phone';
    consumableGroup.visible = mode === 'consumable';
  };

  setVisual('rifle_walnut');

  const triggerShoot = (kind: ShootAnimKind) => {
    const isBow = kind === 'bow' || visualMode === 'bow_compound';
    recoilAmt = isBow ? 0.35 : 1.0;
    flashTimer = isBow ? 0 : 0.065;
    if (kind === true || kind === 'bolt') {
      boltTimer = 0.85;
    } else if (kind === 'lever') {
      leverTimer = 0.62;
    } else if (kind === 'pump') {
      pumpTimer = 0.54;
    } else if (isBow) {
      bowDrawBlend = 0;
    }
  };

  const triggerReload = (kind: ReloadAnimKind) => {
    reloadMode = kind;
    if (kind === true || kind === 'shotgun') {
      reloadDuration = 1.65;
    } else if (kind === 'bow') {
      reloadDuration = 0.85;
    } else if (kind === 'pump') {
      reloadDuration = 1.45;
    } else if (kind === 'lever') {
      reloadDuration = 1.55;
    } else {
      reloadDuration = 1.85;
    }
    reloadTimer = reloadDuration;
  };

  const triggerCaller = () => {
    callTimer = 0.85;
  };

  const setAiming = (ads: boolean) => {
    isAds = ads;
  };

  const getAdsBlend = () => adsBlend;

  const update = (
    dt: number,
    moveSpeed: number,
    isSprinting: boolean,
    isCrouching: boolean,
    swayPhase: number
  ) => {
    recoilAmt = Math.max(0, recoilAmt - dt * 5.2);
    switchDip = Math.max(0, switchDip - dt * 4.5);
    flashTimer = Math.max(0, flashTimer - dt);

    const effectiveAds = isAds && reloadTimer <= 0;
    adsBlend = THREE.MathUtils.lerp(adsBlend, effectiveAds ? 1 : 0, 1 - Math.exp(-15 * dt));

    const isScopeOpticWeapon =
      visualMode === 'rifle_walnut' ||
      visualMode === 'rifle_synthetic' ||
      visualMode === 'rifle_camo' ||
      visualMode === 'rifle_blued' ||
      visualMode === 'rifle_lever' ||
      visualMode === 'rifle_338' ||
      visualMode === 'binoculars' ||
      visualMode === 'camera';

    root.visible =
      visualMode !== 'none' && !(isScopeOpticWeapon && isAds && adsBlend > 0.2 && reloadTimer <= 0);

    // Muzzle flash
    if (flashTimer > 0 && root.visible && visualMode !== 'bow_compound') {
      flashMat.opacity = (flashTimer / 0.065) * 0.9;
      muzzleFlash.visible = true;
      muzzleFlash.position.set(isAds ? 0 : 0.2, isAds ? -0.025 : -0.145, -1.04);
    } else {
      muzzleFlash.visible = false;
    }

    // Target pose
    const hipOrigin = visualMode === 'bow_compound' ? bowHipPos : basePos;
    const adsTarget =
      visualMode === 'shotgun' || visualMode === 'shotgun_pump'
        ? shotgunAdsPos
        : visualMode === 'bow_compound'
        ? bowAdsPos
        : scopeAdsPos;

    let tx = THREE.MathUtils.lerp(hipOrigin.x, adsTarget.x, adsBlend);
    let ty = THREE.MathUtils.lerp(hipOrigin.y, adsTarget.y, adsBlend) - switchDip * 0.18;
    let tz = THREE.MathUtils.lerp(hipOrigin.z, adsTarget.z, adsBlend) + recoilAmt * 0.09;

    const sprintingTuck = isSprinting && !effectiveAds && reloadTimer <= 0;
    if (sprintingTuck && visualMode !== 'phone') {
      tx -= 0.058;
      ty += 0.026;
      tz += 0.105;
    }

    if (visualMode === 'phone') {
      tx = 0.14;
      ty = -0.13;
      tz = -0.28;
    } else if (visualMode === 'consumable') {
      tx = 0.19;
      ty = -0.16;
      tz = -0.34;
    } else if (visualMode === 'caller' && callTimer > 0) {
      callTimer = Math.max(0, callTimer - dt);
      const lift = Math.sin((callTimer / 0.85) * Math.PI);
      tx -= lift * 0.15;
      ty += lift * 0.09;
    }

    const breathAmp = effectiveAds ? 0.0007 : 0.0036;
    const bobAmp = moveSpeed > 0.2 ? (isSprinting ? 0.012 : isCrouching ? 0.0045 : 0.0085) : 0;
    ty += Math.abs(Math.sin(swayPhase)) * bobAmp * 0.9 + Math.cos(performance.now() * 0.0021) * breathAmp;

    const damp = 1 - Math.exp(-14 * dt);
    targetPosVec.set(tx, ty, tz);
    curPos.lerp(targetPosVec, damp);
    root.position.copy(curPos);

    const targetRotX = recoilAmt * 0.14 + (sprintingTuck ? -0.13 : 0);
    const targetRotY = sprintingTuck ? 0.54 : 0;
    const targetRotZ = sprintingTuck ? 0.14 : visualMode === 'bow_compound' ? THREE.MathUtils.lerp(0.18, 0.04, adsBlend) : 0;
    root.rotation.x = THREE.MathUtils.lerp(root.rotation.x, targetRotX, damp);
    root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, targetRotY, damp);
    root.rotation.z = THREE.MathUtils.lerp(root.rotation.z, targetRotZ, damp);

    // Bolt cycling animation (.243/.308 & .338)
    let boltOpenAmt = 0;
    let boltBackAmt = 0;
    let rightHandReach = 0;
    if (boltTimer > 0) {
      boltTimer = Math.max(0, boltTimer - dt);
      const p = 1 - boltTimer / 0.85;
      rightHandReach =
        p < 0.22
          ? Math.sin((p / 0.22) * (Math.PI * 0.5))
          : p < 0.82
          ? 1.0
          : Math.cos(((p - 0.82) / 0.18) * (Math.PI * 0.5));
      if (p > 0.18 && p < 0.86) {
        const sub = (p - 0.18) / 0.68;
        boltOpenAmt = Math.sin(Math.min(1, sub * 3.2) * Math.PI * 0.5);
        if (sub > 0.72) boltOpenAmt *= Math.max(0, 1 - (sub - 0.72) / 0.28);
        boltBackAmt = Math.sin(sub * Math.PI);
        if (sub > 0.3 && sub < 0.78 && rifleGroup.visible) {
          brassCasing.visible = true;
          const e = (sub - 0.3) / 0.48;
          brassCasing.position.set(0.03 + e * 0.24, 0.03 + Math.sin(e * Math.PI) * 0.14, 0.02 - e * 0.05);
          brassCasing.rotation.set(e * 8, e * 6, e * 5);
        } else {
          brassCasing.visible = false;
        }
      } else {
        brassCasing.visible = false;
      }
    } else {
      brassCasing.visible = false;
    }

    // Lever-action swing animation (.45-70)
    if (leverTimer > 0) {
      leverTimer = Math.max(0, leverTimer - dt);
      const lp = Math.sin((1 - leverTimer / 0.62) * Math.PI);
      leverLoopPivot.rotation.x = lp * 0.82;
      leverHammer.rotation.x = -0.35 - lp * 0.65;
    } else {
      leverLoopPivot.rotation.x = 0;
      leverHammer.rotation.x = -0.35;
    }

    // Pump-action rack animation (12G Pump)
    let pumpSlideAmt = 0;
    if (pumpTimer > 0) {
      pumpTimer = Math.max(0, pumpTimer - dt);
      pumpSlideAmt = Math.sin((1 - pumpTimer / 0.54) * Math.PI);
    }
    pumpSlideGroup.position.set(0, -0.005, -0.25 + pumpSlideAmt * 0.115);

    // Compound bow draw & string pull
    const targetDraw = visualMode === 'bow_compound' && effectiveAds ? 1 : 0;
    bowDrawBlend = THREE.MathUtils.lerp(bowDrawBlend, targetDraw, 1 - Math.exp(-8 * dt));
    const drawZ = bowDrawBlend * 0.24;
    bowArrow.position.z = -0.16 + drawZ;
    bowStringTopPivot.rotation.x = bowDrawBlend * 0.58;
    bowStringBotPivot.rotation.x = -bowDrawBlend * 0.55;
    const stringScale = 1 + bowDrawBlend * 0.16;
    bowStringTopPivot.scale.y = stringScale;
    bowStringBotPivot.scale.y = stringScale;
    bowRightArm.position.set(
      bowRightRestPos.x,
      bowRightRestPos.y + bowDrawBlend * 0.005,
      bowRightRestPos.z + drawZ
    );

    // Reload animations
    if (reloadTimer > 0) {
      reloadTimer = Math.max(0, reloadTimer - dt);
      const rp = 1 - reloadTimer / reloadDuration;
      const isDoubleBreak = reloadMode === true || reloadMode === 'shotgun';

      if (isDoubleBreak) {
        const openEnvelope =
          rp < 0.22 ? rp / 0.22 : rp < 0.78 ? 1.0 : Math.max(0, 1 - (rp - 0.78) / 0.22);
        const smoothOpen = Math.sin(openEnvelope * Math.PI * 0.5);

        sgBreakPivot.rotation.x = -smoothOpen * 0.68;
        sgTopLever.rotation.y = smoothOpen * 0.52;
        shotgunGroup.rotation.z = smoothOpen * 0.18;
        shotgunGroup.rotation.y = smoothOpen * 0.12;
        shotgunGroup.position.y = -smoothOpen * 0.02;

        if (rp > 0.16 && rp < 0.52) {
          const ej = (rp - 0.16) / 0.36;
          sgEjectL.visible = true;
          sgEjectR.visible = true;
          sgEjectL.position.set(-0.014 - ej * 0.065, 0.016 + Math.sin(ej * Math.PI) * 0.14, 0.004 + ej * 0.34);
          sgEjectR.position.set(0.014 + ej * 0.065, 0.016 + Math.sin(ej * Math.PI) * 0.13, 0.004 + ej * 0.32);
          sgEjectL.rotation.set(-ej * 5, ej * 2, -ej * 3);
          sgEjectR.rotation.set(-ej * 5, -ej * 2, ej * 3);
        } else {
          sgEjectL.visible = false;
          sgEjectR.visible = false;
        }

        if (rp < 0.44) {
          shellGroup.visible = false;
        } else if (rp < 0.78) {
          shellGroup.visible = true;
          const ins = (rp - 0.44) / 0.34;
          const easeIn = 1 - Math.pow(1 - ins, 2);
          shellGroup.position.set(0, (1 - easeIn) * 0.022, (1 - easeIn) * 0.125);
          sgLeftArm.position.set(
            sgLeftRestPos.x + Math.sin(ins * Math.PI) * 0.032,
            sgLeftRestPos.y + Math.sin(ins * Math.PI) * 0.042,
            sgLeftRestPos.z + Math.sin(ins * Math.PI) * 0.115
          );
        } else {
          shellGroup.visible = true;
          shellGroup.position.set(0, 0, 0);
          sgLeftArm.position.copy(sgLeftRestPos);
        }
      } else if (reloadMode === 'bow') {
        const arc = Math.sin(rp * Math.PI);
        bowGroup.rotation.z = arc * 0.25;
        bowArrow.visible = rp > 0.35;
        bowArrow.position.y = 0.026 + (1 - Math.min(1, rp * 1.4)) * 0.05;
      } else if (reloadMode === 'pump' || reloadMode === 'lever') {
        const cant = Math.sin(rp * Math.PI);
        pumpShotgunGroup.rotation.z = cant * 0.28;
        pumpShotgunGroup.rotation.x = cant * 0.1;
        leverRifleGroup.rotation.z = cant * 0.28;
        leverRifleGroup.rotation.y = cant * 0.14;
        if (rp > 0.65 && reloadMode === 'pump') {
          pumpSlideGroup.position.z = -0.25 + Math.sin(((rp - 0.65) / 0.35) * Math.PI) * 0.11;
        }
      } else {
        const cantEnv =
          rp < 0.15 ? rp / 0.15 : rp < 0.88 ? 1.0 : Math.max(0, 1 - (rp - 0.88) / 0.12);
        const cant = Math.sin(cantEnv * Math.PI * 0.5);
        rifleGroup.rotation.z = cant * 0.32;
        rifleGroup.rotation.y = cant * 0.16;
        rifleGroup.rotation.x = cant * 0.08;
        magnum338Group.rotation.copy(rifleGroup.rotation);

        if (rp < 0.22) {
          const b = rp / 0.22;
          boltOpenAmt = Math.min(1, b * 1.4);
          boltBackAmt = b;
          rightHandReach = Math.sin(Math.min(1, b * 1.3) * Math.PI * 0.5);
        } else if (rp < 0.74) {
          boltOpenAmt = 1;
          boltBackAmt = 1;
          rightHandReach = rp < 0.32 ? 1 - (rp - 0.22) / 0.1 : rp > 0.66 ? (rp - 0.66) / 0.08 : 0;
        } else if (rp < 0.92) {
          const c = (rp - 0.74) / 0.18;
          boltBackAmt = Math.max(0, 1 - c);
          boltOpenAmt = c < 0.65 ? 1 : Math.max(0, 1 - (c - 0.65) / 0.35);
          rightHandReach = c < 0.7 ? 1 : Math.max(0, 1 - (c - 0.7) / 0.3);
        }

        if (rp < 0.16) {
          rifleMag.position.set(0, -0.044, -0.025);
          rifleLeftArm.position.copy(rifleLeftRestPos);
        } else if (rp < 0.45) {
          const d = (rp - 0.16) / 0.29;
          rifleMag.position.set(0, -0.044 - d * 0.19, -0.025 + d * 0.05);
          rifleMag.rotation.x = d * 0.28;
          rifleLeftArm.position.set(
            rifleLeftRestPos.x + d * 0.024,
            rifleLeftRestPos.y - d * 0.08,
            rifleLeftRestPos.z + d * 0.1
          );
        } else if (rp < 0.73) {
          const u = (rp - 0.45) / 0.28;
          const easeU = 1 - Math.pow(1 - u, 2);
          rifleMag.position.set(0, -0.234 + easeU * 0.19, 0.025 - easeU * 0.05);
          rifleMag.rotation.x = (1 - easeU) * 0.28;
          rifleLeftArm.position.set(
            rifleLeftRestPos.x + (1 - easeU) * 0.024,
            rifleLeftRestPos.y - (1 - easeU) * 0.08,
            rifleLeftRestPos.z + (1 - easeU) * 0.1
          );
        } else {
          rifleMag.position.set(0, -0.044, -0.025);
          rifleMag.rotation.x = 0;
          rifleLeftArm.position.copy(rifleLeftRestPos);
        }
        mag338BoxMag.position.y = rifleMag.position.y - 0.008;
      }
    } else {
      sgBreakPivot.rotation.x = 0;
      sgTopLever.rotation.y = 0;
      shellGroup.visible = true;
      shellGroup.position.set(0, 0, 0);
      sgEjectL.visible = false;
      sgEjectR.visible = false;
      sgLeftArm.position.copy(sgLeftRestPos);
      shotgunGroup.rotation.set(0, 0, 0);
      shotgunGroup.position.set(0, 0, 0);

      pumpShotgunGroup.rotation.set(0, 0, 0);
      leverRifleGroup.rotation.set(0, 0, 0);
      bowGroup.rotation.set(0, 0, 0);
      bowArrow.visible = true;
      bowArrow.position.y = 0.026;

      rifleMag.position.set(0, -0.044, -0.025);
      rifleMag.rotation.x = 0;
      mag338BoxMag.position.set(0, -0.052, -0.025);
      rifleLeftArm.position.copy(rifleLeftRestPos);
      rifleGroup.rotation.set(0, 0, 0);
      magnum338Group.rotation.set(0, 0, 0);
    }

    boltGroup.rotation.z = -boltOpenAmt * 0.98;
    boltGroup.position.z = 0.02 + boltBackAmt * 0.105;
    mag338BoltPivot.rotation.z = boltGroup.rotation.z;
    mag338BoltPivot.position.z = 0.025 + boltBackAmt * 0.105;

    if (rightHandReach > 0.001) {
      const boltTargetX = 0.048 + boltOpenAmt * 0.01;
      const boltTargetY = 0.01 + boltOpenAmt * 0.028;
      const boltTargetZ = 0.078 + boltBackAmt * 0.105;
      rifleRightArm.position.set(
        THREE.MathUtils.lerp(rifleRightRestPos.x, boltTargetX, rightHandReach),
        THREE.MathUtils.lerp(rifleRightRestPos.y, boltTargetY, rightHandReach),
        THREE.MathUtils.lerp(rifleRightRestPos.z, boltTargetZ, rightHandReach)
      );
      rifleRightArm.rotation.set(
        THREE.MathUtils.lerp(rifleRightRestRot.x, -0.12, rightHandReach),
        THREE.MathUtils.lerp(rifleRightRestRot.y, -0.06, rightHandReach),
        THREE.MathUtils.lerp(rifleRightRestRot.z, -0.35 - boltOpenAmt * 0.2, rightHandReach)
      );
      mag338RightArm.position.copy(rifleRightArm.position);
      mag338RightArm.rotation.copy(rifleRightArm.rotation);
    } else {
      rifleRightArm.position.copy(rifleRightRestPos);
      rifleRightArm.rotation.copy(rifleRightRestRot);
      mag338RightArm.position.copy(rifleRightRestPos);
      mag338RightArm.rotation.copy(rifleRightRestRot);
    }

    for (const item of allArmHandles) {
      const visible =
        item.parentGroup.visible ||
        (item.parentGroup === pumpSlideGroup && pumpShotgunGroup.visible);
      if (visible) {
        alignForearmToShoulder(item.handle, item.parentGroup);
      }
    }
  };

  const getMuzzleWorldPos = (out: THREE.Vector3) => {
    if (shotgunGroup.visible) return sgMuzzle.getWorldPosition(out);
    if (pumpShotgunGroup.visible) return pumpMuzzle.getWorldPosition(out);
    if (leverRifleGroup.visible) return leverMuzzle.getWorldPosition(out);
    if (magnum338Group.visible) return mag338Muzzle.getWorldPosition(out);
    if (bowGroup.visible) return bowMuzzle.getWorldPosition(out);
    return rifleMuzzle.getWorldPosition(out);
  };

  return {
    root,
    setVisual,
    triggerShoot,
    triggerReload,
    triggerCaller,
    setAiming,
    getAdsBlend,
    update,
    getMuzzleWorldPos,
  };
}
