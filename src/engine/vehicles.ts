import * as THREE from 'three';

export type AtvVariant = 'ranger' | 'pro';
export type BoatVariant = 'row' | 'skiff' | 'duck';

export interface AtvRig {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  bodyGroup: THREE.Group;
  headlights: THREE.Mesh[];
  headlightBeam: THREE.SpotLight | null;
}

export interface BoatRig {
  group: THREE.Group;
  propeller: THREE.Object3D | null;
  oars: THREE.Object3D[];
  motorPivot: THREE.Object3D | null;
}

function stdMat(
  color: THREE.ColorRepresentation,
  roughness = 0.6,
  metalness = 0.1
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function makeWoodPlankTex(baseHex: string, grainHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = grainHex;
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, y, 256, 2);
  }
  for (let i = 0; i < 160; i++) {
    const y = (i * 19.3) % 256;
    ctx.globalAlpha = 0.18 + (i % 5) * 0.04;
    ctx.lineWidth = 1 + (i % 2);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(i) * 4, 170, y - Math.cos(i) * 4, 256, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 2.5);
  return tex;
}

function makeCamoHullTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3b4a33';
  ctx.fillRect(0, 0, 256, 256);
  const cols = ['#283222', '#4c5234', '#5b5138', '#222a1e'];
  for (let i = 0; i < 95; i++) {
    ctx.fillStyle = cols[i % cols.length];
    ctx.globalAlpha = 0.65;
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    ctx.beginPath();
    ctx.ellipse(x, y, 16 + (i % 24), 7 + (i % 12), (i % 6) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Marsh reed vertical streaks
  ctx.globalAlpha = 0.3;
  ctx.strokeStyle = '#786f49';
  for (let i = 0; i < 70; i++) {
    const x = (i * 23) % 256;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, 256);
    ctx.lineTo(x + Math.sin(i) * 14, 180 + (i % 40));
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeTreadTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#141615';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#252927';
  for (let y = 0; y < 128; y += 16) {
    ctx.fillRect(6, y, 48, 8);
    ctx.fillRect(74, (y + 8) % 128, 48, 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  return tex;
}

/**
 * Builds a high-detail 3D all-terrain quad bike (ATV) with sculpted body fenders,
 * coiled suspension shocks, A-arm wishbones, bull-bar winch, exposed engine fins,
 * exhaust header & chrome muffler tip, spoked alloy rims, digital dash, cargo box,
 * rear tow hitch, twin LED headlights, and rear brake lights.
 * Forward faces -Z to match player heading convention.
 */
export function buildAtvMesh(variant: AtvVariant = 'ranger', withSpotLight = false): AtvRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const isPro = variant === 'pro';
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: isPro ? '#c84b11' : '#2f5238',
    roughness: isPro ? 0.24 : 0.34,
    metalness: isPro ? 0.28 : 0.16,
    clearcoat: 0.58,
    clearcoatRoughness: 0.26,
  });
  const accentMat = stdMat(isPro ? '#18181b' : '#1d221f', 0.58, 0.22);
  const trimMat = stdMat('#1a1d1c', 0.78, 0.14);
  const frameMat = stdMat('#262c31', 0.38, 0.82);
  const rackMat = stdMat('#15181a', 0.45, 0.75);
  const chromeMat = stdMat('#cbd5e1', 0.18, 0.94);
  const engineMat = stdMat('#4b5563', 0.42, 0.78);
  const springMat = stdMat(isPro ? '#ea580c' : '#d97706', 0.32, 0.35);
  const seatMat = stdMat('#1b1918', 0.88, 0.02);
  const tireMat = new THREE.MeshStandardMaterial({
    map: makeTreadTex(),
    color: '#1b1d1c',
    roughness: 0.94,
    metalness: 0.04,
  });
  const rimMat = stdMat(isPro ? '#d4a348' : '#94a3b8', 0.24, 0.88);
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e1,
    emissive: 0xffefb8,
    emissiveIntensity: 1.05,
    roughness: 0.12,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x991b1b,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  const dashScreenMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.55,
    roughness: 0.15,
  });
  const crateMat = stdMat(isPro ? '#334155' : '#4a4332', 0.72, 0.08);
  const brassMat = stdMat('#d4a348', 0.26, 0.86);

  // 4 Knobby Off-Road Wheels with Spoked Alloy Rims, Lug Nuts & Brake Discs
  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];
  const wheelCoords: [number, number, number, boolean][] = [
    [-0.64, 0.34, -0.78, true],
    [0.64, 0.34, -0.78, true],
    [-0.66, 0.36, 0.74, false],
    [0.66, 0.36, 0.74, false],
  ];

  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.27, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const tireShoulderGeo = new THREE.TorusGeometry(0.285, 0.068, 8, 22);
  tireShoulderGeo.rotateY(Math.PI / 2);
  const treadGeo = new THREE.BoxGeometry(0.25, 0.044, 0.065);
  const rimGeo = new THREE.CylinderGeometry(0.185, 0.185, 0.25, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.29, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.018, 16);
  discGeo.rotateZ(Math.PI / 2);

  for (const [wx, wy, wz, isFront] of wheelCoords) {
    const side = wx < 0 ? -1 : 1;
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);
    const wheelSpin = new THREE.Group();
    const scale = isFront ? 0.96 : 1.05;
    wheelSpin.scale.setScalar(scale);

    wheelSpin.add(new THREE.Mesh(tireGeo, tireMat));
    for (const sOff of [-0.095, 0.095]) {
      const sh = new THREE.Mesh(tireShoulderGeo, tireMat);
      sh.position.x = sOff;
      wheelSpin.add(sh);
    }
    wheelSpin.add(new THREE.Mesh(rimGeo, rimMat));
    wheelSpin.add(new THREE.Mesh(hubGeo, frameMat));
    // 5 alloy wheel spokes on outer face
    for (let sp = 0; sp < 5; sp++) {
      const a = (sp / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.16, 0.028), chromeMat);
      spoke.position.set(side * 0.125, Math.cos(a) * 0.09, Math.sin(a) * 0.09);
      spoke.rotation.x = a;
      wheelSpin.add(spoke);
    }
    // 4 lug nuts around hub
    for (let ln = 0; ln < 4; ln++) {
      const a = (ln / 4) * Math.PI * 2;
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.025, 6), chromeMat);
      nut.rotation.z = Math.PI / 2;
      nut.position.set(side * 0.145, Math.cos(a) * 0.044, Math.sin(a) * 0.044);
      wheelSpin.add(nut);
    }
    // Inboard brake disc
    const disc = new THREE.Mesh(discGeo, engineMat);
    disc.position.x = -side * 0.145;
    wheelSpin.add(disc);
    // Angled aggressive mud lugs
    for (let t = 0; t < 14; t++) {
      const a = (t / 14) * Math.PI * 2;
      const lug = new THREE.Mesh(treadGeo, tireMat);
      lug.position.set((t % 2 === 0 ? -0.02 : 0.02), Math.cos(a) * 0.34, Math.sin(a) * 0.34);
      lug.rotation.set(a, (t % 2 === 0 ? 0.18 : -0.18), 0);
      wheelSpin.add(lug);
    }

    pivot.add(wheelSpin);
    group.add(pivot);
    wheels.push(wheelSpin);
    if (isFront) frontPivots.push(pivot);

    // Double A-Arm Wishbone Suspension
    for (const dy of [-0.04, 0.12]) {
      const aArm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.16), frameMat);
      aArm.position.set(wx * 0.62, wy + dy, wz);
      aArm.rotation.z = side * (dy < 0 ? -0.14 : -0.24);
      bodyGroup.add(aArm);
    }
    // Chrome Coilover Shock Damper + Coiled Spring Rings
    const shockGrp = new THREE.Group();
    shockGrp.position.set(wx * 0.72, wy + 0.28, wz);
    shockGrp.rotation.z = side * 0.3;
    const damper = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 10), chromeMat);
    shockGrp.add(damper);
    for (let r = 0; r < 6; r++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0085, 6, 14), springMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.y = -0.11 + r * 0.045;
      shockGrp.add(coil);
    }
    bodyGroup.add(shockGrp);
  }

  // Tubular steel chassis, skid plate & exposed ribbed engine block
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 1.76), frameMat);
  chassis.position.set(0, 0.5, -0.02);
  chassis.castShadow = true;
  bodyGroup.add(chassis);

  const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.045, 0.62), engineMat);
  skidPlate.position.set(0, 0.42, -0.82);
  skidPlate.rotation.x = 0.46;
  bodyGroup.add(skidPlate);

  // Ribbed engine cylinder block + crankcase covers
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.56), engineMat);
  engineBlock.position.set(0, 0.68, -0.08);
  bodyGroup.add(engineBlock);
  for (let fin = 0; fin < 5; fin++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.018, 0.34), frameMat);
    f.position.set(0, 0.58 + fin * 0.045, -0.1);
    bodyGroup.add(f);
  }
  const clutchCover = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.48, 12), trimMat);
  clutchCover.rotation.z = Math.PI / 2;
  clutchCover.position.set(0, 0.6, 0.06);
  bodyGroup.add(clutchCover);

  // Textured Footwells with non-slip heel guards
  for (const sx of [-0.52, 0.52]) {
    const well = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.78), trimMat);
    well.position.set(sx, 0.43, 0.02);
    const peg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.06), chromeMat);
    peg.position.set(sx * 1.15, 0.46, 0.14);
    bodyGroup.add(well, peg);
  }

  // Sculpted bevelled fenders (ExtrudeGeometry silhouette)
  const makeSidePodGeo = (len: number, h: number) => {
    const s = new THREE.Shape();
    s.moveTo(-len * 0.5, 0);
    s.lineTo(-len * 0.38, h);
    s.lineTo(len * 0.32, h * 0.92);
    s.lineTo(len * 0.5, h * 0.18);
    s.lineTo(len * 0.5, 0);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 2 });
    g.center();
    g.rotateY(Math.PI / 2);
    return g;
  };
  const frontCowl = new THREE.Mesh(makeSidePodGeo(0.84, 0.24), bodyMat);
  frontCowl.position.set(0, 0.83, -0.58);
  frontCowl.castShadow = true;
  bodyGroup.add(frontCowl);

  const hoodNose = new THREE.Mesh(makeSidePodGeo(0.5, 0.2), bodyMat);
  hoodNose.scale.set(0.58, 0.95, 1);
  hoodNose.position.set(0, 0.9, -0.82);
  hoodNose.rotation.x = 0.24;
  bodyGroup.add(hoodNose);

  // Radiator grille louvers under nose fairing
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.06), accentMat);
  grille.position.set(0, 0.72, -1.0);
  bodyGroup.add(grille);

  const rearBody = new THREE.Mesh(makeSidePodGeo(0.86, 0.23), bodyMat);
  rearBody.scale.set(1.06, 1, 1);
  rearBody.position.set(0, 0.84, 0.65);
  rearBody.castShadow = true;
  bodyGroup.add(rearBody);

  // Fender wheel flares
  for (const sx of [-0.6, 0.6]) {
    const fFlare = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 0.64), trimMat);
    fFlare.position.set(sx, 0.75, -0.76);
    fFlare.rotation.z = sx < 0 ? 0.18 : -0.18;
    const rFlare = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 0.64), trimMat);
    rFlare.position.set(sx, 0.78, 0.72);
    rFlare.rotation.z = sx < 0 ? 0.14 : -0.14;
    bodyGroup.add(fFlare, rFlare);
  }

  // Contoured Saddle Seat, Fuel Tank Pod & Gas Cap
  const tankPod = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 0.44, 14), accentMat);
  tankPod.rotation.x = Math.PI / 2;
  tankPod.scale.set(1.05, 1, 0.72);
  tankPod.position.set(0, 0.96, -0.24);
  const gasCap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.032, 12), chromeMat);
  gasCap.position.set(0, 1.11, -0.26);
  bodyGroup.add(tankPod, gasCap);

  const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.56, 8, 14), seatMat);
  seat.rotation.x = Math.PI / 2;
  seat.scale.set(1.18, 1, 0.58);
  seat.position.set(0, 0.93, 0.28);
  seat.castShadow = true;
  bodyGroup.add(seat);

  if (isPro) {
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.09), seatMat);
    backrest.position.set(0, 1.07, 0.72);
    bodyGroup.add(backrest);
  }

  // Tubular Front & Rear Cargo Racks + Waterproof Rear Hunting Crate
  const buildRack = (zPos: number, yPos: number, width: number, depth: number) => {
    const r = new THREE.Group();
    r.position.set(0, yPos, zPos);
    const barGeoX = new THREE.CylinderGeometry(0.017, 0.017, width, 8);
    barGeoX.rotateZ(Math.PI / 2);
    for (let i = -2; i <= 2; i++) {
      const b = new THREE.Mesh(barGeoX, rackMat);
      b.position.z = (i / 2) * (depth * 0.46);
      r.add(b);
    }
    const barGeoZ = new THREE.CylinderGeometry(0.017, 0.017, depth, 8);
    barGeoZ.rotateX(Math.PI / 2);
    for (const sx of [-width * 0.48, width * 0.48]) {
      const side = new THREE.Mesh(barGeoZ, rackMat);
      side.position.x = sx;
      r.add(side);
    }
    // Raised perimeter lip
    const lipFront = new THREE.Mesh(barGeoX, rackMat);
    lipFront.position.set(0, 0.08, -depth * 0.48);
    const lipBack = new THREE.Mesh(barGeoX, rackMat);
    lipBack.position.set(0, 0.08, depth * 0.48);
    r.add(lipFront, lipBack);
    bodyGroup.add(r);
  };
  buildRack(-0.66, 0.99, 0.98, 0.54);
  buildRack(0.76, 1.0, 1.04, 0.58);

  const rearCrate = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.24, 0.36), crateMat);
  rearCrate.position.set(0, 1.13, 0.88);
  const crateLatchL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.03), brassMat);
  crateLatchL.position.set(-0.22, 1.13, 0.695);
  const crateLatchR = crateLatchL.clone();
  crateLatchR.position.x = 0.22;
  bodyGroup.add(rearCrate, crateLatchL, crateLatchR);

  // Tubular Front Bull-Bar Brush Guard & Winch Fairlead
  const barGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.96, 10);
  barGeo.rotateZ(Math.PI / 2);
  const upperBar = new THREE.Mesh(barGeo, rackMat);
  upperBar.position.set(0, 0.8, -1.08);
  const lowerBar = new THREE.Mesh(barGeo, rackMat);
  lowerBar.position.set(0, 0.58, -1.07);
  bodyGroup.add(upperBar, lowerBar);
  for (const sx of [-0.42, -0.18, 0.18, 0.42]) {
    const upright = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.28, 8), rackMat);
    upright.position.set(sx, 0.69, -1.08);
    bodyGroup.add(upright);
  }
  const winchDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.18, 12), chromeMat);
  winchDrum.rotation.z = Math.PI / 2;
  winchDrum.position.set(0, 0.57, -1.04);
  bodyGroup.add(winchDrum);

  // Steering Column + Handlebars + Handguards + Backlit Digital Dash
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.44, 12), frameMat);
  stem.position.set(0, 1.12, -0.44);
  stem.rotation.x = 0.22;
  bodyGroup.add(stem);

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.82, 10), chromeMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.29, -0.39);
  bodyGroup.add(bar);

  for (const sx of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.14, 10), seatMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(sx * 0.37, 1.29, -0.39);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.095, 0.03), bodyMat);
    guard.position.set(sx * 0.35, 1.29, -0.46);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.014, 0.022), chromeMat);
    lever.position.set(sx * 0.27, 1.275, -0.435);
    bodyGroup.add(grip, guard, lever);
  }
  const dashPod = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.085, 0.12), trimMat);
  dashPod.position.set(0, 1.325, -0.46);
  dashPod.rotation.x = -0.52;
  const dashScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.052), dashScreenMat);
  dashScreen.position.set(0, 1.352, -0.422);
  dashScreen.rotation.x = -0.52;
  bodyGroup.add(dashPod, dashScreen);

  // Twin LED Headlights, Rear Brake Light & Tow Hitch
  const headlights: THREE.Mesh[] = [];
  for (const sx of [-0.24, 0.24]) {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.095, 16), trimMat);
    housing.rotation.x = Math.PI / 2;
    housing.position.set(sx, 0.875, -0.99);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.008, 8, 16), chromeMat);
    bezel.position.set(sx, 0.875, -1.036);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.056, 16), headlightMat);
    lens.rotation.y = Math.PI;
    lens.position.set(sx, 0.875, -1.04);
    bodyGroup.add(housing, bezel, lens);
    headlights.push(lens);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, 0.045), tailLightMat);
  tail.position.set(0, 0.84, 1.09);
  const hitch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.18), frameMat);
  hitch.position.set(0, 0.48, 0.96);
  const hitchBall = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), chromeMat);
  hitchBall.position.set(0, 0.545, 1.03);
  bodyGroup.add(tail, hitch, hitchBall);

  // Exhaust Header Pipe + Heat-Shielded Muffler + Chrome Tip
  const exPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.58, 10), engineMat);
  exPipe.rotation.x = Math.PI / 2;
  exPipe.position.set(0.28, 0.62, 0.34);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.52, 14), trimMat);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0.32, 0.66, 0.82);
  const exTip = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.04, 0.08, 12), chromeMat);
  exTip.rotation.x = Math.PI / 2;
  exTip.position.set(0.32, 0.66, 1.1);
  bodyGroup.add(exPipe, exhaust, exTip);

  let headlightBeam: THREE.SpotLight | null = null;
  if (withSpotLight) {
    headlightBeam = new THREE.SpotLight(0xfff1cc, 2.4, 46, 0.54, 0.5, 1.35);
    headlightBeam.position.set(0, 0.9, -1.05);
    headlightBeam.target.position.set(0, 0.2, -16);
    bodyGroup.add(headlightBeam, headlightBeam.target);
  }

  return { group, wheels, frontPivots, bodyGroup, headlights, headlightBeam };
}

