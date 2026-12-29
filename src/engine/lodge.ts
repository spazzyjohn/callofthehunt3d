import * as THREE from 'three';
import { LODGE_SLOTS } from '../data/missions';
import { TaxidermyMount } from '../types/game';
import { buildArticulatedAnimal } from './animals';
import { LODGE_GROUND_Y } from './terrain';
import { ProceduralTexturePack } from './textures';

export interface LodgeBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface LodgeInteractTarget {
  type: 'shop' | 'taxidermy_slot' | 'sleep';
  slotId?: string;
  label: string;
  position: THREE.Vector3;
}

export interface LodgeHandles {
  group: THREE.Group;
  colliders: LodgeBoxCollider[];
  interactTargets: LodgeInteractTarget[];
  syncMounts: (mounts: TaxidermyMount[], playerLevel: number) => void;
  update: (time: number) => void;
  isInsideLodge: (x: number, z: number) => boolean;
  getFloorHeight: (x: number, z: number) => number | null;
}

function buildGableTriangleGeometry(halfSpan: number, height: number, thickness: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-halfSpan, 0);
  shape.lineTo(halfSpan, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
  });
  // Center extruded thickness along Z then caller rotates into place
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

export function buildHuntingLodge(
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean
): LodgeHandles {
  const group = new THREE.Group();
  group.position.set(0, LODGE_GROUND_Y, 0);

  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x8e6442,
    roughness: 0.62,
  });
  const logWallMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: 0x714b2e,
    roughness: 0.84,
  });
  const timberBeamMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x4f3420,
    roughness: 0.78,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x3b2617,
    roughness: 0.75,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x26292d,
    roughness: 0.86,
    metalness: 0.12,
  });
  const roofUnderMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x62432a,
    roughness: 0.85,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    color: 0x9ca09e,
    roughness: 0.92,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2dce8,
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 0.8,
    transparent: true,
    opacity: 0.24,
  });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x4b2619, roughness: 0.62 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc89b44, roughness: 0.28, metalness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.45, metalness: 0.78 });
  const velvetMat = new THREE.MeshStandardMaterial({ color: 0x263f2a, roughness: 0.92 });
  const lanternGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd27d });

  // Main Hall footprint: X in [-8, +8], Z in [-7.5, +7.5]
  // West Annex Wing: X in [-15, -8], Z in [-7.5, +4.5]
  // Front Porch: X in [-5, +5], Z in [+7.5, +11]

  // Stone Foundation Plinths strictly underneath deck slabs (y <= 0.0) so nothing overlaps or pokes through floors
  const mainFound = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.6, 15.2), stoneMat);
  mainFound.position.set(0, -0.3, 0);
  mainFound.receiveShadow = true;
  const annexFound = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.6, 12.2), stoneMat);
  annexFound.position.set(-11.8, -0.3, -1.5);
  annexFound.receiveShadow = true;
  const porchFound = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.6, 3.45), stoneMat);
  porchFound.position.set(0, -0.3, 9.275);
  porchFound.receiveShadow = true;
  group.add(mainFound, annexFound, porchFound);

  // Non-overlapping flush timber decks (all top surfaces flush at y = +0.35)
  const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.35, 15.1), floorMat);
  mainDeck.position.set(0, 0.175, 0);
  mainDeck.receiveShadow = true;
  group.add(mainDeck);

  const annexDeck = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.35, 12.1), floorMat);
  annexDeck.position.set(-11.7, 0.175, -1.5);
  annexDeck.receiveShadow = true;
  group.add(annexDeck);

  const porchDeck = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.35, 3.45), floorMat);
  porchDeck.position.set(0, 0.175, 9.275);
  porchDeck.receiveShadow = true;
  group.add(porchDeck);

  // Clean Non-Clipping Front Porch Stairs (Z: 11.00 -> 12.56, cleanly between columns at x = ±2.45)
  const stairPad = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.16, 0.72), stoneMat);
  stairPad.position.set(0, -0.05, 12.88);
  stairPad.receiveShadow = true;
  group.add(stairPad);

  const stairDefs = [
    { topY: 0.265, zFront: 11.52, treadD: 0.54, riserTop: 0.205, zBack: 11.0 },
    { topY: 0.175, zFront: 12.04, treadD: 0.54, riserTop: 0.115, zBack: 11.5 },
    { topY: 0.085, zFront: 12.56, treadD: 0.54, riserTop: 0.025, zBack: 12.0 },
  ];
  for (const st of stairDefs) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(4.24, 0.06, st.treadD), floorMat);
    tread.position.set(0, st.topY - 0.03, st.zFront - st.treadD * 0.5);
    tread.castShadow = !isSoftwareGl;
    tread.receiveShadow = true;
    group.add(tread);

    const riserH = Math.max(0.05, st.riserTop + 0.08);
    const riserD = st.zFront - 0.04 - st.zBack;
    const riser = new THREE.Mesh(new THREE.BoxGeometry(4.12, riserH, riserD), timberBeamMat);
    riser.position.set(0, st.riserTop - riserH * 0.5, st.zBack + riserD * 0.5);
    riser.receiveShadow = true;
    group.add(riser);
  }
  // Angled side stringer cheeks sealing both ends of the stair treads cleanly
  for (const sx of [-2.16, 2.16]) {
    const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 1.72), timberBeamMat);
    stringer.position.set(sx, 0.16, 11.82);
    stringer.rotation.x = 0.21;
    stringer.castShadow = !isSoftwareGl;
    stringer.receiveShadow = true;
    group.add(stringer);
  }

  // ==================== SEALED PITCHED ROOF SYSTEM (ZERO GAPS!) ====================
  // Main Hall wall top: y = 4.25. Ridge height at z = 0: y = 6.95 (rise = 2.70 over half-span 7.65m => angle = atan2(2.70, 7.65) = 0.3392 rad)
  const wallTopY = 4.25;
  const mainHalfSpan = 7.65;
  const mainRise = 2.7;
  const mainPitch = Math.atan2(mainRise, mainHalfSpan);
  const mainSlopeLen = Math.hypot(mainHalfSpan + 0.95, mainRise + 0.33); // extends cleanly past eaves!
  const midSlopeZ = (mainHalfSpan + 0.95) * 0.5;
  const midSlopeY = wallTopY + mainRise - midSlopeZ * Math.tan(mainPitch) + 0.14;

  // North & South Main Roof Slopes (roof shingles on top + timber plank ceiling soffit underneath)
  const buildRoofSlope = (width: number, slopeLen: number, zSign: number) => {
    const slopeGroup = new THREE.Group();
    const shingles = new THREE.Mesh(new THREE.BoxGeometry(width, 0.2, slopeLen), roofMat);
    shingles.castShadow = !isSoftwareGl;
    shingles.receiveShadow = true;
    const soffit = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.1, slopeLen - 0.08), roofUnderMat);
    soffit.position.y = -0.14;
    slopeGroup.add(shingles, soffit);
    slopeGroup.position.set(0, midSlopeY, zSign * midSlopeZ);
    slopeGroup.rotation.x = zSign * mainPitch;
    return slopeGroup;
  };
  group.add(buildRoofSlope(18.0, mainSlopeLen, -1));
  group.add(buildRoofSlope(18.0, mainSlopeLen, 1));

  // Heavy Timber Ridge Beam + Weather-tight Zinc/Timber Ridge Cap sealing apex
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.38, 0.34), timberBeamMat);
  ridgeBeam.position.set(0, wallTopY + mainRise - 0.08, 0);
  ridgeBeam.castShadow = !isSoftwareGl;
  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(18.15, 0.16, 0.52), roofMat);
  ridgeCap.position.set(0, wallTopY + mainRise + 0.2, 0);
  group.add(ridgeBeam, ridgeCap);

  // Bargeboard / Fascia trim on East (+8.95) and West (-8.95) Main Hall overhangs
  for (const fx of [-8.92, 8.92]) {
    for (const zSign of [-1, 1]) {
      const barge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, mainSlopeLen), trimMat);
      barge.position.set(fx, midSlopeY - 0.04, zSign * midSlopeZ);
      barge.rotation.x = zSign * mainPitch;
      group.add(barge);
    }
  }
  // Eave fascia boards along North & South eaves
  for (const zSign of [-1, 1]) {
    const eaveY = wallTopY - 0.95 * Math.tan(mainPitch) + 0.05;
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.26, 0.14), trimMat);
    fascia.position.set(0, eaveY, zSign * (mainHalfSpan + 0.92));
    group.add(fascia);
  }

  // Sealed Gable Triangles on East (+7.85) and West (-7.85) Main Hall Walls (completely eliminates roof gaps!)
  const mainGableGeo = buildGableTriangleGeometry(7.65, mainRise + 0.08, 0.38);
  for (const gx of [-7.85, 7.85]) {
    const gable = new THREE.Mesh(mainGableGeo, logWallMat);
    gable.rotation.y = Math.PI / 2;
    gable.position.set(gx, wallTopY - 0.04, 0);
    gable.castShadow = !isSoftwareGl;
    gable.receiveShadow = true;
    group.add(gable);
  }

  // Exposed Interior King-Post Timber Roof Trusses (at x = -4.0, 0, +4.0)
  for (const tx of [-4.0, 0.0, 4.0]) {
    const truss = new THREE.Group();
    truss.position.set(tx, wallTopY - 0.05, 0);
    const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 15.2), timberBeamMat);
    const kingPost = new THREE.Mesh(new THREE.BoxGeometry(0.24, mainRise - 0.18, 0.26), timberBeamMat);
    kingPost.position.y = (mainRise - 0.18) * 0.5;
    truss.add(tieBeam, kingPost);
    for (const zSign of [-1, 1]) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 8.1), timberBeamMat);
      rafter.position.set(0, mainRise * 0.5, zSign * 3.8);
      rafter.rotation.x = zSign * mainPitch;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.7), timberBeamMat);
      brace.position.set(0, 0.72, zSign * 1.15);
      brace.rotation.x = -zSign * 0.58;
      truss.add(rafter, brace);
    }
    group.add(truss);
  }

  // West Annex Sealed Pitched Roof + Gables (X in [-15.5..-7.85], Z centered at -1.5, half-span 6.15m)
  const annexHalfSpan = 6.15;
  const annexRise = 1.65;
  const annexPitch = Math.atan2(annexRise, annexHalfSpan);
  const annexSlopeLen = Math.hypot(annexHalfSpan + 0.75, annexRise + 0.2);
  const annexMidZ = (annexHalfSpan + 0.75) * 0.5;
  const annexMidY = wallTopY + annexRise - annexMidZ * Math.tan(annexPitch) + 0.12;
  for (const zSign of [-1, 1]) {
    const aSlope = new THREE.Group();
    const aShingle = new THREE.Mesh(new THREE.BoxGeometry(8.1, 0.2, annexSlopeLen), roofMat);
    aShingle.castShadow = !isSoftwareGl;
    aShingle.receiveShadow = true;
    const aSoffit = new THREE.Mesh(new THREE.BoxGeometry(7.95, 0.1, annexSlopeLen - 0.08), roofUnderMat);
    aSoffit.position.y = -0.13;
    aSlope.add(aShingle, aSoffit);
    aSlope.position.set(-11.8, annexMidY, -1.5 + zSign * annexMidZ);
    aSlope.rotation.x = zSign * annexPitch;
    group.add(aSlope);
  }
  const annexRidge = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.24, 0.34), timberBeamMat);
  annexRidge.position.set(-11.8, wallTopY + annexRise + 0.08, -1.5);
  const annexGableGeo = buildGableTriangleGeometry(6.15, annexRise + 0.06, 0.38);
  const annexGableW = new THREE.Mesh(annexGableGeo, logWallMat);
  annexGableW.rotation.y = Math.PI / 2;
  annexGableW.position.set(-15.0, wallTopY - 0.04, -1.5);
  annexGableW.castShadow = !isSoftwareGl;
  const annexGableJoin = new THREE.Mesh(annexGableGeo, logWallMat);
  annexGableJoin.rotation.y = Math.PI / 2;
  annexGableJoin.position.set(-8.0, wallTopY - 0.04, -1.5);
  group.add(annexRidge, annexGableW, annexGableJoin);

  // Front Porch Covered Gable Roof (shelters entrance stairs, X in [-5.2..5.2], Z in [7.4..11.4])
  const porchPitch = 0.28;
  const porchRise = 1.48;
  for (const xSign of [-1, 1]) {
    const pSlope = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.18, 4.15), roofMat);
    pSlope.position.set(xSign * 2.58, 3.6 + porchRise * 0.5 - 0.18, 9.45);
    pSlope.rotation.z = -xSign * porchPitch;
    pSlope.castShadow = !isSoftwareGl;
    pSlope.receiveShadow = true;
    group.add(pSlope);
  }
  const porchGableGeo = buildGableTriangleGeometry(5.1, porchRise + 0.06, 0.26);
  const porchGableFront = new THREE.Mesh(porchGableGeo, timberBeamMat);
  porchGableFront.position.set(0, 3.46, 11.18);
  const porchTie = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.24, 0.28), timberBeamMat);
  porchTie.position.set(0, 3.36, 11.0);
  const porchRidge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 4.15), timberBeamMat);
  porchRidge.position.set(0, 4.86, 9.45);
  group.add(porchGableFront, porchTie, porchRidge);

  const colliders: LodgeBoxCollider[] = [];
  const addBoxCollider = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    colliders.push({ minX, maxX, minZ, maxZ });
  };

  // Heavy Timber Posts & Interlocking Log Corner Accents
  [
    [-7.8, -7.3],
    [7.8, -7.3],
    [-7.8, 7.3],
    [7.8, 7.3],
    [-14.8, -7.3],
    [-14.8, 4.3],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 4.35, 12), timberBeamMat);
    post.position.set(px, 2.32, pz);
    post.castShadow = !isSoftwareGl;
    group.add(post);
    addBoxCollider(px - 0.26, px + 0.26, pz - 0.26, pz + 0.26);
  });

  // Porch Timber Columns + Decorative Knee Braces
  [
    [-4.75, 10.85],
    [-2.45, 10.85],
    [2.45, 10.85],
    [4.75, 10.85],
  ].forEach(([px, pz]) => {
    const pBase = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.55, 0.44), stoneMat);
    pBase.position.set(px, 0.52, pz);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 3.05, 10), timberBeamMat);
    post.position.set(px, 1.92, pz);
    post.castShadow = !isSoftwareGl;
    group.add(pBase, post);
    addBoxCollider(px - 0.24, px + 0.24, pz - 0.24, pz + 0.24);
  });

  // Hanging Front Porch Welcome Lantern
  const porchLanternChain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6), ironMat);
  porchLanternChain.position.set(0, 3.15, 11.0);
  const porchLanternBulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), lanternGlowMat);
  porchLanternBulb.position.set(0, 2.86, 11.0);
  const porchLanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 8), ironMat);
  porchLanternCap.position.set(0, 2.98, 11.0);
  const porchLight = new THREE.PointLight(0xffbe66, 1.35, 16, 1.6);
  porchLight.position.set(0, 2.75, 11.15);
  group.add(porchLanternChain, porchLanternBulb, porchLanternCap, porchLight);

  // Porch Balustrade Railings flanking the center stairs
  [-3.6, 3.6].forEach((rx) => {
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.18), floorMat);
    railTop.position.set(rx, 1.15, 10.85);
    const railBot = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.14), floorMat);
    railBot.position.set(rx, 0.48, 10.85);
    group.add(railTop, railBot);
    for (let bx = -0.9; bx <= 0.9; bx += 0.45) {
      const baluster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.08), timberBeamMat);
      baluster.position.set(rx + bx, 0.81, 10.85);
      group.add(baluster);
    }
    addBoxCollider(rx - 1.25, rx + 1.25, 10.68, 11.05);
  });

  // Exterior Horizontal Log Relief Coursing (gives walls authentic hand-hewn log depth)
  const addLogWallCourse = (x: number, y: number, z: number, len: number, alongZ: boolean) => {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, len, 8), logWallMat);
    if (alongZ) log.rotation.x = Math.PI / 2;
    else log.rotation.z = Math.PI / 2;
    log.position.set(x, y, z);
    group.add(log);
  };
  for (let ly = 0.65; ly <= 3.95; ly += 0.66) {
    addLogWallCourse(-4.8, ly, 7.62, 6.2, false);
    addLogWallCourse(4.8, ly, 7.62, 6.2, false);
    addLogWallCourse(-4.2, ly, -7.62, 7.4, false);
    addLogWallCourse(4.2, ly, -7.62, 7.4, false);
    addLogWallCourse(-11.5, ly, -7.62, 7.0, false);
    addLogWallCourse(-11.5, ly, 4.62, 7.0, false);
    addLogWallCourse(-15.16, ly, -1.5, 12.2, true);
  }

  // Helper for Framed Glass Windows with Cross Mullions & Wooden Sills
  const addFramedWindow = (x: number, y: number, z: number, spanW: number, spanH: number, facingX: boolean) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    if (facingX) wg.rotation.y = Math.PI / 2;

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(spanW, spanH), glassMat);
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(spanW + 0.24, 0.12, 0.44), trimMat);
    frameTop.position.y = spanH * 0.5 + 0.04;
    const sill = new THREE.Mesh(new THREE.BoxGeometry(spanW + 0.34, 0.14, 0.52), trimMat);
    sill.position.y = -spanH * 0.5 - 0.04;
    const stileL = new THREE.Mesh(new THREE.BoxGeometry(0.12, spanH + 0.1, 0.42), trimMat);
    stileL.position.x = -spanW * 0.5;
    const stileR = stileL.clone();
    stileR.position.x = spanW * 0.5;
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(spanW, 0.06, 0.12), trimMat);
    wg.add(glass, frameTop, sill, stileL, stileR, mullionH);

    const verticalCount = Math.max(1, Math.floor(spanW / 2.2));
    for (let i = 1; i <= verticalCount; i++) {
      const mx = -spanW * 0.5 + (i / (verticalCount + 1)) * spanW;
      const mv = new THREE.Mesh(new THREE.BoxGeometry(0.07, spanH, 0.14), trimMat);
      mv.position.x = mx;
      wg.add(mv);
    }
    group.add(wg);
  };

  // Structural Walls
  const addWall = (x: number, y: number, z: number, w: number, h: number, d: number, solid = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), logWallMat);
    m.position.set(x, y, z);
    m.castShadow = !isSoftwareGl;
    m.receiveShadow = true;
    group.add(m);
    if (solid) {
      colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    }
  };

  // North Wall (Stone Fireplace Center + Flanking Framed View Windows)
  addWall(0, 2.25, -7.45, 2.8, 4.1, 0.5);
  addWall(-4.6, 0.9, -7.45, 6.4, 1.1, 0.36);
  addWall(-4.6, 3.8, -7.45, 6.4, 0.9, 0.36);
  addWall(-2.1, 2.4, -7.45, 1.4, 2.0, 0.36);
  addWall(-7.1, 2.4, -7.45, 1.4, 2.0, 0.36);
  addFramedWindow(-4.6, 2.4, -7.45, 3.6, 1.9, false);

  addWall(4.6, 0.9, -7.45, 6.4, 1.1, 0.36);
  addWall(4.6, 3.8, -7.45, 6.4, 0.9, 0.36);
  addWall(2.1, 2.4, -7.45, 1.4, 2.0, 0.36);
  addWall(7.1, 2.4, -7.45, 1.4, 2.0, 0.36);
  addFramedWindow(4.6, 2.4, -7.45, 3.6, 1.9, false);

  // East Wall (Wide Mullioned Panoramic Window overlooking Heron Lake)
  addWall(7.85, 0.85, 0, 0.36, 1.3, 15.0);
  addWall(7.85, 3.8, 0, 0.36, 0.95, 15.0);
  addWall(7.85, 2.38, -5.8, 0.36, 2.0, 3.4);
  addWall(7.85, 2.38, 5.8, 0.36, 2.0, 3.4);
  addFramedWindow(7.85, 2.38, 0, 8.2, 1.9, true);

  // South Front Wall (Framed Double-Doorway at x in [-1.6, 1.6])
  addWall(-4.8, 2.25, 7.45, 6.4, 4.1, 0.36);
  addWall(4.8, 2.25, 7.45, 6.4, 4.1, 0.36);
  addWall(0, 3.75, 7.45, 3.4, 1.0, 0.36, false);
  const doorArchTop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 0.48), trimMat);
  doorArchTop.position.set(0, 3.25, 7.45);
  const doorPostL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.0, 0.46), trimMat);
  doorPostL.position.set(-1.62, 1.82, 7.45);
  const doorPostR = doorPostL.clone();
  doorPostR.position.x = 1.62;
  group.add(doorArchTop, doorPostL, doorPostR);

  // Partition between Main Hall and West Annex (open timber archway at z in [-3.5, +0.5])
  addWall(-7.85, 2.25, -5.5, 0.36, 4.1, 4.0);
  addWall(-7.85, 2.25, 4.0, 0.36, 4.1, 7.0);
  addWall(-7.85, 3.8, -1.5, 0.36, 0.95, 4.2, false);

  // West Annex Outer Walls (with scenic West & South windows)
  addWall(-11.5, 2.25, -7.45, 7.2, 4.1, 0.36);
  addWall(-11.5, 2.25, 4.45, 7.2, 4.1, 0.36);
  addWall(-15.0, 0.88, -1.5, 0.36, 1.35, 12.2);
  addWall(-15.0, 3.8, -1.5, 0.36, 0.95, 12.2);
  addWall(-15.0, 2.38, -5.8, 0.36, 2.0, 3.4);
  addWall(-15.0, 2.38, 2.8, 0.36, 2.0, 3.4);
  addFramedWindow(-15.0, 2.38, -1.5, 5.2, 1.9, true);

  // ==================== GRAND STONE FIREPLACE & CHIMNEY CAP ====================
  const hearthBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.42, 1.55), stoneMat);
  hearthBase.position.set(0, 0.46, -6.7);
  const chimneyLower = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.6, 1.3), stoneMat);
  chimneyLower.position.set(0, 2.1, -6.85);
  const chimneyUpper = new THREE.Mesh(new THREE.BoxGeometry(1.75, 4.1, 1.1), stoneMat);
  chimneyUpper.position.set(0, 5.85, -6.92);
  chimneyUpper.castShadow = !isSoftwareGl;
  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, 1.36), stoneMat);
  chimneyCap.position.set(0, 7.92, -6.92);
  const fluePot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.45, 10), ironMat);
  fluePot.position.set(0, 8.2, -6.92);

  // Timber Mantelpiece + Brass Candlesticks + Firewood Cradle
  const mantel = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.16, 0.46), timberBeamMat);
  mantel.position.set(0, 2.05, -6.22);
  for (const cx of [-1.05, 1.05]) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.28, 10), brassMat);
    stick.position.set(cx, 2.27, -6.2);
    group.add(stick);
  }
  const firebox = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 1.12, 0.72),
    new THREE.MeshBasicMaterial({ color: 0x140b06 })
  );
  firebox.position.set(0, 1.05, -6.5);
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff6e1a });
  const embers = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), emberMat);
  embers.scale.set(1.55, 0.55, 0.85);
  embers.position.set(0, 0.8, -6.48);
  const fireLight = new THREE.PointLight(0xff8a33, 2.5, 20, 1.55);
  fireLight.position.set(0, 1.55, -5.7);
  group.add(hearthBase, chimneyLower, chimneyUpper, chimneyCap, fluePot, mantel, firebox, embers, fireLight);
  addBoxCollider(-1.64, 1.64, -7.45, -5.9);

  // ==================== WROUGHT-IRON WHEEL CHANDELIER & WARM LANTERNS ====================
  const buildChandelier = (cx: number, cy: number, cz: number, lightIntensity: number) => {
    const ch = new THREE.Group();
    ch.position.set(cx, cy, cz);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.45, 6), ironMat);
    chain.position.y = 0.72;
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.045, 8, 24), ironMat);
    wheel.rotation.x = Math.PI / 2;
    ch.add(chain, wheel);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.68, 6), ironMat);
      spoke.rotation.z = Math.PI / 2;
      spoke.rotation.y = a;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), lanternGlowMat);
      bulb.position.set(Math.cos(a) * 0.85, 0.11, Math.sin(a) * 0.85);
      ch.add(spoke, bulb);
    }
    const pLight = new THREE.PointLight(0xffcc82, lightIntensity, 24, 1.45);
    pLight.position.y = -0.15;
    ch.add(pLight);
    group.add(ch);
  };
  buildChandelier(0, 5.15, 0, 1.65);
  buildChandelier(-11.5, 4.45, -1.5, 1.25);

  // Leather Armchairs + Persian Lodge Rug + Solid Oak Coffee/Map Table near Fireplace
  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.03, 3.6),
    new THREE.MeshStandardMaterial({ color: 0x6b2823, roughness: 0.95 })
  );
  rug.position.set(0, 0.365, -4.0);
  const rugBorder = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 0.02, 3.9),
    new THREE.MeshStandardMaterial({ color: 0x9c7238, roughness: 0.95 })
  );
  rugBorder.position.set(0, 0.36, -4.0);
  group.add(rugBorder, rug);

  const coffeeTable = new THREE.Group();
  coffeeTable.position.set(0, 0.35, -4.15);
  const tblTop = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.09, 1.05), floorMat);
  tblTop.position.y = 0.52;
  coffeeTable.add(tblTop);
  for (const lx of [-0.74, 0.74]) {
    for (const lz of [-0.42, 0.42]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), timberBeamMat);
      leg.position.set(lx, 0.25, lz);
      coffeeTable.add(leg);
    }
  }
  // Map parchment roll on table
  const mapRoll = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.65),
    new THREE.MeshStandardMaterial({ color: 0xd9c7a3, roughness: 0.9 })
  );
  mapRoll.rotation.x = -Math.PI / 2;
  mapRoll.rotation.z = 0.14;
  mapRoll.position.set(-0.1, 0.57, 0);
  coffeeTable.add(mapRoll);
  group.add(coffeeTable);
  addBoxCollider(-0.92, 0.92, -4.72, -3.58);

  const buildChair = (cx: number, cz: number, ry: number) => {
    const ch = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.42, 0.95), leatherMat);
    seat.position.y = 0.21;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.85, 0.25), leatherMat);
    back.position.set(0, 0.62, -0.35);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.95), leatherMat);
    armL.position.set(-0.42, 0.42, 0);
    const armR = armL.clone();
    armR.position.x = 0.42;
    ch.add(seat, back, armL, armR);
    ch.position.set(cx, 0.35, cz);
    ch.rotation.y = ry;
    group.add(ch);
    addBoxCollider(cx - 0.56, cx + 0.56, cz - 0.54, cz + 0.54);
  };
  buildChair(-2.3, -4.5, 0.75);
  buildChair(2.3, -4.5, -0.75);

  // Outfitter Shop Counter, Tactical Gear Locker & Illuminated Display Gun Rack (East side of Main Hall)
  const shopCounter = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.05, 3.8), timberBeamMat);
  shopCounter.position.set(5.6, 0.88, 3.2);
  shopCounter.castShadow = !isSoftwareGl;
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.1, 3.95), floorMat);
  counterTop.position.set(5.6, 1.43, 3.2);
  const counterLantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), lanternGlowMat);
  counterLantern.position.set(5.6, 1.6, 1.85);
  const gunRack = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.25, 2.9), trimMat);
  gunRack.position.set(7.2, 1.48, 3.2);
  const rackBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.85, 2.55), velvetMat);
  rackBack.position.set(7.02, 1.5, 3.2);
  group.add(shopCounter, counterTop, counterLantern, gunRack, rackBack);

  // Rifle mounted horizontally on Brass & Walnut Display Stand atop Shop Counter
  const rifleDisplay = new THREE.Group();
  rifleDisplay.position.set(5.6, 1.48, 3.95);
  const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.86), trimMat);
  standBase.position.y = 0.025;
  const cradleF = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.22, 8), brassMat);
  cradleF.position.set(0, 0.14, 0.28);
  const cradleB = cradleF.clone();
  cradleB.position.set(0, 0.13, -0.26);
  const rStock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.62), floorMat);
  rStock.position.set(0, 0.25, -0.1);
  const rButt = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.12, 0.2), floorMat);
  rButt.position.set(0, 0.22, -0.36);
  rButt.rotation.x = 0.12;
  const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.68, 8), ironMat);
  rBarrel.rotation.x = Math.PI / 2;
  rBarrel.position.set(0, 0.29, 0.22);
  const rScope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8), ironMat);
  rScope.rotation.x = Math.PI / 2;
  rScope.position.set(0, 0.35, -0.02);
  const rScopeRingF = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.04, 8), brassMat);
  rScopeRingF.rotation.x = Math.PI / 2;
  rScopeRingF.position.set(0, 0.35, 0.1);
  const rScopeRingB = rScopeRingF.clone();
  rScopeRingB.position.z = -0.14;
  rifleDisplay.add(standBase, cradleF, cradleB, rStock, rButt, rBarrel, rScope, rScopeRingF, rScopeRingB);
  group.add(rifleDisplay);

  // Ammo Carton & Brass Cartridge Display Boxes on Shop Counter
  const ammoBoxMat = new THREE.MeshStandardMaterial({ color: 0x2c422c, roughness: 0.72 });
  const ammoBox1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.2), ammoBoxMat);
  ammoBox1.position.set(5.45, 1.55, 2.55);
  ammoBox1.rotation.y = 0.22;
  const ammoBox2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.18), brassMat);
  ammoBox2.position.set(5.72, 1.535, 2.75);
  ammoBox2.rotation.y = -0.18;
  group.add(ammoBox1, ammoBox2);

  // Three Vertical Rifles / Shotguns racked inside the illuminated wall display
  for (const rz of [2.35, 3.2, 4.05]) {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.11), floorMat);
    stock.position.set(6.95, 0.92, rz);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.019, 0.78, 8), ironMat);
    barrel.position.set(6.95, 1.56, rz);
    const peg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.04), brassMat);
    peg.position.set(6.95, 1.42, rz);
    group.add(stock, barrel, peg);
  }

  // Steel Tactical Outfitter Gear Locker next to Display Rack (South-East wall)
  const lockerMat = new THREE.MeshStandardMaterial({ color: 0x2c362e, roughness: 0.52, metalness: 0.58 });
  const lockerGroup = new THREE.Group();
  lockerGroup.position.set(7.18, 0.35, 5.65);
  const lockerBody = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.24, 1.25), lockerMat);
  lockerBody.position.y = 1.12;
  lockerBody.castShadow = !isSoftwareGl;
  const lockerCrown = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 1.32), ironMat);
  lockerCrown.position.y = 2.26;
  const doorL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.02, 0.54), lockerMat);
  doorL.position.set(-0.36, 1.12, -0.3);
  const doorR = doorL.clone();
  doorR.position.z = 0.3;
  const lockBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.04), brassMat);
  lockBar.position.set(-0.39, 1.14, -0.02);
  const handleR = lockBar.clone();
  handleR.position.z = 0.05;
  lockerGroup.add(lockerBody, lockerCrown, doorL, doorR, lockBar, handleR);
  // Decorative vent louvers & ammo case atop locker
  for (const vy of [1.85, 1.93, 2.01]) {
    for (const vz of [-0.3, 0.3]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.34), ironMat);
      vent.position.set(-0.37, vy, vz);
      lockerGroup.add(vent);
    }
  }
  const topAmmoCase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.62), ammoBoxMat);
  topAmmoCase.position.set(0, 2.42, -0.14);
  topAmmoCase.rotation.y = 0.16;
  lockerGroup.add(topAmmoCase);
  group.add(lockerGroup);

  addBoxCollider(4.95, 7.65, 1.2, 6.32);

  // Timber Bunk / Rest Corner (Southeast corner)
  const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.48, 1.3), timberBeamMat);
  bedFrame.position.set(5.6, 0.59, -5.8);
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.22, 1.15), velvetMat);
  mattress.position.set(5.6, 0.92, -5.8);
  const pillow = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.14, 0.82),
    new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.88 })
  );
  pillow.position.set(6.35, 1.08, -5.8);
  group.add(bedFrame, mattress, pillow);
  addBoxCollider(4.45, 6.75, -6.48, -5.12);

  // Taxidermy Pedestals & Wall Plaques
  const slotMeshes = new Map<string, THREE.Group>();
  const interactTargets: LodgeInteractTarget[] = [
    {
      type: 'shop',
      label: 'Open Outfitter Shop',
      position: new THREE.Vector3(5.2, LODGE_GROUND_Y + 1.2, 3.2),
    },
    {
      type: 'sleep',
      label: 'Rest & Advance Time (+6 hrs)',
      position: new THREE.Vector3(5.6, LODGE_GROUND_Y + 1.0, -5.8),
    },
  ];

  LODGE_SLOTS.forEach((slot) => {
    const slotAnchor = new THREE.Group();
    slotAnchor.position.set(slot.position[0], slot.position[1], slot.position[2]);
    slotAnchor.rotation.y = slot.defaultRotationY;
    group.add(slotAnchor);

    if (slot.mountType === 'full_body') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.28, 0.36, 16), timberBeamMat);
      base.position.y = 0.18;
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 0.06, 16), velvetMat);
      trim.position.y = 0.37;
      slotAnchor.add(base, trim);
      const mountRoot = new THREE.Group();
      mountRoot.position.y = 0.4;
      slotAnchor.add(mountRoot);
      slotMeshes.set(slot.id, mountRoot);
      const [sx, , sz] = slot.position;
      addBoxCollider(sx - 1.12, sx + 1.12, sz - 1.12, sz + 1.12);
    } else {
      const plaque = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.42, 0.08, 12), floorMat);
      plaque.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.025, 8, 24), brassMat);
      slotAnchor.add(plaque, rim);
      const mountRoot = new THREE.Group();
      mountRoot.position.set(0, -0.04, 0.04);
      slotAnchor.add(mountRoot);
      slotMeshes.set(slot.id, mountRoot);
    }

    interactTargets.push({
      type: 'taxidermy_slot',
      slotId: slot.id,
      label: `Taxidermy: ${slot.label}`,
      position: new THREE.Vector3(
        slot.position[0],
        LODGE_GROUND_Y + slot.position[1],
        slot.position[2]
      ),
    });
  });

  const syncMounts = (mounts: TaxidermyMount[], _playerLevel: number) => {
    slotMeshes.forEach((container) => {
      while (container.children.length > 0) {
        container.remove(container.children[0]);
      }
    });

    mounts.forEach((mount) => {
      const container = slotMeshes.get(mount.slotId);
      if (!container) return;
      const h = mount.harvest;
      const rig = buildArticulatedAnimal(
        h.speciesId,
        h.gender,
        h.furVariation,
        h.antlerSeed,
        h.antlerScale,
        textures.spottedFur
      );
      const isHead = mount.mountType === 'head_plaque';
      rig.applyTaxidermyPose(mount.pose, isHead);
      if (!isHead) {
        rig.root.rotation.y = mount.rotationY;
        if (h.speciesId === 'moose' || h.speciesId === 'elk' || h.speciesId === 'bison') {
          rig.root.scale.setScalar(0.82);
        }
      } else {
        rig.root.scale.setScalar(0.78);
      }
      container.add(rig.root);
    });
  };

  const update = (time: number) => {
    fireLight.intensity = 2.2 + Math.sin(time * 9.5) * 0.28 + Math.cos(time * 16.0) * 0.16;
    embers.scale.y = 0.55 + Math.sin(time * 7) * 0.06;
  };

  const isInsideLodge = (x: number, z: number) => {
    const inMain = x >= -8.0 && x <= 8.0 && z >= -7.6 && z <= 7.6;
    const inAnnex = x >= -15.2 && x <= -8.0 && z >= -7.6 && z <= 4.6;
    return inMain || inAnnex;
  };

  const getFloorHeight = (x: number, z: number) => {
    const inMain = x >= -8.1 && x <= 8.1 && z >= -7.55 && z <= 7.55;
    const inAnnex = x >= -15.1 && x <= -8.1 && z >= -7.55 && z <= 4.55;
    const inPorch = x >= -5.0 && x <= 5.0 && z >= 7.55 && z <= 11.0;
    if (inMain || inAnnex || inPorch) {
      return LODGE_GROUND_Y + 0.35;
    }
    if (x >= -2.25 && x <= 2.25 && z > 11.0 && z <= 12.65) {
      const t = 1 - (z - 11.0) / 1.65;
      return LODGE_GROUND_Y + 0.35 * Math.max(0, Math.min(1, t));
    }
    return null;
  };

  return {
    group,
    colliders,
    interactTargets,
    syncMounts,
    update,
    isInsideLodge,
    getFloorHeight,
  };
}
