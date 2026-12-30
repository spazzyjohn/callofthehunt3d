import * as THREE from 'three';
import { LodgeBoxCollider } from './lodge';
import { HARBOUR_GROUND_Y, WATER_LEVEL } from './terrain';
import { ProceduralTexturePack } from './textures';

export interface HarbourInteractTarget {
  type: 'vehicle_shop';
  label: string;
  position: THREE.Vector3;
}

export interface HarbourHandles {
  group: THREE.Group;
  colliders: LodgeBoxCollider[];
  interactTargets: HarbourInteractTarget[];
  getFloorHeight: (x: number, z: number) => number | null;
  dispose: () => void;
}

// Deterministic pseudo-random helper so rocks, planks & props always match cleanly
function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makeHarbourSignTex(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Rich stained cedar plank backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, '#2c1f14');
  bg.addColorStop(0.5, '#1f160e');
  bg.addColorStop(1, '#261b11');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle horizontal wood grain lines
  ctx.strokeStyle = 'rgba(255, 224, 178, 0.045)';
  ctx.lineWidth = 2;
  for (let y = 12; y < canvas.height; y += 14) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(320, y + ((y % 28) - 14) * 0.25, 680, y - ((y % 28) - 14) * 0.25, canvas.width, y);
    ctx.stroke();
  }

  // Double gold bevel border
  ctx.strokeStyle = '#c89b48';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
  ctx.strokeStyle = 'rgba(232, 198, 120, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);

  // Decorative anchor / compass medallions flanking text
  const drawMedallion = (cx: number, cy: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#d4af64';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#d4af64';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(7, -6);
      ctx.lineTo(0, 0);
      ctx.lineTo(-7, -6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawMedallion(92, canvas.height / 2);
  drawMedallion(canvas.width - 92, canvas.height / 2);

  // Main carved typography with subtle shadow
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.font = 'bold 54px Georgia, serif';
  ctx.fillText(title, canvas.width / 2 + 2, 108);
  ctx.fillStyle = '#f6ecd7';
  ctx.fillText(title, canvas.width / 2, 105);

  // Accent rule
  ctx.strokeStyle = '#c89b48';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(195, 130);
  ctx.lineTo(canvas.width - 195, 130);
  ctx.stroke();

  ctx.fillStyle = '#dfc07a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFuelDialTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f4eedd';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 236, 236);

  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(26, 28, 204, 42);
  ctx.fillStyle = '#fff8ec';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MARINE FUEL 87', 128, 56);

  // Number windows
  ctx.fillStyle = '#18181b';
  ctx.fillRect(36, 86, 184, 48);
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('0 0 0 . 0', 128, 120);

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('GALLONS', 128, 156);

  ctx.fillStyle = '#18181b';
  ctx.fillRect(46, 170, 164, 42);
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('$ 0 0 . 0 0', 128, 199);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLifeRingTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#ea4c23';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(i * 64 + 14, 0, 32, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNauticalChartTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e7dcc2';
  ctx.fillRect(0, 0, 512, 384);

  // Subtle contour river bay shape
  ctx.fillStyle = '#a6c6cc';
  ctx.beginPath();
  ctx.moveTo(0, 220);
  ctx.bezierCurveTo(110, 180, 170, 260, 260, 220);
  ctx.bezierCurveTo(350, 175, 420, 235, 512, 195);
  ctx.lineTo(512, 384);
  ctx.lineTo(0, 384);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#6f8f96';
  ctx.lineWidth = 2;
  for (let off = 14; off <= 42; off += 14) {
    ctx.beginPath();
    ctx.moveTo(0, 220 + off);
    ctx.bezierCurveTo(110, 180 + off, 170, 260 + off, 260, 220 + off);
    ctx.bezierCurveTo(350, 175 + off, 420, 235 + off, 512, 195 + off);
    ctx.stroke();
  }

  // Compass grid & header
  ctx.strokeStyle = 'rgba(74, 56, 38, 0.25)';
  ctx.lineWidth = 1;
  for (let x = 64; x < 512; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 384); ctx.stroke();
  }
  for (let y = 64; y < 384; y += 64) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
  }

  ctx.strokeStyle = '#3b2b1d';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 364);

  ctx.fillStyle = '#3b2b1d';
  ctx.font = 'bold 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('MOSSBROOK RIVER & COVE', 256, 56);
  ctx.font = '16px Georgia, serif';
  ctx.fillText('Soundings in Feet  •  Scale 1:2500', 256, 82);

  // Red dashed navigation channel
  ctx.strokeStyle = '#b91c1c';
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(230, 238);
  ctx.quadraticCurveTo(285, 295, 380, 345);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildDisplayOutboardMotor(
  cowlHex: number,
  stripeHex: number,
  metalMat: THREE.Material,
  brassMat: THREE.Material
): THREE.Group {
  const mGrp = new THREE.Group();
  const cowlMat = new THREE.MeshStandardMaterial({ color: cowlHex, roughness: 0.26, metalness: 0.42 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: stripeHex, roughness: 0.3, metalness: 0.28 });

  const cowling = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.16, 8, 14), cowlMat);
  cowling.rotation.x = Math.PI / 2;
  cowling.scale.set(0.95, 1.0, 1.15);
  cowling.position.set(0, 0.26, 0.04);

  const cowlCrown = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.32), cowlMat);
  cowlCrown.position.set(0, 0.37, 0.02);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.036, 0.31), stripeMat);
  stripe.position.set(0, 0.26, 0.04);

  const clampBracket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.12), metalMat);
  clampBracket.position.set(0, 0.08, -0.05);

  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.68, 0.15), metalMat);
  leg.position.set(0, -0.18, 0.04);

  const skeg = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.22, 0.18), metalMat);
  skeg.position.set(0, -0.52, 0.06);

  const cavFin = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.022, 0.19), metalMat);
  cavFin.position.set(0, -0.38, 0.09);

  const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.5, 8), metalMat);
  tiller.rotation.x = Math.PI / 2;
  tiller.position.set(-0.08, 0.16, -0.23);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 8), new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.9 }));
  grip.rotation.x = Math.PI / 2;
  grip.position.set(-0.08, 0.16, -0.44);

  const propHub = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.09, 10), brassMat);
  propHub.rotation.x = Math.PI / 2;
  propHub.position.set(0, -0.46, 0.17);

  mGrp.add(cowling, cowlCrown, stripe, clampBracket, leg, skeg, cavFin, tiller, grip, propHub);
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.056, 0.015), brassMat);
    blade.position.set(0, -0.46, 0.16);
    blade.rotation.z = (b / 3) * Math.PI * 2;
    blade.rotation.y = 0.28;
    mGrp.add(blade);
  }
  return mGrp;
}

function buildSlattedCrate(
  w: number,
  h: number,
  d: number,
  woodMat: THREE.Material,
  frameMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, h - 0.04, d - 0.04), woodMat);
  g.add(core);
  const t = 0.05;
  // Corner framing posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(t, h, t), frameMat);
      post.position.set(sx * (w / 2 - t / 2), 0, sz * (d / 2 - t / 2));
      g.add(post);
    }
  }
  // Top & bottom perimeter rails
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const railX = new THREE.Mesh(new THREE.BoxGeometry(w, t, t), frameMat);
      railX.position.set(0, sy * (h / 2 - t / 2), sz * (d / 2 - t / 2));
      g.add(railX);
    }
    for (const sx of [-1, 1]) {
      const railZ = new THREE.Mesh(new THREE.BoxGeometry(t, t, d), frameMat);
      railZ.position.set(sx * (w / 2 - t / 2), sy * (h / 2 - t / 2), 0);
      g.add(railZ);
    }
  }
  // Front/back diagonal brace
  const diagLen = Math.hypot(w - t * 2, h - t * 2);
  const diagAng = Math.atan2(h - t * 2, w - t * 2);
  for (const sz of [-1, 1]) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(diagLen, t * 0.72, t * 0.45), frameMat);
    brace.position.set(0, 0, sz * (d / 2 - t * 0.25));
    brace.rotation.z = diagAng * sz;
    g.add(brace);
  }
  return g;
}