/**
 * Builds a detailed sculpted wooden rowboat, riveted aluminum fishing skiff,
 * or camouflaged duck-hunting jon boat with curved hull lines, interior ribs,
 * coiled mooring rope, fuel tank, swivel seat, oars/outboard motor, and lantern.
 * Bow faces -Z.
 */
export function buildBoatMesh(variant: BoatVariant = 'row'): BoatRig {
  const group = new THREE.Group();
  const isDuck = variant === 'duck';
  const isSkiff = variant === 'skiff';

  const woodHullTex = makeWoodPlankTex('#72492a', '#442815');
  const woodBenchTex = makeWoodPlankTex('#94643c', '#5b391e');
  const camoTex = makeCamoHullTex();

  const hullMat = isDuck
    ? new THREE.MeshStandardMaterial({ map: camoTex, color: 0xffffff, roughness: 0.82, metalness: 0.06 })
    : isSkiff
    ? new THREE.MeshPhysicalMaterial({
        color: '#a8b2ba',
        roughness: 0.30,
        metalness: 0.64,
        clearcoat: 0.25,
        clearcoatRoughness: 0.38,
      })
    : new THREE.MeshStandardMaterial({ map: woodHullTex, color: 0xffffff, roughness: 0.72, metalness: 0.04 });

  const innerFloorMat = isDuck
    ? stdMat('#2c3525', 0.92, 0.04)
    : isSkiff
    ? stdMat('#4b5563', 0.68, 0.42)
    : new THREE.MeshStandardMaterial({ map: woodBenchTex, color: '#9c7550', roughness: 0.82 });

  const trimMat = stdMat(isDuck ? '#232c1d' : isSkiff ? '#273038' : '#4a2e1b', 0.56, isSkiff ? 0.45 : 0.08);
  const benchMat = isDuck
    ? stdMat('#3c4a34', 0.84, 0.04)
    : new THREE.MeshStandardMaterial({ map: woodBenchTex, color: 0xffffff, roughness: 0.74 });
  const cushionMat = stdMat(isDuck ? '#5c553b' : '#7c2d12', 0.86, 0.0);
  const metalMat = stdMat('#1f2428', 0.32, 0.82);
  const chromeMat = stdMat('#cbd5e1', 0.22, 0.92);
  const brassMat = stdMat('#cfa142', 0.26, 0.88);
  const ropeMat = stdMat('#b49b6c', 0.95, 0.0);
  const fuelTankMat = stdMat('#b91c1c', 0.36, 0.14);

  // Sculpted Pointed Hull Silhouette (ExtrudeGeometry outer & raised interior floor)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.84, 2.08);
  hullShape.lineTo(0.84, 2.08);
  hullShape.quadraticCurveTo(0.94, 0.6, 0.86, -0.82);
  hullShape.quadraticCurveTo(0.72, -1.78, 0, -2.42);
  hullShape.quadraticCurveTo(-0.72, -1.78, -0.86, -0.82);
  hullShape.quadraticCurveTo(-0.94, 0.6, -0.84, 2.08);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.46,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  const outerHull = new THREE.Mesh(hullGeo, hullMat);
  outerHull.position.y = 0.50;
  outerHull.castShadow = true;
  outerHull.receiveShadow = true;
  group.add(outerHull);

  // Inner recessed deck floor liner (distinct material contrast inside boat)
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-0.70, 1.94);
  deckShape.lineTo(0.70, 1.94);
  deckShape.quadraticCurveTo(0.78, 0.58, 0.72, -0.78);
  deckShape.quadraticCurveTo(0.58, -1.62, 0, -2.14);
  deckShape.quadraticCurveTo(-0.58, -1.62, -0.72, -0.78);
  deckShape.quadraticCurveTo(-0.78, 0.58, -0.70, 1.94);

  const innerGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 0.09,
    bevelEnabled: false,
  });
  innerGeo.rotateX(Math.PI / 2);
  const innerDeck = new THREE.Mesh(innerGeo, innerFloorMat);
  innerDeck.position.y = 0.59;
  innerDeck.receiveShadow = true;
  group.add(innerDeck);

  // Molded raised outer gunwale rub-rail curving around the whole boat
  const railCurvePts = [
    new THREE.Vector3(-0.84, 0.58, 2.08),
    new THREE.Vector3(-0.90, 0.59, 0.65),
    new THREE.Vector3(-0.86, 0.60, -0.82),
    new THREE.Vector3(-0.52, 0.63, -1.78),
    new THREE.Vector3(0, 0.66, -2.42),
    new THREE.Vector3(0.52, 0.63, -1.78),
    new THREE.Vector3(0.86, 0.60, -0.82),
    new THREE.Vector3(0.90, 0.59, 0.65),
    new THREE.Vector3(0.84, 0.58, 2.08),
    new THREE.Vector3(-0.84, 0.58, 2.08),
  ];
  const railCurve = new THREE.CatmullRomCurve3(railCurvePts, false);
  const gunwaleRail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 44, 0.052, 8, false), trimMat);
  gunwaleRail.castShadow = true;
  group.add(gunwaleRail);

  // Interior floor ribs (adds crisp craftsmanship close-up)
  for (let rz = -1.2; rz <= 1.5; rz += 0.54) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.024, 0.06), trimMat);
    rib.position.set(0, 0.595, rz);
    group.add(rib);
  }

  // Forward elevated bow deck plate + coiled mooring rope + horned brass cleat
  const bowDeckShape = new THREE.Shape();
  bowDeckShape.moveTo(-0.74, -1.25);
  bowDeckShape.lineTo(0.74, -1.25);
  bowDeckShape.quadraticCurveTo(0.60, -1.78, 0, -2.32);
  bowDeckShape.quadraticCurveTo(-0.60, -1.78, -0.74, -1.25);
  const bowDeckGeo = new THREE.ExtrudeGeometry(bowDeckShape, { depth: 0.06, bevelEnabled: false });
  bowDeckGeo.rotateX(Math.PI / 2);
  const bowDeck = new THREE.Mesh(bowDeckGeo, benchMat);
  bowDeck.position.y = 0.64;
  group.add(bowDeck);

  const cleatBase = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.055), brassMat);
  cleatBase.position.set(0, 0.652, -1.84);
  const cleatHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 8), brassMat);
  cleatHorn.rotation.z = Math.PI / 2;
  cleatHorn.position.set(0, 0.685, -1.84);
  group.add(cleatBase, cleatHorn);

  // Coiled bow mooring rope
  for (let r = 0; r < 3; r++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.11 + r * 0.032, 0.016, 6, 16), ropeMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(0.28, 0.655 + r * 0.012, -1.52);
    group.add(coil);
  }

  // Brass bow lantern in protective wire cage
  const lanternPost = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.22, 8), brassMat);
  lanternPost.position.set(-0.28, 0.74, -1.55);
  const lanternGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd782 })
  );
  lanternGlow.position.set(-0.28, 0.86, -1.55);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.05, 8), brassMat);
  lanternCap.position.set(-0.28, 0.92, -1.55);
  group.add(lanternPost, lanternGlow, lanternCap);

  // Thwart benches & padded seat cushions
  for (const bz of [-0.38, 0.88, 1.70]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.065, 0.36), benchMat);
    bench.position.set(0, 0.62, bz);
    group.add(bench);
    if (bz === 0.88 || bz === -0.38) {
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.045, 0.30), cushionMat);
      cushion.position.set(0, 0.672, bz);
      group.add(cushion);
    }
  }

  // Raised swivel hunting/fishing seat on skiff & duck boats
  if (isSkiff || isDuck) {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.28, 10), chromeMat);
    ped.position.set(0, 0.78, 0.88);
    const sPan = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.075, 0.42), cushionMat);
    sPan.position.set(0, 0.94, 0.88);
    const sBack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.07), cushionMat);
    sBack.position.set(0, 1.11, 1.07);
    sBack.rotation.x = 0.14;
    group.add(ped, sPan, sBack);
  }

  let propeller: THREE.Object3D | null = null;
  let motorPivot: THREE.Object3D | null = null;
  const oars: THREE.Object3D[] = [];

  if (variant === 'row') {
    for (const sx of [-1, 1]) {
      // Brass U-shaped oarlock mounted to gunwale
      const lock = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.011, 6, 12, Math.PI), brassMat);
      lock.position.set(sx * 0.90, 0.65, 0.15);
      lock.rotation.z = Math.PI;
      group.add(lock);

      const oarGrp = new THREE.Group();
      oarGrp.position.set(sx * 0.88, 0.66, 0.15);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 2.35, 10), benchMat);
      shaft.rotation.z = sx * (Math.PI / 2 - 0.16);
      shaft.position.set(sx * 0.68, -0.09, 0);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 10), trimMat);
      grip.rotation.z = sx * (Math.PI / 2 - 0.16);
      grip.position.set(sx * -0.42, 0.08, 0);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.026, 0.17), trimMat);
      blade.position.set(sx * 1.72, -0.26, 0);
      oarGrp.add(shaft, grip, blade);
      group.add(oarGrp);
      oars.push(oarGrp);
    }
  } else {
    // Portable Red Marine Fuel Tank inside stern with fuel line to outboard
    const fuelTank = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.26), fuelTankMat);
    fuelTank.position.set(0.42, 0.70, 1.62);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 10), metalMat);
    cap.position.set(0.42, 0.825, 1.62);
    group.add(fuelTank, cap);

    // Sculpted Rear Outboard Motor with rounded cowling, tiller grip, cavitation fin & brass prop
    motorPivot = new THREE.Group();
    motorPivot.position.set(0, 0.62, 2.12);
    const cowlColor = isDuck ? '#283522' : '#1e293b';
    const cowling = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.18, 8, 14), stdMat(cowlColor, 0.30, 0.42));
    cowling.rotation.x = Math.PI / 2;
    cowling.scale.set(0.95, 1.0, 1.15);
    cowling.position.set(0, 0.28, 0.08);
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.33, 0.04, 0.34),
      stdMat(isDuck ? '#787148' : '#38bdf8', 0.3, 0.3)
    );
    stripe.position.set(0, 0.28, 0.08);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.76, 0.16), metalMat);
    leg.position.set(0, -0.22, 0.08);
    const cavFin = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.22), metalMat);
    cavFin.position.set(0, -0.44, 0.14);
    const skeg = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.18), metalMat);
    skeg.position.set(0, -0.60, 0.12);
    const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.62, 10), metalMat);
    tiller.rotation.x = Math.PI / 2;
    tiller.position.set(-0.08, 0.18, -0.28);
    const tillerGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.18, 10), trimMat);
    tillerGrip.rotation.x = Math.PI / 2;
    tillerGrip.position.set(-0.08, 0.18, -0.54);

    propeller = new THREE.Group();
    propeller.position.set(0, -0.54, 0.24);
    const propHub = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.1, 10), brassMat);
    propHub.rotation.x = Math.PI / 2;
    propeller.add(propHub);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.065, 0.018), brassMat);
      blade.rotation.z = (b / 3) * Math.PI * 2;
      blade.rotation.y = 0.28;
      propeller.add(blade);
    }
    motorPivot.add(cowling, stripe, leg, cavFin, skeg, tiller, tillerGrip, propeller);
    group.add(motorPivot);

    if (isDuck) {
      // Woven tiered marsh reed camouflage blind railing along duck boat sides
      const reedMatA = stdMat('#726840', 0.94, 0.0);
      const reedMatB = stdMat('#575232', 0.94, 0.0);
      for (const sx of [-0.82, 0.82]) {
        const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 2.75), reedMatB);
        lowerRail.position.set(sx, 0.72, 0.1);
        group.add(lowerRail);
        for (let t = 0; t < 12; t++) {
          const clump = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 6), t % 2 === 0 ? reedMatA : reedMatB);
          clump.position.set(sx * 0.99, 0.86, -1.15 + t * 0.23);
          clump.rotation.z = sx < 0 ? -0.14 : 0.14;
          group.add(clump);
        }
        // Angled blind frame stakes
        for (const pz of [-1.0, 0.1, 1.2]) {
          const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6), trimMat);
          stake.position.set(sx * 0.95, 0.75, pz);
          group.add(stake);
        }
      }
    }
  }

  return { group, propeller, oars, motorPivot };
}
