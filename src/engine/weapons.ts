import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';

export type ActiveEquipmentVisual =
  | 'rifle_walnut'
  | 'rifle_synthetic'
  | 'shotgun'
  | 'binoculars'
  | 'caller'
  | 'camera'
  | 'consumable'
  | 'phone'
  | 'none';

export interface WeaponRigHandles {
  root: THREE.Group;
  setVisual: (mode: ActiveEquipmentVisual) => void;
  triggerShoot: (isBoltRifle: boolean) => void;
  triggerReload: (isShotgun: boolean) => void;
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
      const cosT = Math.cos(t); // top = +1, bottom = -1
      const sinT = Math.sin(t); // right = +1, left = -1

      const blendTop = cosT * 0.5 + 0.5;
      const rx = THREE.MathUtils.lerp(st.wBot, st.wTop, blendTop);

      // Soft superellipse rounding (pow 0.78) gives authentic sculpted oval stock shoulders
      const sy = Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.78);
      const sx = Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.82);

      let vx = sx * rx;
      const vy = cy + sy * ry;

      // Subtle Monte Carlo cheekpiece swell on left (-X) side when present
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

  // Cap rear & front ends cleanly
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

  // High-contrast PBR Materials (distinct roughness & metalness across adjacent materials)
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x2f3b2a, roughness: 0.9, metalness: 0.02 });
  const sleeveCuffMat = new THREE.MeshStandardMaterial({ color: 0x3b4834, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc29575, roughness: 0.72 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: 0.56, metalness: 0.06 });
  const gloveGuardMat = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.38, metalness: 0.14 });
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
  const tritiumDotMat = new THREE.MeshBasicMaterial({ color: 0xdcfce7 });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f3b3e,
    roughness: 0.04,
    metalness: 0.15,
    clearcoat: 1.0,
    reflectivity: 0.96,
  });
  const shellRedMat = new THREE.MeshStandardMaterial({ color: 0x991d1d, roughness: 0.36 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x141618, roughness: 0.92 });

  interface ArmHandle {
    arm: THREE.Group;
    forearm: THREE.Group;
    isRight: boolean;
  }

  // Sculpted Prominent Tactile Gloved Hand + Shoulder-Solved Forearm
  const buildArm = (isRight: boolean, gripMode: 'pistol' | 'underhand' = 'pistol'): ArmHandle => {
    const arm = new THREE.Group();
    const s = isRight ? -1 : 1;

    // Distinct tactile shooting glove material (rich brown/tan leather with high visibility)
    const distinctGloveMat = new THREE.MeshStandardMaterial({
      color: 0x4e3e31,
      roughness: 0.52,
      metalness: 0.08,
    });
    const distinctKnuckleMat = new THREE.MeshStandardMaterial({
      color: 0x382c22,
      roughness: 0.45,
      metalness: 0.12,
    });

    const forearm = new THREE.Group();
    if (gripMode === 'underhand') {
      forearm.position.set(isRight ? 0.006 : -0.006, -0.014, 0.038);
    } else {
      forearm.position.set(isRight ? 0.018 : -0.018, -0.01, 0.034);
    }

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.029, 0.035, 14), gloveGuardMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.z = 0.016;

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.03, 0.026, 12), skinMat);
    wrist.rotation.x = Math.PI / 2;
    wrist.position.z = 0.04;

    const sleeveBand = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.042, 0.038, 14), sleeveCuffMat);
    sleeveBand.rotation.x = Math.PI / 2;
    sleeveBand.position.z = 0.065;

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.065, 0.76, 14), sleeveMat);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.z = 0.44;

    forearm.add(cuff, wrist, sleeveBand, sleeve);
    arm.add(forearm);

    if (gripMode === 'underhand') {
      // Prominent palm cradle underneath forend
      const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.052, 8, 14), distinctGloveMat);
      palm.rotation.x = Math.PI / 2;
      palm.scale.set(1.35, 0.72, 1.05);
      palm.position.set(0.0, -0.012, -0.003);

      const knuckleGuard = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.038, 6, 12), distinctKnuckleMat);
      knuckleGuard.rotation.z = Math.PI / 2;
      knuckleGuard.position.set(0.002, -0.022, -0.02);

      // 4 clearly visible wrapped fingers
      for (let f = 0; f < 4; f++) {
        const fLen = 0.04 - f * 0.0028;
        const fingerBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, fLen * 0.6, 6, 10), distinctGloveMat);
        fingerBase.rotation.set(0.08, 0, -Math.PI * 0.35);
        fingerBase.position.set(0.024, -0.003, 0.013 - f * 0.0145);

        const fingerTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0068, fLen * 0.52, 6, 10), distinctGloveMat);
        fingerTip.rotation.set(0.1, 0, 0.12);
        fingerTip.position.set(0.029, 0.016 - f * 0.001, 0.012 - f * 0.0145);
        arm.add(fingerBase, fingerTip);
      }

      // Visible thumb resting forward
      const thumbBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.0082, 0.032, 6, 10), distinctGloveMat);
      thumbBase.rotation.set(Math.PI * 0.4, -0.16, 0.2);
      thumbBase.position.set(-0.026, 0.006, 0.007);

      const thumbTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0072, 0.024, 6, 10), distinctGloveMat);
      thumbTip.rotation.set(Math.PI * 0.46, -0.04, 0.04);
      thumbTip.position.set(-0.028, 0.016, -0.018);

      const wristTransition = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.023, 0.034, 14), distinctGloveMat);
      wristTransition.rotation.x = Math.PI / 2;
      wristTransition.position.set(0, -0.006, 0.022);

      arm.add(palm, knuckleGuard, thumbBase, thumbTip, wristTransition);
      return { arm, forearm, isRight };
    }

    // Pistol grip hand
    const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.05, 8, 14), distinctGloveMat);
    palm.scale.set(0.85, 1.05, 1.15);
    palm.position.set(isRight ? 0.018 : -0.018, -0.004, 0.009);

    const knuckleGuard = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.036, 6, 12), distinctKnuckleMat);
    knuckleGuard.position.set(isRight ? 0.026 : -0.026, 0.005, -0.007);

    // Index trigger finger
    const idxBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.032, 6, 10), distinctGloveMat);
    idxBase.rotation.set(Math.PI * 0.42, isRight ? 0.16 : -0.16, 0);
    idxBase.position.set(isRight ? 0.02 : -0.02, 0.02, -0.022);
    const idxTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0062, 0.024, 6, 10), distinctGloveMat);
    idxTip.rotation.set(Math.PI * 0.4, isRight ? 0.65 : -0.65, 0);
    idxTip.position.set(isRight ? 0.008 : -0.008, 0.018, -0.048);
    arm.add(idxBase, idxTip);

    // Wrapped fingers
    for (let f = 0; f < 3; f++) {
      const fLen = 0.04 - f * 0.0028;
      const fingerFront = new THREE.Mesh(new THREE.CapsuleGeometry(0.0072, fLen * 0.75, 6, 10), distinctGloveMat);
      fingerFront.rotation.set(0.14, 0, (Math.PI / 2) * s);
      fingerFront.position.set(isRight ? 0.003 : -0.003, -0.006 - f * 0.016, -0.02);

      const fingerWrap = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, fLen * 0.52, 6, 10), distinctGloveMat);
      fingerWrap.rotation.set(Math.PI * 0.46, 0, -0.18 * s);
      fingerWrap.position.set(isRight ? -0.019 : 0.019, -0.007 - f * 0.016, -0.01);
      arm.add(fingerFront, fingerWrap);
    }

    // Thumb curled over tang
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.034, 6, 10), distinctGloveMat);
    thumb.rotation.set(Math.PI * 0.34, 0, -0.42 * s);
    thumb.position.set(isRight ? -0.018 : 0.018, 0.026, 0.0);

    const wristTransition = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.023, 0.034, 14), distinctGloveMat);
    wristTransition.rotation.x = Math.PI / 2;
    wristTransition.position.set(isRight ? 0.008 : -0.008, -0.002, 0.024);

    arm.add(palm, knuckleGuard, thumb, wristTransition);
    return { arm, forearm, isRight };
  };

  // ================= 1. TIKKA T3X BOLT-ACTION RIFLE =================
  const rifleGroup = new THREE.Group();

  // Contoured, rounded 3D Monte Carlo rifle stock (butt -> cheekpiece -> slim wrist -> grip base -> Schnabel forend)
  const rifleStockGeo = buildLoftedGunstock([
    { z: 0.49, yTop: -0.002, yBot: -0.114, wTop: 0.022, wBot: 0.024 },   // Butt end
    { z: 0.39, yTop: 0.01, yBot: -0.092, wTop: 0.021, wBot: 0.023, cheekSwelL: 0.007 },
    { z: 0.31, yTop: 0.014, yBot: -0.075, wTop: 0.02, wBot: 0.022, cheekSwelL: 0.008 }, // Cheekpiece crest
    { z: 0.24, yTop: 0.003, yBot: -0.06, wTop: 0.017, wBot: 0.019, cheekSwelL: 0.003 },
    { z: 0.19, yTop: -0.008, yBot: -0.052, wTop: 0.0155, wBot: 0.016 }, // Slim wrist
    { z: 0.12, yTop: -0.004, yBot: -0.044, wTop: 0.019, wBot: 0.02 },  // Tang / grip junction
    { z: 0.04, yTop: 0.008, yBot: -0.038, wTop: 0.023, wBot: 0.024 },  // Receiver bedding
    { z: -0.12, yTop: 0.01, yBot: -0.035, wTop: 0.0235, wBot: 0.022 }, // Forend swell
    { z: -0.32, yTop: 0.01, yBot: -0.028, wTop: 0.02, wBot: 0.017 },
    { z: -0.41, yTop: 0.007, yBot: -0.018, wTop: 0.015, wBot: 0.011 }, // Schnabel forend taper
    { z: -0.44, yTop: 0.0, yBot: -0.012, wTop: 0.009, wBot: 0.006 },
  ]);
  const rifleStockMesh = new THREE.Mesh(rifleStockGeo, walnutMat);
  rifleGroup.add(rifleStockMesh);

  // Sculpted angled pistol grip (top forward at z=0.137 -> bottom backward at z=0.174)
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
  const forendCheckering = new THREE.Mesh(new THREE.CylinderGeometry(0.0238, 0.0215, 0.16, 12, 1, false, -0.8, 1.6), checkeringMat);
  forendCheckering.rotation.x = Math.PI / 2;
  forendCheckering.position.set(0, -0.012, -0.24);
  const slingStudFront = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.0018, 6, 12), bluedSteelMat);
  slingStudFront.position.set(0, -0.031, -0.36);
  rifleGroup.add(pistolGripMesh, gripCap, rifleRecPad, forendCheckering, slingStudFront);

  // Trigger guard & curved match trigger
  const trigGuard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0028, 8, 16, Math.PI * 1.1), bluedSteelMat);
  trigGuard.rotation.y = Math.PI / 2;
  trigGuard.rotation.z = Math.PI;
  trigGuard.position.set(0, -0.03, 0.092);
  const triggerBlade = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.021, 0.007), stainlessMat);
  triggerBlade.rotation.x = 0.25;
  triggerBlade.position.set(0, -0.03, 0.095);
  rifleGroup.add(trigGuard, triggerBlade);

  // Machined Steel Receiver, Ejection Port & Fluted Free-Float Barrel + Muzzle Brake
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

  const rifleBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0102, 0.0152, 0.64, 20), bluedSteelMat);
  rifleBarrel.rotation.x = Math.PI / 2;
  rifleBarrel.position.set(0, 0.022, -0.45);
  const muzzleCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.0122, 0.0112, 0.036, 18), matteSteelMat);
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

  // Bolt Assembly (animated + grabbed by right hand!)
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

  // Picatinny Rail & Multi-Part Telescopic Optic
  const picRail = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.008, 0.185), matteSteelMat);
  picRail.position.set(0, 0.041, -0.02);
  rifleGroup.add(picRail);
  for (let s = -0.085; s <= 0.065; s += 0.015) {
    const notch = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.004, 0.007), bluedSteelMat);
    notch.position.set(0, 0.045, s);
    rifleGroup.add(notch);
  }

  const scopeGroup = new THREE.Group();
  scopeGroup.position.set(0, 0.073, -0.035);
  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.275, 20), bluedSteelMat);
  scopeTube.rotation.x = Math.PI / 2;
  const scopeSaddle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.044), matteSteelMat);
  const scopeBellFront = new THREE.Mesh(new THREE.CylinderGeometry(0.0275, 0.017, 0.085, 22), bluedSteelMat);
  scopeBellFront.rotation.x = Math.PI / 2;
  scopeBellFront.position.z = -0.155;
  const scopeSunshade = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.042, 22, 1, true), matteSteelMat);
  scopeSunshade.rotation.x = Math.PI / 2;
  scopeSunshade.position.z = -0.21;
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
  const turretCapTop = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.004, 16), brassMat);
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
    scopeSunshade,
    scopeBellRear,
    scopeZoomRing,
    scopeLensRear,
    turretElev,
    turretCapTop,
    turretWind,
    turretSide
  );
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

  // ================= 2. VINTAGE DOUBLE-BARREL SHOTGUN (WITH PRECISION IRON SIGHTS) =================
  const shotgunGroup = new THREE.Group();

  // Contoured, rounded English straight-grip walnut buttstock (sloping smoothly below sight plane!)
  const sgStockGeo = buildLoftedGunstock([
    { z: 0.47, yTop: -0.012, yBot: -0.118, wTop: 0.021, wBot: 0.023 }, // Butt end
    { z: 0.34, yTop: -0.008, yBot: -0.092, wTop: 0.02, wBot: 0.021 },
    { z: 0.22, yTop: -0.006, yBot: -0.068, wTop: 0.017, wBot: 0.018 },
    { z: 0.14, yTop: -0.011, yBot: -0.054, wTop: 0.0145, wBot: 0.0155 }, // Slim English wrist
    { z: 0.08, yTop: 0.004, yBot: -0.044, wTop: 0.019, wBot: 0.02 },    // Head of stock
    { z: 0.02, yTop: 0.012, yBot: -0.036, wTop: 0.023, wBot: 0.023 },   // Receiver butt
  ]);
  const sgStock = new THREE.Mesh(sgStockGeo, walnutMat);
  const sgButtPlate = new THREE.Mesh(new THREE.BoxGeometry(0.041, 0.106, 0.014), rubberMat);
  sgButtPlate.position.set(0, -0.065, 0.476);

  // Sculpted Brushed & Color-Case-Hardened Boxlock Receiver with Rounded Action Bolsters & Hinge Pins
  const sgReceiverGeo = buildLoftedGunstock([
    { z: -0.046, yTop: 0.0235, yBot: -0.02, wTop: 0.024, wBot: 0.021 },
    { z: 0.015, yTop: 0.024, yBot: -0.021, wTop: 0.0245, wBot: 0.022 },
    { z: 0.065, yTop: 0.021, yBot: -0.022, wTop: 0.022, wBot: 0.021 },
    { z: 0.088, yTop: 0.014, yBot: -0.026, wTop: 0.018, wBot: 0.019 },
  ], 20);
  const sgReceiver = new THREE.Mesh(sgReceiverGeo, engravedSteelMat);

  // Scalloped standing-breech fences behind each chamber
  const sgBolsterL = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 14, 12), bluedSteelMat);
  sgBolsterL.scale.set(0.95, 1.05, 1.25);
  sgBolsterL.position.set(-0.013, 0.015, -0.042);
  const sgBolsterR = sgBolsterL.clone();
  sgBolsterR.position.x = 0.013;

  // Flush sideplate & brass action hinge pins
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

  // Hinged Break-Action Twin Barrels Assembly
  const sgBreakPivot = new THREE.Group();
  sgBreakPivot.position.set(0, 0.01, -0.045);

  const sgBreechBlock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.031, 0.062), bluedSteelMat);
  sgBreechBlock.position.set(0, 0.011, -0.033);
  const chamberBoreL = new THREE.Mesh(new THREE.CircleGeometry(0.0094, 14), darkBoreMat);
  chamberBoreL.position.set(-0.0128, 0.013, -0.0012);
  const chamberBoreR = chamberBoreL.clone();
  chamberBoreR.position.x = 0.0128;

  const sgBarrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.0114, 0.0145, 0.66, 20), bluedSteelMat);
  sgBarrelL.rotation.x = Math.PI / 2;
  sgBarrelL.position.set(-0.0128, 0.013, -0.33);
  const sgBarrelR = new THREE.Mesh(new THREE.CylinderGeometry(0.0114, 0.0145, 0.66, 20), bluedSteelMat);
  sgBarrelR.rotation.x = Math.PI / 2;
  sgBarrelR.position.set(0.0128, 0.013, -0.33);

  // Hollow dark barrel muzzles so barrels never look like solid rods
  const boreL = new THREE.Mesh(new THREE.CircleGeometry(0.0086, 14), darkBoreMat);
  boreL.rotation.y = Math.PI;
  boreL.position.set(-0.0128, 0.013, -0.661);
  const boreR = boreL.clone();
  boreR.position.x = 0.0128;

  // Elevated Ventilated Top Rib + Machined Vent Pillars
  // In sgBreakPivot coords: top of rib = 0.028 + 0.00225 = 0.03025 -> shotgun local y = +0.04025
  const sgRib = new THREE.Mesh(new THREE.BoxGeometry(0.0085, 0.0045, 0.64), matteSteelMat);
  sgRib.position.set(0, 0.028, -0.33);
  for (let p = 0; p < 14; p++) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.008, 0.016), bluedSteelMat);
    pillar.position.set(0, 0.0225, -0.05 - p * 0.044);
    sgBreakPivot.add(pillar);
  }

  // PRECISION REAR EXPRESS V-NOTCH SIGHT (with twin luminous tritium alignment dots flanking a wide open notch)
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

  // HI-VIZ FRONT FIBER-OPTIC & BRASS BEAD SIGHT (centered at y_pivot = +0.0355 => y_shotgun = +0.0455!)
  const sgBeadBase = new THREE.Mesh(new THREE.BoxGeometry(0.0052, 0.004, 0.018), matteSteelMat);
  sgBeadBase.position.set(0, 0.0315, -0.635);
  const sgBrassCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0028, 0.006, 12), brassMat);
  sgBrassCollar.rotation.x = Math.PI / 2;
  sgBrassCollar.position.set(0, 0.0352, -0.635);
  const sgBead = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 12, 12), fiberOpticFrontMat);
  sgBead.position.set(0, 0.0355, -0.631);

  // Sculpted Lofted Checkered Walnut Forend hugging the twin barrels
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
    // Seated cleanly inside breech chamber with brass rim flush at open breech face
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
  const sgLeftRestRot = new THREE.Euler(0.0, 0.0, 0.0);
  const sgLeftArmHandle = buildArm(false, 'underhand');
  const sgLeftArm = sgLeftArmHandle.arm;
  sgLeftArm.position.copy(sgLeftRestPos);
  sgLeftArm.rotation.copy(sgLeftRestRot);

  shotgunGroup.add(sgBreakPivot, sgRightArm, sgLeftArm);
  root.add(shotgunGroup);

  // ================= 3. PROFESSIONAL FIELD BINOCULARS =================
  const binoGroup = new THREE.Group();
  const binoBodyL = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.15, 16), syntheticMat);
  binoBodyL.rotation.x = Math.PI / 2;
  binoBodyL.position.set(-0.038, 0, -0.02);
  const binoBodyR = binoBodyL.clone();
  binoBodyR.position.x = 0.038;

  // Objective lens bells & rubber armor ridges
  const binoObjBellL = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.025, 0.04, 16), rubberMat);
  binoObjBellL.rotation.x = Math.PI / 2;
  binoObjBellL.position.set(-0.038, 0, -0.095);
  const binoObjBellR = binoObjBellL.clone();
  binoObjBellR.position.x = 0.038;
  const binoObjGlassL = new THREE.Mesh(new THREE.CircleGeometry(0.024, 16), lensMat);
  binoObjGlassL.position.set(-0.038, 0, -0.116);
  const binoObjGlassR = binoObjGlassL.clone();
  binoObjGlassR.position.x = 0.038;

  // Eyepieces & diopter adjustment rings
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

  // ================= 5. PROFESSIONAL WILDERNESS DSLR CAMERA =================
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

  // Telephoto Lens Barrel
  const camLensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.11, 20), bluedSteelMat);
  camLensBarrel.rotation.x = Math.PI / 2;
  camLensBarrel.position.set(0, -0.005, -0.065);
  const camLensFocusRing = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.028, 20, 1, true), rubberMat);
  camLensFocusRing.rotation.x = Math.PI / 2;
  camLensFocusRing.position.set(0, -0.005, -0.09);
  const camGlassFront = new THREE.Mesh(new THREE.CircleGeometry(0.03, 20), lensMat);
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

  const allArmHandles: { handle: ArmHandle; parentGroup: THREE.Group }[] = [
    { handle: rifleRightArmHandle, parentGroup: rifleGroup },
    { handle: rifleLeftArmHandle, parentGroup: rifleGroup },
    { handle: sgRightArmHandle, parentGroup: shotgunGroup },
    { handle: sgLeftArmHandle, parentGroup: shotgunGroup },
    { handle: binoArmLHandle, parentGroup: binoGroup },
    { handle: binoArmRHandle, parentGroup: binoGroup },
    { handle: callerArmHandle, parentGroup: callerGroup },
    { handle: camArmLHandle, parentGroup: cameraGroup },
    { handle: camArmRHandle, parentGroup: cameraGroup },
    { handle: phoneArmHandle, parentGroup: phoneGroup },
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

  // Animation state
  let visualMode: ActiveEquipmentVisual = 'rifle_walnut';
  let isAds = false;
  let adsBlend = 0;
  let recoilAmt = 0;
  let boltTimer = 0;
  let reloadTimer = 0;
  let reloadDuration = 1.85;
  let reloadIsShotgun = false;
  let callTimer = 0;
  let switchDip = 0;
  let flashTimer = 0;

  const basePos = new THREE.Vector3(0.2, -0.185, -0.38);
  const scopeAdsPos = new THREE.Vector3(0.0, -0.073, -0.26);
  // Shotgun ADS brings rear V-notch (-0.39m ahead of lens) & front hi-viz bead (-0.98m ahead) squarely onto optical axis (0,0)
  const shotgunAdsPos = new THREE.Vector3(0.0, -0.0455, -0.30);
  const curPos = basePos.clone();
  const targetPosVec = new THREE.Vector3();

  const setVisual = (mode: ActiveEquipmentVisual) => {
    if (visualMode !== mode) {
      switchDip = 1.0;
    }
    visualMode = mode;
    const isRifle = mode === 'rifle_walnut' || mode === 'rifle_synthetic';
    rifleGroup.visible = isRifle;
    if (isRifle) {
      const mat = mode === 'rifle_synthetic' ? syntheticMat : walnutMat;
      rifleStockMesh.material = mat;
      pistolGripMesh.material = mat;
    }
    shotgunGroup.visible = mode === 'shotgun';
    binoGroup.visible = mode === 'binoculars';
    callerGroup.visible = mode === 'caller';
    cameraGroup.visible = mode === 'camera';
    phoneGroup.visible = mode === 'phone';
  };

  setVisual('rifle_walnut');

  const triggerShoot = (isBoltRifle: boolean) => {
    recoilAmt = 1.0;
    flashTimer = 0.065;
    if (isBoltRifle) {
      boltTimer = 0.85;
    }
  };

  const triggerReload = (isShotgun: boolean) => {
    reloadIsShotgun = isShotgun;
    reloadDuration = isShotgun ? 1.65 : 1.85;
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

    // Hide 3D viewmodel when zoomed into telescopic optics / binoculars / camera so it never overlaps the scope GUI
    const usesOverlayOptic =
      visualMode === 'rifle_walnut' ||
      visualMode === 'rifle_synthetic' ||
      visualMode === 'binoculars' ||
      visualMode === 'camera';
    root.visible = !(usesOverlayOptic && isAds && adsBlend > 0.2 && reloadTimer <= 0);

    // Muzzle flash
    if (flashTimer > 0 && root.visible) {
      flashMat.opacity = (flashTimer / 0.065) * 0.9;
      muzzleFlash.visible = true;
      muzzleFlash.position.set(isAds ? 0 : 0.2, isAds ? -0.025 : -0.145, -1.04);
    } else {
      muzzleFlash.visible = false;
    }

    // Target pose (+ tucked closer to chest while sprinting)
    const target = visualMode === 'shotgun' ? shotgunAdsPos : scopeAdsPos;
    let tx = THREE.MathUtils.lerp(basePos.x, target.x, adsBlend);
    let ty = THREE.MathUtils.lerp(basePos.y, target.y, adsBlend) - switchDip * 0.18;
    let tz = THREE.MathUtils.lerp(basePos.z, target.z, adsBlend) + recoilAmt * 0.09;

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
    } else if (visualMode === 'caller' && callTimer > 0) {
      callTimer = Math.max(0, callTimer - dt);
      const lift = Math.sin((callTimer / 0.85) * Math.PI);
      tx -= lift * 0.15;
      ty += lift * 0.09;
    }

    // Vertical-only walking bob + subtle steady breathing (zero horizontal head-bob sway)
    const breathAmp = effectiveAds ? 0.0007 : 0.0036;
    const bobAmp = moveSpeed > 0.2 ? (isSprinting ? 0.012 : isCrouching ? 0.0045 : 0.0085) : 0;
    ty += Math.abs(Math.sin(swayPhase)) * bobAmp * 0.9 + Math.cos(performance.now() * 0.0021) * breathAmp;

    const damp = 1 - Math.exp(-14 * dt);
    targetPosVec.set(tx, ty, tz);
    curPos.lerp(targetPosVec, damp);
    root.position.copy(curPos);

    // Rotation (recoil kick & realistic across-chest sprint cant)
    const targetRotX = recoilAmt * 0.14 + (sprintingTuck ? -0.13 : 0);
    const targetRotY = sprintingTuck ? 0.54 : 0;
    const targetRotZ = sprintingTuck ? 0.14 : 0;
    root.rotation.x = THREE.MathUtils.lerp(root.rotation.x, targetRotX, damp);
    root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, targetRotY, damp);
    root.rotation.z = THREE.MathUtils.lerp(root.rotation.z, targetRotZ, damp);

    // Post-shot Bolt Cycling + Right Hand Bolt Cocking Animation
    let boltOpenAmt = 0;
    let boltBackAmt = 0;
    let rightHandReach = 0;
    if (boltTimer > 0) {
      boltTimer = Math.max(0, boltTimer - dt);
      const p = 1 - boltTimer / 0.85;

      if (p < 0.22) {
        rightHandReach = Math.sin((p / 0.22) * (Math.PI * 0.5));
      } else if (p < 0.82) {
        rightHandReach = 1.0;
      } else {
        rightHandReach = Math.cos(((p - 0.82) / 0.18) * (Math.PI * 0.5));
      }

      if (p > 0.18 && p < 0.86) {
        const sub = (p - 0.18) / 0.68;
        boltOpenAmt = Math.sin(Math.min(1, sub * 3.2) * Math.PI * 0.5);
        if (sub > 0.72) {
          boltOpenAmt *= Math.max(0, 1 - (sub - 0.72) / 0.28);
        }
        boltBackAmt = Math.sin(sub * Math.PI);
        if (sub > 0.3 && sub < 0.78) {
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

    // Multi-stage articulated reload animations
    if (reloadTimer > 0) {
      reloadTimer = Math.max(0, reloadTimer - dt);
      const rp = 1 - reloadTimer / reloadDuration;

      if (reloadIsShotgun) {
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
          // Slide shells cleanly down and forward into open top chambers (never clipping below into receiver metal)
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
      } else {
        const cantEnv =
          rp < 0.15 ? rp / 0.15 : rp < 0.88 ? 1.0 : Math.max(0, 1 - (rp - 0.88) / 0.12);
        const cant = Math.sin(cantEnv * Math.PI * 0.5);
        rifleGroup.rotation.z = cant * 0.32;
        rifleGroup.rotation.y = cant * 0.16;
        rifleGroup.rotation.x = cant * 0.08;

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

      rifleMag.position.set(0, -0.044, -0.025);
      rifleMag.rotation.x = 0;
      rifleLeftArm.position.copy(rifleLeftRestPos);
      rifleGroup.rotation.set(0, 0, 0);
    }

    // Apply final bolt transforms + animate Right Arm grabbing and cycling the bolt handle
    boltGroup.rotation.z = -boltOpenAmt * 0.98;
    boltGroup.position.z = 0.02 + boltBackAmt * 0.105;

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
    } else {
      rifleRightArm.position.copy(rifleRightRestPos);
      rifleRightArm.rotation.copy(rifleRightRestRot);
    }

    // Solve all active forearm angles straight toward anatomical camera-space shoulders
    for (const item of allArmHandles) {
      if (item.parentGroup.visible) {
        alignForearmToShoulder(item.handle, item.parentGroup);
      }
    }
  };

  const getMuzzleWorldPos = (out: THREE.Vector3) => {
    if (shotgunGroup.visible) {
      return sgMuzzle.getWorldPosition(out);
    }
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