function buildDoubleCleat(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.22), mat);
  base.position.y = 0.012;
  const stemL = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.07, 6), mat);
  stemL.position.set(0, 0.048, -0.055);
  const stemR = stemL.clone();
  stemR.position.z = 0.055;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8), mat);
  bar.rotation.x = Math.PI / 2;
  bar.position.y = 0.088;
  g.add(base, stemL, stemR, bar);
  return g;
}

function buildPitchedGableRoof(
  spanX: number,
  lengthZ: number,
  riseH: number,
  overhangX: number,
  overhangZ: number,
  roofMat: THREE.Material,
  ribMat: THREE.Material,
  trimMat: THREE.Material,
  gableWallMat: THREE.Material,
  castShadow: boolean
): THREE.Group {
  const grp = new THREE.Group();
  const halfW = spanX * 0.5 + overhangX;
  const totalZ = lengthZ + overhangZ * 2;
  const slopeLen = Math.hypot(halfW, riseH);
  const slopeAng = Math.atan2(riseH, halfW);

  // Solid triangular gable infill panels front & back (flush with wall ends)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-spanX * 0.5, 0);
  gableShape.lineTo(spanX * 0.5, 0);
  gableShape.lineTo(0, riseH - 0.04);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.24, bevelEnabled: false });
  for (const sz of [-1, 1]) {
    const gMesh = new THREE.Mesh(gableGeo, gableWallMat);
    gMesh.position.set(0, 0, sz * (lengthZ * 0.5 - 0.12) - 0.12);
    gMesh.castShadow = castShadow;
    gMesh.receiveShadow = true;
    grp.add(gMesh);
  }

  // Left & Right sloped roof decks
  const deckGeo = new THREE.BoxGeometry(slopeLen, 0.11, totalZ);
  for (const side of [-1, 1]) {
    const deck = new THREE.Mesh(deckGeo, roofMat);
    deck.position.set(side * (halfW * 0.5), riseH * 0.5, 0);
    deck.rotation.z = -side * slopeAng;
    deck.castShadow = castShadow;
    deck.receiveShadow = true;
    grp.add(deck);
  }

  // Standing-seam corrugated metal ribs batched via InstancedMesh
  const ribSpacing = 0.62;
  const ribCountPerSide = Math.max(2, Math.floor(totalZ / ribSpacing));
  const ribGeo = new THREE.BoxGeometry(slopeLen + 0.04, 0.055, 0.045);
  const ribInst = new THREE.InstancedMesh(ribGeo, ribMat, ribCountPerSide * 2);
  const dummy = new THREE.Object3D();
  let rIdx = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < ribCountPerSide; i++) {
      const zPos = -totalZ * 0.5 + 0.28 + (i / (ribCountPerSide - 1)) * (totalZ - 0.56);
      dummy.position.set(side * (halfW * 0.5), riseH * 0.5 + 0.068, zPos);
      dummy.rotation.set(0, 0, -side * slopeAng);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ribInst.setMatrixAt(rIdx++, dummy.matrix);
    }
  }
  ribInst.instanceMatrix.needsUpdate = true;
  ribInst.receiveShadow = true;
  grp.add(ribInst);

  // Heavy metal ridge cap beam
  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, totalZ + 0.06), ribMat);
  ridgeCap.position.set(0, riseH + 0.06, 0);
  grp.add(ridgeCap);

  // Exposed overhanging bargeboards & fascia trim
  const bargeGeo = new THREE.BoxGeometry(slopeLen + 0.12, 0.22, 0.1);
  for (const sz of [-1, 1]) {
    for (const side of [-1, 1]) {
      const barge = new THREE.Mesh(bargeGeo, trimMat);
      barge.position.set(side * (halfW * 0.5), riseH * 0.5 - 0.06, sz * (totalZ * 0.5 - 0.04));
      barge.rotation.z = -side * slopeAng;
      grp.add(barge);
    }
  }
  // Eave fascia & metal rain gutters along both sides
  const gutterGeo = new THREE.BoxGeometry(0.11, 0.1, totalZ + 0.04);
  const fasciaGeo = new THREE.BoxGeometry(0.08, 0.2, totalZ);
  for (const side of [-1, 1]) {
    const fascia = new THREE.Mesh(fasciaGeo, trimMat);
    fascia.position.set(side * (halfW - 0.04), -0.06, 0);
    const gutter = new THREE.Mesh(gutterGeo, ribMat);
    gutter.position.set(side * (halfW + 0.06), -0.08, 0);
    grp.add(fascia, gutter);
  }

  // Exposed timber rafter tails underneath eaves
  const rafterCount = Math.max(4, Math.floor(totalZ / 1.15));
  const rafterGeo = new THREE.BoxGeometry(overhangX + 0.35, 0.12, 0.1);
  const rafterInst = new THREE.InstancedMesh(rafterGeo, trimMat, rafterCount * 2);
  let tIdx = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < rafterCount; i++) {
      const zPos = -totalZ * 0.5 + 0.45 + (i / (rafterCount - 1)) * (totalZ - 0.9);
      dummy.position.set(side * (spanX * 0.5 + overhangX * 0.45), -0.02, zPos);
      dummy.rotation.set(0, 0, -side * slopeAng);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rafterInst.setMatrixAt(tIdx++, dummy.matrix);
    }
  }
  rafterInst.instanceMatrix.needsUpdate = true;
  grp.add(rafterInst);

  return grp;
}

export function buildMiniHarbour(textures: ProceduralTexturePack, isSoftwareGl: boolean): HarbourHandles {
  const group = new THREE.Group();
  const colliders: LodgeBoxCollider[] = [];
  const interactTargets: HarbourInteractTarget[] = [];
  const createdTextures: THREE.Texture[] = [];

  const QUAY_Y = HARBOUR_GROUND_Y + 0.12;
  const PIER_Y = WATER_LEVEL + 0.64;

  // Materials
  const weatheredWoodMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x8e6b4a,
    roughness: 0.86,
  });
  const plankInstMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0xffffff,
    roughness: 0.88,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    color: 0x4b3523,
    roughness: 0.92,
  });
  const cedarTrimMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x62432a,
    roughness: 0.84,
  });
  const shopWallMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x9b744d,
    roughness: 0.84,
  });
  const battenMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e26,
    roughness: 0.86,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    color: 0x8b867d,
    roughness: 0.94,
  });
  const riprapMat = new THREE.MeshStandardMaterial({
    map: textures.terrainRock,
    normalMap: textures.terrainRockNormal,
    color: 0xffffff,
    roughness: 0.96,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x8c8d88,
    roughness: 0.92,
  });
  const yellowPaintMat = new THREE.MeshStandardMaterial({
    color: 0xe3b23c,
    roughness: 0.68,
  });
  const tinRoofMat = new THREE.MeshStandardMaterial({
    color: 0x2f414d,
    roughness: 0.48,
    metalness: 0.46,
  });
  const roofRibMat = new THREE.MeshStandardMaterial({
    color: 0x1f2b33,
    roughness: 0.42,
    metalness: 0.62,
  });
  const awningMat = new THREE.MeshStandardMaterial({
    color: 0x214e3a,
    roughness: 0.88,
  });
  const awningTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe8dcc4,
    roughness: 0.86,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x252a2e,
    roughness: 0.44,
    metalness: 0.74,
  });
  const steelBandMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    roughness: 0.34,
    metalness: 0.82,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a644,
    roughness: 0.25,
    metalness: 0.88,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x181a1c,
    roughness: 0.9,
  });
  const fuelRedMat = new THREE.MeshStandardMaterial({
    color: 0xb91f1c,
    roughness: 0.34,
    metalness: 0.22,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: 0xb99b66,
    roughness: 0.95,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0xab8255,
    roughness: 0.88,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    color: 0x654124,
    roughness: 0.9,
  });
  const coolerMat = new THREE.MeshStandardMaterial({
    color: 0xedf2f7,
    roughness: 0.34,
    metalness: 0.04,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.42,
  });
  const buoyRedMat = new THREE.MeshStandardMaterial({
    color: 0xd93829,
    roughness: 0.44,
    metalness: 0.16,
  });
  const greenBuoyMat = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.44,
    metalness: 0.16,
  });
  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd896,
    emissive: 0xffa840,
    emissiveIntensity: 0.72,
    roughness: 0.18,
    metalness: 0.1,
  });
  const lanternGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd880 });

  const signTex = makeHarbourSignTex('MOSSBROOK MARINE & MOTORS', 'BOATS  •  OUTBOARDS  •  FUEL  •  ATV GEAR');
  const fuelDialTex = makeFuelDialTex();
  const lifeRingTex = makeLifeRingTex();
  const chartTex = makeNauticalChartTex();
  createdTextures.push(signTex, fuelDialTex, lifeRingTex, chartTex);

  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.56 });
  const fuelDialMat = new THREE.MeshStandardMaterial({ map: fuelDialTex, emissiveMap: fuelDialTex, emissive: 0x332c1d, emissiveIntensity: 0.4, roughness: 0.3 });
  const lifeRingMat = new THREE.MeshStandardMaterial({ map: lifeRingTex, roughness: 0.58 });
  const chartMat = new THREE.MeshStandardMaterial({ map: chartTex, roughness: 0.72 });

  const addShadowMesh = (mesh: THREE.Mesh, cast = !isSoftwareGl, receive = true) => {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    group.add(mesh);
    return mesh;
  };

  const castS = !isSoftwareGl;
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // ===========================================================================
  // 1. RIVERBANK RIPRAP SEAWALL & TIMBER BULKHEAD CRIBBING
  // ===========================================================================
  const boulderGeo = new THREE.DodecahedronGeometry(0.62, 1);
  const boulderCount = 96;
  const riprapInst = new THREE.InstancedMesh(boulderGeo, riprapMat, boulderCount);
  for (let i = 0; i < boulderCount; i++) {
    const t = i / (boulderCount - 1);
    const bx = 2.2 + t * 23.8 + (hash01(i * 3.1) - 0.5) * 0.65;
    const row = i % 3;
    const bz = 96.45 + row * 0.68 + (hash01(i * 5.7) - 0.5) * 0.42;
    const by = QUAY_Y - 0.55 - row * 0.48 + (hash01(i * 9.2) - 0.5) * 0.25;
    dummy.position.set(bx, by, bz);
    dummy.rotation.set(hash01(i * 1.9) * Math.PI, hash01(i * 2.7) * Math.PI, hash01(i * 4.3) * Math.PI);
    dummy.scale.set(0.85 + hash01(i * 7.1) * 0.75, 0.55 + hash01(i * 8.3) * 0.45, 0.75 + hash01(i * 11.4) * 0.6);
    dummy.updateMatrix();
    riprapInst.setMatrixAt(i, dummy.matrix);
    const shade = 0.44 + hash01(i * 13.7) * 0.24;
    tmpColor.setRGB(shade * 1.03, shade * 0.99, shade * 0.92);
    riprapInst.setColorAt(i, tmpColor);
  }
  riprapInst.instanceMatrix.needsUpdate = true;
  if (riprapInst.instanceColor) riprapInst.instanceColor.needsUpdate = true;
  riprapInst.receiveShadow = true;
  group.add(riprapInst);

  // Heavy horizontal bulkhead crib logs sealing the quay face
  for (let tier = 0; tier < 3; tier++) {
    const log = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.28, 0.34), darkTimberMat);
    log.position.set(14.5, QUAY_Y - 0.38 - tier * 0.31, 97.18);
    addShadowMesh(log, false, true);
  }

  // ===========================================================================
  // 2. MULTI-PLANK QUAY BOARDWALK, SUBSTRUCTURE & FINGER PIERS (Instanced planks!)
  // ===========================================================================
  // Solid dark sub-deck base slabs (hidden slightly beneath individual planks so gaps show shadow)
  const quaySub = new THREE.Mesh(new THREE.BoxGeometry(20.9, 0.16, 4.4), darkTimberMat);
  quaySub.position.set(14.5, QUAY_Y - 0.15, 99.25);
  addShadowMesh(quaySub, castS, true);

  const apronSub = new THREE.Mesh(new THREE.BoxGeometry(15.9, 0.16, 2.92), darkTimberMat);
  apronSub.position.set(16.5, PIER_Y - 0.15, 107.0);
  addShadowMesh(apronSub, castS, true);

  const fingerCentersX = [9.5, 16.5, 23.5];
  for (const fx of fingerCentersX) {
    const fSub = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.16, 9.94), darkTimberMat);
    fSub.position.set(fx, PIER_Y - 0.15, 113.5);
    addShadowMesh(fSub, castS, true);

    // Longitudinal fascia skirt beams along finger pier sides
    for (const ox of [-1.01, 1.01]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 10.12), darkTimberMat);
      skirt.position.set(fx + ox, PIER_Y - 0.12, 113.5);
      addShadowMesh(skirt, false, true);

      // Raised timber bull-rail bumper curb on riser blocks
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 9.7), cedarTrimMat);
      curb.position.set(fx + ox * 0.91, PIER_Y + 0.075, 113.45);
      group.add(curb);
    }
    const endCap = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.28, 0.14), darkTimberMat);
    endCap.position.set(fx, PIER_Y - 0.12, 118.5);
    group.add(endCap);
  }

  // Quay front/back fascia skirt + bull-rail curb
  for (const qz of [97.02, 101.48]) {
    const qFascia = new THREE.Mesh(new THREE.BoxGeometry(21.14, 0.28, 0.14), darkTimberMat);
    qFascia.position.set(14.5, QUAY_Y - 0.12, qz);
    group.add(qFascia);
  }
  // Bull-rail curbs flanking the gangway opening on south quay edge
  for (const [cx, cw] of [[8.65, 9.2], [21.85, 6.2]] as const) {
    const qCurb = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.085, 0.16), cedarTrimMat);
    qCurb.position.set(cx, QUAY_Y + 0.06, 101.36);
    group.add(qCurb);
  }

  // Individual beveled boardwalk & pier planks via a SINGLE InstancedMesh!
  const plankMatrices: THREE.Matrix4[] = [];
  const plankColors: THREE.Color[] = [];
  const pushPlank = (x: number, y: number, z: number, sx: number, sy: number, sz: number, seed: number) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    plankMatrices.push(dummy.matrix.clone());
    const v = 0.72 + hash01(seed) * 0.34;
    const warm = 0.94 + hash01(seed * 2.1) * 0.12;
    plankColors.push(new THREE.Color(0.68 * v * warm, 0.54 * v, 0.40 * v * (2.0 - warm)));
  };

  // Quay planks running N-S across x: 4..25
  const qPlankCount = 92;
  for (let i = 0; i < qPlankCount; i++) {
    const px = 4.11 + (i / (qPlankCount - 1)) * 20.78;
    pushPlank(px, QUAY_Y - 0.028, 99.25, 0.205, 0.056, 4.46, i * 1.7 + 3);
  }
  // Apron planks running N-S across x: 8.5..24.5
  const aPlankCount = 70;
  for (let i = 0; i < aPlankCount; i++) {
    const px = 8.61 + (i / (aPlankCount - 1)) * 15.78;
    pushPlank(px, PIER_Y - 0.028, 107.0, 0.205, 0.056, 2.96, i * 2.3 + 200);
  }
  // Finger pier cross-planks running E-W across z: 108.5..118.5
  const fPlankCount = 44;
  for (let fi = 0; fi < fingerCentersX.length; fi++) {
    const fx = fingerCentersX[fi];
    for (let i = 0; i < fPlankCount; i++) {
      const pz = 108.62 + (i / (fPlankCount - 1)) * 9.76;
      pushPlank(fx, PIER_Y - 0.028, pz, 1.96, 0.056, 0.20, fi * 100 + i * 3.1 + 500);
    }
  }

  const plankUnitGeo = new THREE.BoxGeometry(1, 1, 1);
  const plankInst = new THREE.InstancedMesh(plankUnitGeo, plankInstMat, plankMatrices.length);
  for (let i = 0; i < plankMatrices.length; i++) {
    plankInst.setMatrixAt(i, plankMatrices[i]);
    plankInst.setColorAt(i, plankColors[i]);
  }
  plankInst.instanceMatrix.needsUpdate = true;
  if (plankInst.instanceColor) plankInst.instanceColor.needsUpdate = true;
  plankInst.receiveShadow = true;
  group.add(plankInst);

  // Quay shoreline pilings + longitudinal support beams
  for (let px = 4.6; px <= 24.4; px += 3.96) {
    for (const pz of [97.45, 101.08]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.4, 10), darkTimberMat);
      piling.position.set(px, QUAY_Y - 1.45, pz);
      addShadowMesh(piling, castS, true);
      if (pz === 101.08 && (px < 12.8 || px > 19.2)) {
        // Short mooring bumper posts rising slightly above quay edge
        const topPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.145, 0.36, 10), darkTimberMat);
        topPost.position.set(px, QUAY_Y + 0.18, pz);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.09, 10), ironMat);
        cap.position.set(px, QUAY_Y + 0.40, pz);
        group.add(topPost, cap);
      }
    }
  }

  // Quay rope railing posts framing both sides of the boardwalk edge
  const drapeRope = (a: THREE.Vector3, b: THREE.Vector3, sag = 0.24) => {
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.024, 6, false), ropeMat);
    group.add(tube);
  };
  const westRailXs = [4.6, 7.6, 10.6, 13.4];
  const eastRailXs = [18.6, 21.5, 24.4];
  for (const rx of [...westRailXs, ...eastRailXs]) {
    const rp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 1.04, 8), darkTimberMat);
    rp.position.set(rx, QUAY_Y + 0.52, 101.32);
    const rCap = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.06, 0.21), cedarTrimMat);
    rCap.position.set(rx, QUAY_Y + 1.05, 101.32);
    group.add(rp, rCap);
  }
  for (let i = 0; i < westRailXs.length - 1; i++) {
    drapeRope(new THREE.Vector3(westRailXs[i], QUAY_Y + 0.88, 101.32), new THREE.Vector3(westRailXs[i + 1], QUAY_Y + 0.88, 101.32), 0.16);
    drapeRope(new THREE.Vector3(westRailXs[i], QUAY_Y + 0.48, 101.32), new THREE.Vector3(westRailXs[i + 1], QUAY_Y + 0.48, 101.32), 0.13);
  }
  for (let i = 0; i < eastRailXs.length - 1; i++) {
    drapeRope(new THREE.Vector3(eastRailXs[i], QUAY_Y + 0.88, 101.32), new THREE.Vector3(eastRailXs[i + 1], QUAY_Y + 0.88, 101.32), 0.16);
    drapeRope(new THREE.Vector3(eastRailXs[i], QUAY_Y + 0.48, 101.32), new THREE.Vector3(eastRailXs[i + 1], QUAY_Y + 0.48, 101.32), 0.13);
  }

  // Pier pilings, diagonal X-braces, steel waterline bands, cleats & tire fenders
  for (const fx of fingerCentersX) {
    for (const pz of [106.2, 110.2, 114.2, 118.0]) {
      for (const ox of [-0.84, 0.84]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.145, 4.6, 10), darkTimberMat);
        piling.position.set(fx + ox, PIER_Y - 1.75, pz);
        addShadowMesh(piling, castS, true);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.138, 0.13, 10), steelBandMat);
        collar.position.set(fx + ox, PIER_Y - 0.18, pz);
        group.add(collar);
      }

      if (pz > 108) {
        // Under-pier cross-bent beam & X-braces
        const bent = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.14, 0.14), darkTimberMat);
        bent.position.set(fx, PIER_Y - 0.34, pz);
        group.add(bent);

        const brace = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.085, 0.085), darkTimberMat);
        brace.position.set(fx, PIER_Y - 0.72, pz);
        brace.rotation.z = 0.40;
        const brace2 = brace.clone();
        brace2.rotation.z = -0.40;
        group.add(brace, brace2);
      }

      if (pz === 118.0) {
        // Twin capped tip bollards
        for (const ox of [-0.84, 0.84]) {
          const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.145, 0.78, 10), darkTimberMat);
          tip.position.set(fx + ox, PIER_Y + 0.39, pz);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.095, 10), ironMat);
          cap.position.set(fx + ox, PIER_Y + 0.82, pz);
          group.add(tip, cap);
        }
      }
    }

    // Double-horned brass mooring cleats along slip edges
    const cleatSides = fx === 9.5 ? [0.85] : fx === 23.5 ? [-0.85] : [-0.85, 0.85];
    for (const cs of cleatSides) {
      for (const cz of [110.8, 113.8, 116.8]) {
        const cleat = buildDoubleCleat(brassMat);
        cleat.position.set(fx + cs, PIER_Y, cz);
        group.add(cleat);
      }
    }

    // Hanging rubber tire fenders with rope loops along slip faces
    for (const fz of [111.6, 115.6]) {
      const fSides = fx === 9.5 ? [1.09] : fx === 23.5 ? [-1.09] : [-1.09, 1.09];
      for (const fs of fSides) {
        const tire = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.088, 7, 14), rubberMat);
        tire.position.set(fx + fs, PIER_Y - 0.28, fz);
        tire.rotation.y = Math.PI / 2;
        const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6), ropeMat);
        hanger.position.set(fx + fs * 0.94, PIER_Y - 0.02, fz);
        group.add(tire, hanger);
      }
    }
  }

  // Banded 3-Pile Mooring Dolphins flanking the outer slip entrance
  for (const dx of [7.85, 25.15]) {
    const dz = 119.2;
    const isStarboard = dx > 16;
    const angles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
    for (const ang of angles) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 5.2, 10), darkTimberMat);
      p.position.set(dx + Math.cos(ang) * 0.22, PIER_Y - 1.15, dz + Math.sin(ang) * 0.22);
      p.rotation.z = Math.cos(ang) * 0.055;
      p.rotation.x = -Math.sin(ang) * 0.055;
      addShadowMesh(p, castS, true);
    }
    // Steel binding collar rings wrapping the 3-pile cluster
    for (const by of [PIER_Y + 0.35, PIER_Y + 0.95, PIER_Y + 1.25]) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.036, 7, 18), steelBandMat);
      wrap.rotation.x = Math.PI / 2;
      wrap.position.set(dx, by, dz);
      group.add(wrap);
    }
    // Solar navigation beacon cap on dolphin top
    const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.14, 10), ironMat);
    beaconBase.position.set(dx, PIER_Y + 1.48, dz);
    const beaconLight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.22, 10),
      new THREE.MeshBasicMaterial({ color: isStarboard ? 0xff4d3d : 0x22c55e })
    );
    beaconLight.position.set(dx, PIER_Y + 1.66, dz);
    const beaconHat = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.12, 10), ironMat);
    beaconHat.position.set(dx, PIER_Y + 1.82, dz);
    group.add(beaconBase, beaconLight, beaconHat);
  }

  // ===========================================================================
  // 3. STRUCTURAL TRUSS GANGWAY RAMP WITH BALUSTERS & ANTI-SLIP CLEATS
  // ===========================================================================
  // x: 13.5..18.5, z: 101.5..105.5
  const rampLen = 4.0;
  const rampDy = PIER_Y - QUAY_Y;
  const rampHyp = Math.hypot(rampLen, rampDy);
  const rampPitch = -Math.atan2(rampDy, rampLen);
  const rampMidY = (QUAY_Y + PIER_Y) * 0.5;

  const gangway = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.18, rampHyp + 0.18), weatheredWoodMat);
  gangway.position.set(16.0, rampMidY - 0.09, 103.5);
  gangway.rotation.x = rampPitch;
  addShadowMesh(gangway, castS, true);

  // Steel diamond-plate transition aprons at crest & foot of gangway
  const topPlate = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.04, 0.55), steelBandMat);
  topPlate.position.set(16.0, QUAY_Y + 0.015, 101.6);
  const botPlate = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.04, 0.55), steelBandMat);
  botPlate.position.set(16.0, PIER_Y + 0.015, 105.45);
  group.add(topPlate, botPlate);

  // Anti-slip wooden cleat treads down ramp
  const treadCount = 11;
  const treadGeo = new THREE.BoxGeometry(4.7, 0.045, 0.09);
  const treadInst = new THREE.InstancedMesh(treadGeo, cedarTrimMat, treadCount);
  for (let i = 0; i < treadCount; i++) {
    const t = (i + 0.5) / treadCount;
    const z = 101.5 + t * 4.0;
    const y = QUAY_Y * (1 - t) + PIER_Y * t + 0.018;
    dummy.position.set(16.0, y, z);
    dummy.rotation.set(rampPitch, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    treadInst.setMatrixAt(i, dummy.matrix);
  }
  treadInst.instanceMatrix.needsUpdate = true;
  treadInst.receiveShadow = true;
  group.add(treadInst);

  // Gangway side truss handrails, mid-rails, kickplates & VERTICAL BALUSTERS
  for (const sx of [-2.42, 2.42]) {
    const gx = 16.0 + sx;
    // Top steel/timber handrail
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, rampHyp + 0.12), cedarTrimMat);
    topRail.position.set(gx, rampMidY + 0.94, 103.5);
    topRail.rotation.x = rampPitch;
    // Mid steel rail
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, rampHyp), steelBandMat);
    midRail.position.set(gx, rampMidY + 0.52, 103.5);
    midRail.rotation.x = rampPitch;
    // Side kickplate girder
    const girder = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, rampHyp + 0.14), ironMat);
    girder.position.set(gx, rampMidY - 0.02, 103.5);
    girder.rotation.x = rampPitch;
    group.add(topRail, midRail, girder);

    // 7 vertical stanchions per side connecting girder -> top handrail
    const postCount = 7;
    for (let p = 0; p < postCount; p++) {
      const t = p / (postCount - 1);
      const z = 101.52 + t * 3.96;
      const yBase = QUAY_Y * (1 - t) + PIER_Y * t;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.96, 0.075), ironMat);
      post.position.set(gx, yBase + 0.48, z);
      group.add(post);
      if (p === 0 || p === postCount - 1) {
        const endKnob = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.14), cedarTrimMat);
        endKnob.position.set(gx, yBase + 0.98, z);
        group.add(endKnob);
      }
    }
  }

  // ===========================================================================
  // 4. DOCK LANTERNS, PROPS, LIFE RINGS, FLAGPOLE, SLIPWAY & CHANNEL BUOYS
  // ===========================================================================
  // Outer Pier Lantern Posts with hanging brass cage lanterns
  for (const lx of [9.5, 23.5]) {
    const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.088, 2.05, 8), darkTimberMat);
    lPost.position.set(lx, PIER_Y + 1.02, 118.0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.07), ironMat);
    arm.position.set(lx + (lx < 16 ? 0.2 : -0.2), PIER_Y + 1.96, 118.0);
    const lanternX = lx + (lx < 16 ? 0.36 : -0.36);
    const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.24, 8), lanternGlowMat);
    globe.position.set(lanternX, PIER_Y + 1.76, 118.0);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.12, 8), ironMat);
    cap.position.set(lanternX, PIER_Y + 1.92, 118.0);
    const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 8), ironMat);
    botCap.position.set(lanternX, PIER_Y + 1.63, 118.0);
    group.add(lPost, arm, globe, cap, botCap);

    // Coiled braided dock lines near cleats
    for (let r = 0; r < 3; r++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.12 + r * 0.036, 0.018, 6, 14), ropeMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(lx + (lx < 16 ? -0.32 : 0.32), PIER_Y + 0.02 + r * 0.015, 116.85);
      group.add(coil);
    }
  }

  // Outer dock lanterns use bright emissive glass globes (saves 2 forward PointLights across the whole map)

  // Two striped SOLAS life ring stations (middle pier tip & quay apron corner)
  for (const [rx, ry, rz, rotY] of [
    [16.5, PIER_Y + 0.85, 118.0, 0],
    [9.1, PIER_Y + 0.85, 106.2, Math.PI / 2],
  ]) {
    const rPost = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 1.32, 8), darkTimberMat);
    rPost.position.set(rx, ry - 0.25, rz);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.085, 10, 20), lifeRingMat);
    ring.position.set(rx + (rotY ? 0.14 : 0), ry, rz + (rotY ? 0 : -0.14));
    ring.rotation.y = rotY;
    group.add(rPost, ring);
  }

  // Slatted wooden cargo crates & iron-hooped oak barrels on quay west end
  const crate1 = buildSlattedCrate(0.96, 0.74, 0.86, crateMat, cedarTrimMat);
  crate1.position.set(5.45, QUAY_Y + 0.37, 98.4);
  crate1.rotation.y = 0.14;
  group.add(crate1);

  const crate2 = buildSlattedCrate(0.68, 0.56, 0.68, crateMat, cedarTrimMat);
  crate2.position.set(5.58, QUAY_Y + 1.02, 98.46);
  crate2.rotation.y = -0.34;
  group.add(crate2);

  for (let bi = 0; bi < 2; bi++) {
    const bx = 6.72 + bi * 0.74;
    const bz = 98.18 + bi * 0.32;
    const barrelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.29, 0.92, 14), barrelMat);
    barrelMesh.position.set(bx, QUAY_Y + 0.46, bz);
    addShadowMesh(barrelMesh, castS, true);
    for (const hy of [0.22, 0.46, 0.72]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.312, 0.014, 6, 16), ironMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(bx, QUAY_Y + hy, bz);
      group.add(hoop);
    }
  }

  // Fiberglass Fishing Cooler with latches + 2 leaning fishing rods on apron
  const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.46, 0.52), coolerMat);
  cooler.position.set(11.6, PIER_Y + 0.23, 106.7);
  cooler.rotation.y = 0.08;
  const coolerLid = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.09, 0.56), awningMat);
  coolerLid.position.set(11.6, PIER_Y + 0.49, 106.7);
  coolerLid.rotation.y = 0.08;
  addShadowMesh(cooler, castS, true);
  group.add(coolerLid);
  for (const lx of [-0.26, 0.26]) {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.03), ironMat);
    latch.position.set(11.6 + lx, PIER_Y + 0.41, 106.98);
    group.add(latch);
  }
  // Leaning cedar fishing rods against the apron post
  for (let ri = 0; ri < 2; ri++) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.018, 2.35, 6), cedarTrimMat);
    rod.position.set(9.18 + ri * 0.14, PIER_Y + 1.05, 106.45);
    rod.rotation.z = -0.22 - ri * 0.06;
    rod.rotation.x = 0.1;
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8), brassMat);
    reel.rotation.z = Math.PI / 2;
    reel.position.set(9.28 + ri * 0.16, PIER_Y + 0.52, 106.4);
    group.add(rod, reel);
  }

  // Slatted Cedar River Bench on quay boardwalk overlooking the widened river
  const benchX = 21.4;
  const benchZ = 98.2;
  for (let s = 0; s < 3; s++) {
    const seatSlat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.065, 0.15), cedarTrimMat);
    seatSlat.position.set(benchX, QUAY_Y + 0.46, benchZ - 0.17 + s * 0.17);
    group.add(seatSlat);
    const backSlat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.055), cedarTrimMat);
    backSlat.position.set(benchX, QUAY_Y + 0.66 + s * 0.14, benchZ - 0.27 - s * 0.025);
    backSlat.rotation.x = -0.16;
    group.add(backSlat);
  }
  for (const bx of [benchX - 0.88, benchX + 0.88]) {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.08), ironMat);
    legF.position.set(bx, QUAY_Y + 0.23, benchZ + 0.18);
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.08), ironMat);
    legB.position.set(bx, QUAY_Y + 0.46, benchZ - 0.22);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.48), ironMat);
    arm.position.set(bx, QUAY_Y + 0.66, benchZ - 0.02);
    group.add(legF, legB, arm);
  }

  // Harbor Tapered Flagpole with Yardarm & Pennant
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.068, 5.2, 10), whiteMat);
  flagPole.position.set(9.5, PIER_Y + 2.6, 106.2);
  const yardArm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.35, 8), whiteMat);
  yardArm.rotation.z = Math.PI / 2;
  yardArm.position.set(9.5, PIER_Y + 3.85, 106.2);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), brassMat);
  finial.position.set(9.5, PIER_Y + 5.24, 106.2);
  const pennant = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.32, 4), buoyRedMat);
  pennant.rotation.z = -Math.PI / 2;
  pennant.scale.set(0.2, 1, 1);
  pennant.position.set(10.16, PIER_Y + 4.86, 106.2);
  group.add(flagPole, yardArm, finial, pennant);

  // Sloped Ribbed Concrete Boat Launch Slipway (East of Piers, x: 25.6..30.6, z: 98..110.5)
  const rampLenE = 11.2;
  const rampSlopeE = 0.14;
  const launchSlab = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.24, rampLenE), concreteMat);
  launchSlab.position.set(28.1, WATER_LEVEL + 0.32, 103.8);
  launchSlab.rotation.x = rampSlopeE;
  addShadowMesh(launchSlab, false, true);
  // Painted yellow launch lane edge curbs
  for (const ex of [25.85, 30.35]) {
    const laneLine = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, rampLenE - 0.6), yellowPaintMat);
    laneLine.position.set(ex, WATER_LEVEL + 0.36, 103.8);
    laneLine.rotation.x = rampSlopeE;
    group.add(laneLine);
  }
  // Guide pilings with reflective orange bands framing the launch slipway
  for (const gx of [25.55, 30.65]) {
    for (const gz of [100.0, 105.8, 111.0]) {
      const buoyPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 1.85, 10), darkTimberMat);
      buoyPost.position.set(gx, WATER_LEVEL + 0.55, gz);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.22, 10), buoyRedMat);
      band.position.set(gx, WATER_LEVEL + 1.18, gz);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 10), whiteMat);
      cap.position.set(gx, WATER_LEVEL + 1.52, gz);
      group.add(buoyPost, band, cap);
    }
  }

  // Harbor Depth Gauge Post beside east finger pier
  const depthPost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.35, 0.08), whiteMat);
  depthPost.position.set(24.56, PIER_Y + 0.12, 118.0);
  group.add(depthPost);
  for (let m = 0; m < 7; m++) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.075, 0.098), m % 2 === 0 ? ironMat : buoyRedMat);
    tick.position.set(24.56, PIER_Y - 0.78 + m * 0.3, 118.0);
    group.add(tick);
  }

  // Floating Lattice-Tower Channel Buoys marking the river fairway
  const buoyCoords: [number, number, THREE.Material][] = [
    [6.5, 127.5, greenBuoyMat],
    [29.5, 127.5, buoyRedMat],
    [18.0, 146.5, whiteMat],
  ];
  for (const [bx, bz, bMat] of buoyCoords) {
    const floatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.32, 0.52, 14), bMat);
    floatBase.position.set(bx, WATER_LEVEL + 0.08, bz);
    const chime = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.04, 6, 14), ironMat);
    chime.rotation.x = Math.PI / 2;
    chime.position.set(bx, WATER_LEVEL + 0.32, bz);
    group.add(floatBase, chime);
    // 4-leg lattice tower
    for (let li = 0; li < 4; li++) {
      const a = (li / 4) * Math.PI * 2;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.05, 6), bMat);
      strut.position.set(bx + Math.cos(a) * 0.2, WATER_LEVEL + 0.78, bz + Math.sin(a) * 0.2);
      strut.rotation.z = Math.cos(a) * 0.2;
      strut.rotation.x = -Math.sin(a) * 0.2;
      group.add(strut);
    }
    const topRing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 10), bMat);
    topRing.position.set(bx, WATER_LEVEL + 1.25, bz);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), lanternGlowMat);
    beacon.position.set(bx, WATER_LEVEL + 1.42, bz);
    group.add(topRing, beacon);
  }

  // ===========================================================================
  // 5. MOSSBROOK MARINE & MOTORS BOATHOUSE SHOP (x: 7, z: 89)
  // ===========================================================================
  const SX = 7;
  const SZ = 89;
  const SY = HARBOUR_GROUND_Y;

  // Stone masonry foundation plinth skirt grounding the shop firmly on terrain
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.95, 0.7, 7.9), stoneMat);
  plinth.position.set(SX, SY - 0.32, SZ + 0.35);
  addShadowMesh(plinth, false, true);

  // Shop timber veranda deck
  const shopDeck = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.24, 7.8), weatheredWoodMat);
  shopDeck.position.set(SX, SY + 0.02, SZ + 0.4);
  addShadowMesh(shopDeck, castS, true);

  // Entry wooden step up onto veranda
  const step = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 0.52), cedarTrimMat);
  step.position.set(SX - 0.2, SY - 0.03, SZ + 4.45);
  group.add(step);

  // Walls: Back wall + Left wall + Right wall (open south storefront facing cove)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(9.2, 3.4, 0.28), shopWallMat);
  backWall.position.set(SX, SY + 1.8, SZ - 2.9);
  addShadowMesh(backWall, castS, true);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.4, 5.9), shopWallMat);
  leftWall.position.set(SX - 4.46, SY + 1.8, SZ - 0.05);
  addShadowMesh(leftWall, castS, true);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.4, 5.9), shopWallMat);
  rightWall.position.set(SX + 4.46, SY + 1.8, SZ - 0.05);
  addShadowMesh(rightWall, castS, true);

  // Corner timber pilaster trim boards + vertical board-and-batten exterior siding strips
  for (const cx of [SX - 4.5, SX + 4.5]) {
    for (const cz of [SZ - 2.95, SZ + 2.85]) {
      const corner = new THREE.Mesh(new THREE.BoxGeometry(0.38, 3.5, 0.38), battenMat);
      corner.position.set(cx, SY + 1.82, cz);
      group.add(corner);
    }
  }
  const battenGeo = new THREE.BoxGeometry(0.06, 3.35, 0.07);
  const battenInst = new THREE.InstancedMesh(battenGeo, battenMat, 22);
  let bi = 0;
  for (let i = 0; i < 10; i++) {
    dummy.position.set(SX - 4.1 + i * 0.91, SY + 1.8, SZ - 3.05);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    battenInst.setMatrixAt(bi++, dummy.matrix);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      dummy.position.set(SX + side * 4.61, SY + 1.8, SZ - 2.5 + i * 1.0);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      battenInst.setMatrixAt(bi++, dummy.matrix);
    }
  }
  battenInst.instanceMatrix.needsUpdate = true;
  group.add(battenInst);

  // Framed Mullioned Windows with warm amber interior glow on BOTH side walls!
  const addWindow = (x: number, y: number, z: number, rotY: number) => {
    const wGrp = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.38, 0.14), battenMat);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.1, 0.24), cedarTrimMat);
    sill.position.y = -0.68;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.52, 1.15, 0.16), windowGlowMat);
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.18, 0.2), battenMat);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.2), battenMat);
    wGrp.add(frame, sill, glass, mullionV, mullionH);
    wGrp.position.set(x, y, z);
    wGrp.rotation.y = rotY;
    group.add(wGrp);
  };
  addWindow(SX - 4.62, SY + 2.02, SZ - 0.15, Math.PI / 2);
  addWindow(SX + 4.62, SY + 2.02, SZ - 0.15, Math.PI / 2);

  // Solid colliders for shop back/side walls & service counter (exact original bounds)
  colliders.push(
    { minX: SX - 4.65, maxX: SX + 4.65, minZ: SZ - 3.15, maxZ: SZ - 2.65 },
    { minX: SX - 4.65, maxX: SX - 4.2, minZ: SZ - 3.05, maxZ: SZ + 2.95 },
    { minX: SX + 4.2, maxX: SX + 4.65, minZ: SZ - 3.05, maxZ: SZ + 2.95 },
    { minX: SX - 2.6, maxX: SX + 2.2, minZ: SZ + 0.45, maxZ: SZ + 1.25 }
  );

  // True Pitched Gabled Boathouse Roof with Standing-Seam Metal Ribs, Rafters & Gutters
  const shopRoof = buildPitchedGableRoof(
    9.2, 6.0, 1.65, 0.72, 0.75,
    tinRoofMat, roofRibMat, battenMat, shopWallMat, castS
  );
  shopRoof.position.set(SX, SY + 3.46, SZ - 0.05);
  group.add(shopRoof);

  // Timber-braced Green Canvas Front Awning with cream scalloped valance & posts
  const awning = new THREE.Mesh(new THREE.BoxGeometry(9.65, 0.12, 2.35), awningMat);
  awning.position.set(SX, SY + 2.95, SZ + 3.55);
  awning.rotation.x = 0.25;
  addShadowMesh(awning, castS, true);

  const valance = new THREE.Mesh(new THREE.BoxGeometry(9.68, 0.26, 0.08), awningTrimMat);
  valance.position.set(SX, SY + 2.58, SZ + 4.68);
  group.add(valance);

  // Veranda posts with stone bases & diagonal timber knee braces
  for (const px of [SX - 4.25, SX + 4.25]) {
    const pBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), stoneMat);
    pBase.position.set(px, SY + 0.26, SZ + 4.02);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.65, 0.2), battenMat);
    post.position.set(px, SY + 1.68, SZ + 4.02);
    addShadowMesh(post, castS, true);
    group.add(pBase);

    const kBrace = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.85, 0.11), battenMat);
    kBrace.position.set(px + (px < SX ? 0.34 : -0.34), SY + 2.48, SZ + 4.02);
    kBrace.rotation.z = px < SX ? -0.78 : 0.78;
    group.add(kBrace);
  }

  // Framed Carved Wooden Header Signboard Mounted Over Awning
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(6.3, 1.48, 0.18), battenMat);
  signFrame.position.set(SX, SY + 3.88, SZ + 3.75);
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(5.96, 1.24, 0.21), signMat);
  signBoard.position.set(SX, SY + 3.88, SZ + 3.75);
  group.add(signFrame, signBoard);

  // Brass Gooseneck Exterior Wall Lanterns flanking storefront sign
  for (const lx of [SX - 3.55, SX + 3.55]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.46, 6), ironMat);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(lx, SY + 3.12, SZ + 3.22);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 10), ironMat);
    shade.position.set(lx, SY + 3.04, SZ + 3.42);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), lanternGlowMat);
    bulb.position.set(lx, SY + 2.94, SZ + 3.42);
    group.add(arm, shade, bulb);
  }

  // Interior Panelled Service Counter Desk + Nautical Chart on Back Wall
  const counterBase = new THREE.Mesh(new THREE.BoxGeometry(4.65, 1.04, 0.74), battenMat);
  counterBase.position.set(SX - 0.2, SY + 0.62, SZ + 0.85);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(4.92, 0.1, 0.92), weatheredWoodMat);
  counterTop.position.set(SX - 0.2, SY + 1.18, SZ + 0.85);
  addShadowMesh(counterBase, castS, true);
  addShadowMesh(counterTop, false, true);

  // Brass counter bell & rolled chart on counter top
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), brassMat);
  bell.position.set(SX + 1.65, SY + 1.24, SZ + 0.98);
  const deskChart = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.015, 0.72), chartMat);
  deskChart.position.set(SX - 0.85, SY + 1.24, SZ + 0.86);
  deskChart.rotation.y = -0.12;
  group.add(bell, deskChart);

  // Framed large bathymetric river chart on back wall behind counter
  const chartFrame = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.85, 0.09), battenMat);
  chartFrame.position.set(SX - 1.9, SY + 2.25, SZ - 2.72);
  const wallChart = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.66, 0.11), chartMat);
  wallChart.position.set(SX - 1.9, SY + 2.25, SZ - 2.72);
  group.add(chartFrame, wallChart);

  // Warm Hanging Shop Pendant Lamps inside storefront
  for (const lx of [SX - 1.7, SX + 1.5]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.75, 6), ironMat);
    cord.position.set(lx, SY + 3.05, SZ + 1.6);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), lanternGlowMat);
    bulb.position.set(lx, SY + 2.55, SZ + 1.6);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.15, 12), awningMat);
    shade.position.set(lx, SY + 2.66, SZ + 1.6);
    group.add(cord, bulb, shade);
  }
  if (!isSoftwareGl) {
    const shopLight = new THREE.PointLight(0xffbe6b, 3.2, 16, 1.4);
    shopLight.position.set(SX, SY + 2.45, SZ + 1.95);
    group.add(shopLight);
  }

  // Outboard Motor Display Rack against back wall of shop
  const rackStand = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.14, 0.24), battenMat);
  rackStand.position.set(SX + 1.8, SY + 1.18, SZ - 2.15);
  addShadowMesh(rackStand, castS, true);
  for (const rx of [SX + 0.62, SX + 2.98]) {
    const rLeg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.18, 0.22), ironMat);
    rLeg.position.set(rx, SY + 0.62, SZ - 2.15);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.65), ironMat);
    foot.position.set(rx, SY + 0.16, SZ - 2.15);
    addShadowMesh(rLeg, false, true);
    group.add(foot);
  }
  const motor15Hp = buildDisplayOutboardMotor(0x0f4c5c, 0x38bdf8, ironMat, brassMat);
  motor15Hp.position.set(SX + 1.25, SY + 1.16, SZ - 2.02);
  const motor40Hp = buildDisplayOutboardMotor(0x1f2937, 0xfbbf24, ironMat, brassMat);
  motor40Hp.position.set(SX + 2.35, SY + 1.18, SZ - 2.02);
  motor40Hp.scale.setScalar(1.16);
  group.add(motor15Hp, motor40Hp);

  // Red Marine Fuel Jerry Cans & Spare Knobby ATV Tires displayed by shop counter
  for (let c = 0; c < 3; c++) {
    const can = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.22), fuelRedMat);
    can.position.set(SX + 3.45, SY + 0.34, SZ - 0.8 + c * 0.44);
    can.rotation.y = (c - 1) * 0.18;
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.1, 8), yellowPaintMat);
    spout.position.set(SX + 3.45, SY + 0.59, SZ - 0.8 + c * 0.44);
    addShadowMesh(can, castS, true);
    group.add(spout);
  }
  for (let t = 0; t < 3; t++) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.11, 8, 16), rubberMat);
    tire.position.set(SX - 3.65, SY + 0.42, SZ + 0.4 + t * 0.38);
    tire.rotation.y = 0.35;
    addShadowMesh(tire, castS, true);
  }

  // Marine Shop Interaction Target right in front of counter (exact preserved coordinates!)
  interactTargets.push({
    type: 'vehicle_shop',
    label: 'Open Boat, Motor & ATV Equipment Shop',
    position: new THREE.Vector3(SX - 0.2, SY + 1.5, SZ + 2.15),
  });

  // ===========================================================================
  // 6. COVERED ATV & MARINE FUEL STATION BAY (x: -2.2, z: 90)
  // ===========================================================================
  const CX = -2.2;
  const CZ = 90.0;

  // Stone-bordered concrete slab floor pad (center kept wide open for player's ATV at -2.2, 90!)
  const padBase = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.14, 5.9), concreteMat);
  padBase.position.set(CX, SY + 0.03, CZ);
  addShadowMesh(padBase, false, true);
  for (const ez of [CZ - 2.95, CZ + 2.95]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.17, 0.22), stoneMat);
    curb.position.set(CX, SY + 0.04, ez);
    group.add(curb);
  }

  // Pitched Gabled Timber-Truss Canopy Roof
  const carportRoof = buildPitchedGableRoof(
    5.1, 5.4, 0.92, 0.46, 0.46,
    tinRoofMat, roofRibMat, battenMat, battenMat, castS
  );
  carportRoof.position.set(CX, SY + 2.74, CZ);
  group.add(carportRoof);

  // Heavy Timber Posts on Stone Piers + Diagonal Knee Braces
  for (const px of [CX - 2.38, CX + 2.38]) {
    for (const pz of [CZ - 2.52, CZ + 2.52]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), stoneMat);
      pier.position.set(px, SY + 0.24, pz);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.48, 0.2), battenMat);
      p.position.set(px, SY + 1.56, pz);
      addShadowMesh(p, castS, true);
      group.add(pier);

      // Diagonal knee brace pointing inward
      const kb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.78, 0.11), battenMat);
      kb.position.set(px + (px < CX ? 0.3 : -0.3), SY + 2.46, pz);
      kb.rotation.z = px < CX ? -0.78 : 0.78;
      group.add(kb);
    }
  }

  // Vintage Marine Fuel Pump Island along West Post (clear of center ATV spawn!)
  const pumpX = CX - 2.15;
  const pumpZ = CZ - 1.55;
  const island = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 1.3), concreteMat);
  island.position.set(pumpX, SY + 0.16, pumpZ);
  const pumpBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.38, 0.56), fuelRedMat);
  pumpBody.position.set(pumpX, SY + 0.92, pumpZ);
  const pumpTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.6), whiteMat);
  pumpTop.position.set(pumpX, SY + 1.66, pumpZ);
  const dialFace = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), fuelDialMat);
  dialFace.rotation.y = Math.PI / 2;
  dialFace.position.set(pumpX + 0.236, SY + 1.24, pumpZ);
  const globeSign = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 16), lanternGlowMat);
  globeSign.rotation.z = Math.PI / 2;
  globeSign.position.set(pumpX, SY + 1.88, pumpZ);
  addShadowMesh(pumpBody, castS, true);
  group.add(island, pumpTop, dialFace, globeSign);

  // Curved black rubber fuel hose + brass nozzle
  const hoseCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(pumpX + 0.08, SY + 1.2, pumpZ + 0.29),
    new THREE.Vector3(pumpX + 0.18, SY + 0.48, pumpZ + 0.62),
    new THREE.Vector3(pumpX + 0.06, SY + 1.05, pumpZ + 0.34)
  );
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 12, 0.024, 6, false), rubberMat);
  const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.92, 10), yellowPaintMat);
  bollard.position.set(pumpX + 0.32, SY + 0.52, pumpZ - 0.55);
  group.add(hose, bollard);

  // Timber Workbench + Red Steel Toolbox along North Rear Edge of Carport
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.66), weatheredWoodMat);
  benchTop.position.set(CX + 0.2, SY + 0.96, CZ - 2.38);
  addShadowMesh(benchTop, false, true);
  for (const wx of [CX - 0.72, CX + 1.12]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.54), ironMat);
    leg.position.set(wx, SY + 0.52, CZ - 2.38);
    group.add(leg);
  }
  const toolBox = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.32, 0.28), fuelRedMat);
  toolBox.position.set(CX - 0.35, SY + 1.16, CZ - 2.38);
  const tbHandle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.04), steelBandMat);
  tbHandle.position.set(CX - 0.35, SY + 1.35, CZ - 2.38);
  const oilDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 14), awningMat);
  oilDrum.position.set(CX + 1.85, SY + 0.52, CZ - 2.15);
  addShadowMesh(oilDrum, castS, true);
  group.add(toolBox, tbHandle);

  // Overhead Canopy Shop Lamp
  const cLampShade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.14, 12), ironMat);
  cLampShade.position.set(CX, SY + 2.86, CZ);
  const cLampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), lanternGlowMat);
  cLampBulb.position.set(CX, SY + 2.76, CZ);
  group.add(cLampShade, cLampBulb);

  // Colliders for fuel island & rear workbench (keeping center ATV bay wide open!)
  colliders.push(
    { minX: pumpX - 0.42, maxX: pumpX + 0.42, minZ: pumpZ - 0.65, maxZ: pumpZ + 0.65 },
    { minX: CX - 0.9, maxX: CX + 1.3, minZ: CZ - 2.78, maxZ: CZ - 2.02 }
  );

  // ===========================================================================
  // FLOOR HEIGHT RESOLVER FOR WALKABLE HARBOUR QUAY, GANGWAY RAMP & PIERS
  // ===========================================================================
  const getFloorHeight = (x: number, z: number): number | null => {
    // Shop deck
    if (x >= SX - 4.9 && x <= SX + 4.9 && z >= SZ - 3.5 && z <= SZ + 4.3) {
      return QUAY_Y;
    }
    // ATV Carport deck
    if (x >= CX - 2.75 && x <= CX + 2.75 && z >= CZ - 2.95 && z <= CZ + 2.95) {
      return SY + 0.10;
    }
    // Main boardwalk quay
    if (x >= 4.0 && x <= 25.0 && z >= 97.0 && z <= 101.5) {
      return QUAY_Y;
    }
    // Gangway ramp (z: 101.5 -> 105.5 slopes from QUAY_Y -> PIER_Y)
    if (x >= 13.5 && x <= 18.5 && z > 101.5 && z < 105.5) {
      const t = (z - 101.5) / 4.0;
      return QUAY_Y * (1 - t) + PIER_Y * t;
    }
    // Low pier apron
    if (x >= 8.5 && x <= 24.5 && z >= 105.5 && z <= 108.5) {
      return PIER_Y;
    }
    // Three boat finger piers
    if (z > 108.5 && z <= 118.5) {
      for (const fx of fingerCentersX) {
        if (x >= fx - 1.0 && x <= fx + 1.0) return PIER_Y;
      }
    }
    return null;
  };

  const dispose = () => {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry);
        if (Array.isArray(obj.material)) obj.material.forEach((m) => materials.add(m));
        else materials.add(obj.material);
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    createdTextures.forEach((t) => t.dispose());
  };

  return { group, colliders, interactTargets, getFloorHeight, dispose };
}
