import * as THREE from 'three';
import { ITEM_MAP } from '../data/equipment';
import { AvatarHeadShape } from '../types/game';

export interface AvatarAppearance {
  hatId?: string;
  jacketId?: string;
  trousersId?: string;
  bootsId?: string;
  glovesId?: string;
  backpackId?: string;
  headShape?: AvatarHeadShape;
  skinTone?: string;
  fallbackColor?: string;
  equippedTool?: string;
}

export interface FullBodyAvatarRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  armL: THREE.Group;
  elbowL: THREE.Group;
  armR: THREE.Group;
  elbowR: THREE.Group;
  legL: THREE.Group;
  kneeL: THREE.Group;
  ankleL: THREE.Group;
  legR: THREE.Group;
  kneeR: THREE.Group;
  ankleR: THREE.Group;
  toolMount: THREE.Group;
  equippedToolKey: string;
  appearanceKey: string;
  animPhase: number;
  breathPhase: number;
  reloadPhase: number;
  lastWorldPos: THREE.Vector3;
  smoothedSpeed: number;
}

export interface AvatarAnimationInput {
  dt: number;
  moveSpeed: number;
  crouching: boolean;
  aiming: boolean;
  grounded: boolean;
  reloading: boolean;
  pitch: number;
  equippedTool: string;
}

export const AVATAR_SKIN_TONES = [
  { id: 'fair', label: 'Fair', hex: '#e8c4a4' },
  { id: 'warm', label: 'Warm', hex: '#d8a67d' },
  { id: 'olive', label: 'Olive', hex: '#c28f65' },
  { id: 'tan', label: 'Tan', hex: '#a9744d' },
  { id: 'brown', label: 'Brown', hex: '#835436' },
  { id: 'deep', label: 'Deep', hex: '#5c3824' },
] as const;

export const AVATAR_HEAD_SHAPES: { id: AvatarHeadShape; label: string }[] = [
  { id: 'round', label: 'Round' },
  { id: 'oval', label: 'Oval' },
  { id: 'square', label: 'Square' },
];

export function getAppearanceKey(a: AvatarAppearance): string {
  return [
    a.hatId || '',
    a.jacketId || '',
    a.trousersId || '',
    a.bootsId || '',
    a.glovesId || '',
    a.backpackId || '',
    a.headShape || 'round',
    a.skinTone || '#d8a67d',
    a.fallbackColor || '#3f6e49',
  ].join('|');
}

function makeMat(
  color: THREE.ColorRepresentation,
  roughness = 0.72,
  metalness = 0.04
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function makeGlossMat(
  color: THREE.ColorRepresentation,
  roughness = 0.25,
  metalness = 0.8
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function buildHatMesh(hatId: string): THREE.Group {
  const g = new THREE.Group();
  const item = ITEM_MAP[hatId];
  const color = item?.colorHex || '#4b3621';
  const mat = makeMat(color, 0.84, 0.02);

  if (hatId.includes('beanie')) {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6),
      mat
    );
    dome.position.y = 0.055;
    dome.scale.set(1.0, 0.96, 1.03);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.032, 10, 24), mat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = 0.058;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), mat);
    pom.position.y = 0.22;
    g.add(dome, cuff, pom);
  } else if (hatId.includes('ushanka')) {
    const furMat = makeMat('#d6c7b2', 0.94, 0.0);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.164, 0.135, 18), mat);
    crown.position.y = 0.12;
    const browFur = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.088, 0.075), furMat);
    browFur.position.set(0, 0.105, 0.13);
    const rimTop = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.026, 8, 20), furMat);
    rimTop.rotation.x = Math.PI / 2;
    rimTop.position.y = 0.085;
    for (const side of [-1, 1]) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.185, 0.12), mat);
      flap.position.set(side * 0.162, 0.02, -0.01);
      flap.rotation.z = side * -0.08;
      const flapFur = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.165, 0.1), furMat);
      flapFur.position.set(side * 0.175, 0.02, -0.01);
      flapFur.rotation.z = side * -0.08;
      g.add(flap, flapFur);
    }
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.02), makeMat('#2f2218', 0.7));
    strap.position.set(0, 0.175, 0.155);
    g.add(crown, browFur, rimTop, strap);
  } else if (hatId.includes('beret')) {
    const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.165, 0.055, 22), mat);
    beret.scale.set(1.06, 0.9, 1.0);
    beret.position.set(0.018, 0.145, -0.01);
    beret.rotation.z = -0.14;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.016, 8, 22), makeMat('#1f261f', 0.7));
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.105;
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 12), makeGlossMat('#d4a23b', 0.3, 0.85));
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0.04, 0.138, 0.148);
    g.add(beret, band, badge);
  } else {
    // Classic wide-brimmed felt ranger hat / fedora
    const bandMat = makeMat('#2b1d12', 0.65);
    const buckleMat = makeGlossMat('#d6a84a', 0.28, 0.85);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.268, 0.018, 28), mat);
    brim.position.y = 0.095;
    brim.scale.set(1.0, 1.0, 1.12);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.152, 0.125, 20), mat);
    crown.position.y = 0.155;
    const pinch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.032, 0.22), makeMat(color, 0.9));
    pinch.position.y = 0.21;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.151, 0.155, 0.028, 20), bandMat);
    band.position.y = 0.112;
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.026, 0.014), buckleMat);
    buckle.position.set(0.11, 0.112, 0.105);
    buckle.rotation.y = 0.78;
    g.add(brim, crown, pinch, band, buckle);
  }

  return g;
}

function buildBackpackMesh(backpackId: string): THREE.Group {
  const g = new THREE.Group();
  const item = ITEM_MAP[backpackId];
  const color = item?.colorHex || '#6e5b3f';
  const packMat = makeMat(color, 0.86, 0.02);
  const leatherMat = makeMat('#4c301c', 0.62, 0.04);
  const brassMat = makeGlossMat('#cfa243', 0.3, 0.85);
  const bedrollMat = makeMat(backpackId.includes('blaze') ? '#2c3539' : '#5e6b53', 0.9);
  const isExpedition = backpackId.includes('expedition');

  const bodyH = isExpedition ? 0.52 : 0.41;
  const bodyW = isExpedition ? 0.34 : 0.29;
  const bodyD = isExpedition ? 0.17 : 0.135;

  const mainPack = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), packMat);
  mainPack.position.set(0, isExpedition ? 0.03 : -0.01, -bodyD * 0.5);
  g.add(mainPack);

  const topFlap = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.02, 0.11, bodyD + 0.02), packMat);
  topFlap.position.set(0, bodyH * 0.5 + (isExpedition ? 0.01 : -0.03), -bodyD * 0.5 - 0.005);
  g.add(topFlap);

  const frontPocket = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.72, bodyH * 0.38, 0.055), packMat);
  frontPocket.position.set(0, -bodyH * 0.2 + (isExpedition ? 0.03 : -0.01), -bodyD - 0.025);
  g.add(frontPocket);

  // Leather straps & brass buckles
  for (const side of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.028, bodyH * 0.72, 0.016), leatherMat);
    strap.position.set(side * (bodyW * 0.26), bodyH * 0.12, -bodyD - 0.015);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.032, 0.022), brassMat);
    buckle.position.set(side * (bodyW * 0.26), -bodyH * 0.04, -bodyD - 0.016);
    g.add(strap, buckle);

    // Side utility pouches
    const pouch = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 12), packMat);
    pouch.position.set(side * (bodyW * 0.5 + 0.032), -0.08, -bodyD * 0.5);
    g.add(pouch);
  }

  // Rolled sleeping pad / canvas bedroll on top
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, bodyW + 0.06, 14), bedrollMat);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(0, bodyH * 0.5 + (isExpedition ? 0.105 : 0.055), -bodyD * 0.52);
  g.add(roll);

  // Shoulder straps hugging torso front
  for (const side of [-1, 1]) {
    const sStrap = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.42, 0.026), leatherMat);
    sStrap.position.set(side * 0.125, 0.06, 0.015);
    g.add(sStrap);
  }

  return g;
}

export function buildHeldToolMesh(toolKey: string): THREE.Group {
  const g = new THREE.Group();
  const key = (toolKey || 'rifle_walnut').toLowerCase();

  if (key === 'none' || key === 'phone') {
    if (key === 'phone') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.014), makeGlossMat('#161b18', 0.35, 0.3));
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.068, 0.132),
        new THREE.MeshStandardMaterial({ color: 0x1c2b22, emissive: 0x1e402c, emissiveIntensity: 0.45, roughness: 0.2 })
      );
      screen.position.z = 0.008;
      g.add(body, screen);
    }
    return g;
  }

  const steelMat = makeGlossMat('#202428', 0.28, 0.85);
  const darkMetal = makeGlossMat('#121518', 0.32, 0.78);
  const brassMat = makeGlossMat('#c99d42', 0.26, 0.88);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x163d40,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
  });

  if (key.includes('bow')) {
    const riserMat = makeGlossMat('#2e3430', 0.34, 0.72);
    const limbMat = makeMat('#1d2023', 0.45, 0.32);
    const camMat = makeGlossMat('#b0893a', 0.26, 0.88);
    const stringMat = makeMat('#e5e0d5', 0.65, 0.0);
    const accentMat = makeMat('#ea580c', 0.55, 0.0);

    const rShape = new THREE.Shape();
    rShape.moveTo(-0.024, -0.26);
    rShape.quadraticCurveTo(0.015, -0.12, 0.018, 0.0);
    rShape.quadraticCurveTo(0.015, 0.12, -0.024, 0.26);
    rShape.lineTo(-0.056, 0.242);
    rShape.quadraticCurveTo(-0.026, 0.1, -0.028, 0);
    rShape.quadraticCurveTo(-0.026, -0.1, -0.056, -0.242);
    rShape.closePath();
    const h1 = new THREE.Path();
    h1.moveTo(-0.012, 0.08);
    h1.lineTo(-0.032, 0.085);
    h1.lineTo(-0.034, 0.165);
    h1.lineTo(-0.014, 0.16);
    h1.closePath();
    const h2 = new THREE.Path();
    h2.moveTo(-0.012, -0.08);
    h2.lineTo(-0.032, -0.085);
    h2.lineTo(-0.034, -0.165);
    h2.lineTo(-0.014, -0.16);
    h2.closePath();
    rShape.holes.push(h1, h2);
    const rGeo = new THREE.ExtrudeGeometry(rShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.002,
      bevelSegments: 2,
    });
    rGeo.translate(0, 0, -0.013);
    rGeo.rotateY(Math.PI / 2);
    const riser = new THREE.Mesh(rGeo, riserMat);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.115, 14), makeMat('#47301d', 0.8));
    grip.scale.set(0.85, 1, 1.35);
    grip.position.set(0, -0.02, 0.005);

    const buildLimbPair = (sign: 1 | -1) => {
      const lg = new THREE.Group();
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.245 * sign, -0.04),
        new THREE.Vector3(0, 0.34 * sign, -0.105),
        new THREE.Vector3(0, 0.43 * sign, -0.155),
      ]);
      const bladeGeo = new THREE.TubeGeometry(curve, 14, 0.0085, 8, false);
      for (const sx of [-0.015, 0.015]) {
        const b = new THREE.Mesh(bladeGeo, limbMat);
        b.position.x = sx;
        lg.add(b);
      }
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.032, 0.05), camMat);
      pocket.position.set(0, 0.25 * sign, -0.042);
      pocket.rotation.x = 0.35 * sign;
      lg.add(pocket);
      return lg;
    };
    const topLimb = buildLimbPair(1);
    const botLimb = buildLimbPair(-1);

    const buildCam = (sign: 1 | -1) => {
      const cg = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.006, 8, 22), camMat);
      rim.rotation.y = Math.PI / 2;
      rim.scale.set(1.2, 0.94, 1);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.026, 12), darkMetal);
      hub.rotation.z = Math.PI / 2;
      cg.add(rim, hub);
      for (let s = 0; s < 5; s++) {
        const a = (s / 5) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.038, 0.005), camMat);
        sp.position.set(0, Math.sin(a) * 0.02, Math.cos(a) * 0.022);
        sp.rotation.x = -a;
        cg.add(sp);
      }
      cg.position.set(0, 0.43 * sign, -0.155);
      return cg;
    };
    const topCam = buildCam(1);
    const botCam = buildCam(-1);

    const bowStr = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.86, 6), stringMat);
    bowStr.position.set(0, 0, -0.195);
    const bussCable = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.84, 6), darkMetal);
    bussCable.position.set(0.016, 0, -0.165);

    const stabilizer = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.24, 12), darkMetal);
    stabilizer.rotation.x = Math.PI / 2;
    stabilizer.position.set(0, -0.13, 0.14);
    const damper = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 14), makeMat('#18191b', 0.85));
    damper.rotation.x = Math.PI / 2;
    damper.position.set(0, -0.13, 0.265);

    const sight = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.028, 18, 1, true), darkMetal);
    sight.rotation.x = Math.PI / 2;
    sight.position.set(-0.045, 0.08, 0.04);
    const sightRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.004, 8, 20), accentMat);
    sightRing.position.set(-0.045, 0.08, 0.028);

    // Nocked hunting arrow with 3 vanes & broadhead
    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.72, 10), darkMetal);
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(0.018, 0.035, 0.155);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.048, 6), steelMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(0.018, 0.035, 0.525);
    g.add(riser, grip, topLimb, botLimb, topCam, botCam, bowStr, bussCable, stabilizer, damper, sight, sightRing, arrow, tip);
    for (let bi = 0; bi < 3; bi++) {
      const ba = (bi / 3) * Math.PI * 2;
      const fletch = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.026, 0.068), bi === 0 ? accentMat : makeMat('#65a30d', 0.65));
      fletch.position.set(0.018 + Math.sin(ba) * 0.013, 0.035 + Math.cos(ba) * 0.013, -0.145);
      fletch.rotation.z = -ba;
      g.add(fletch);
    }
    g.rotation.y = Math.PI; // orient arrow forward along -Z
    return g;
  }

  if (key.includes('shotgun')) {
    const isSemi = key.includes('semi');
    const isCoach = key.includes('coach');
    const isPump = key.includes('pump');
    const woodMat = isSemi
      ? makeMat('#4c573c', 0.62, 0.04)
      : isPump
      ? makeMat('#262b2c', 0.68, 0.06)
      : makeMat('#6b3819', 0.42, 0.05);
    const receiverMat = isCoach
      ? makeGlossMat('#c9ccd0', 0.24, 0.9)
      : isSemi
      ? makeMat('#3a4230', 0.52, 0.35)
      : isPump
      ? darkMetal
      : makeGlossMat('#d4a648', 0.26, 0.88);
    const buttMat = makeMat('#1a1715', 0.88, 0.02);

    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.122, 0.028), buttMat);
    butt.position.set(0, -0.05, 0.375);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.1, 0.34), woodMat);
    stock.position.set(0, -0.032, 0.205);
    stock.rotation.x = 0.14;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.072, 0.095), woodMat);
    grip.position.set(0, -0.028, 0.075);
    grip.rotation.x = 0.48;
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.068, 0.145), receiverMat);
    receiver.position.set(0, 0.012, 0.005);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 8, 16, Math.PI), darkMetal);
    guard.rotation.z = Math.PI;
    guard.rotation.y = Math.PI / 2;
    guard.position.set(0, -0.024, 0.01);
    const trig = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.01), brassMat);
    trig.position.set(0, -0.022, 0.014);
    const forend = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.26), woodMat);
    forend.position.set(0, -0.008, -0.185);
    // Checkering ridges on forend
    for (let i = 0; i < 4; i++) {
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.053, 0.01, 0.018), darkMetal);
      ridge.position.set(0, -0.028, -0.11 - i * 0.048);
      g.add(ridge);
    }

    if (isPump || isSemi) {
      const barrelLen = isSemi ? 0.74 : 0.68;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, barrelLen, 18), steelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.028, -0.06 - barrelLen * 0.5);
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.009, barrelLen - 0.04), darkMetal);
      rib.position.set(0, 0.044, -0.06 - barrelLen * 0.5);
      const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 14), darkMetal);
      magTube.rotation.x = Math.PI / 2;
      magTube.position.set(0, -0.004, -0.29);
      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.052, 0.024), darkMetal);
      clamp.position.set(0, 0.012, -0.52);
      const choke = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0155, 0.032, 16), brassMat);
      choke.rotation.x = Math.PI / 2;
      choke.position.set(0, 0.028, -0.06 - barrelLen + 0.01);
      g.add(barrel, rib, magTube, clamp, choke);
      if (isSemi) {
        const boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.036, 8), makeGlossMat('#c8ced4', 0.2, 0.9));
        boltHandle.rotation.z = Math.PI / 2;
        boltHandle.position.set(0.036, 0.022, -0.02);
        g.add(boltHandle);
      }
    } else {
      for (const sx of [-0.014, 0.014]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0145, 0.68, 16), steelMat);
        b.rotation.x = Math.PI / 2;
        b.position.set(sx, 0.027, -0.35);
        g.add(b);
      }
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.009, 0.67), darkMetal);
      rib.position.set(0, 0.041, -0.35);
      const topLever = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.065), darkMetal);
      topLever.position.set(0, 0.05, 0.038);
      topLever.rotation.y = 0.14;
      g.add(rib, topLever);
    }
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 10, 10), brassMat);
    bead.position.set(0, 0.048, isSemi ? -0.78 : -0.68);
    g.add(butt, stock, grip, receiver, guard, trig, forend, bead);
    return g;
  }

  if (key.includes('binoculars')) {
    const rubberMat = makeMat('#1f2621', 0.72, 0.08);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.028, 0.075), darkMetal);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.035, 12), steelMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(0, 0.015, 0.015);
    g.add(bridge, wheel);
    for (const sx of [-0.038, 0.038]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.02, 0.145, 16), rubberMat);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(sx, 0, -0.02);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 16), glassMat);
      lens.position.set(sx, 0, -0.094);
      lens.rotation.y = Math.PI;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.022, 14), darkMetal);
      cup.rotation.x = Math.PI / 2;
      cup.position.set(sx, 0, 0.058);
      g.add(tube, lens, cup);
    }
    return g;
  }

  if (key.includes('camera')) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.092, 0.065), makeMat('#1b1f22', 0.52, 0.25));
    const prism = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.036, 0.062), makeMat('#1b1f22', 0.52, 0.25));
    prism.position.set(0, 0.056, 0);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.088, 0.055), makeMat('#141618', 0.85));
    grip.position.set(0.058, 0, -0.02);
    const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.04, 0.082, 18), darkMetal);
    lensBarrel.rotation.x = Math.PI / 2;
    lensBarrel.position.set(0, -0.004, -0.068);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.003, 8, 18), makeMat('#c2410c', 0.4));
    ring.position.set(0, -0.004, -0.098);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.032, 18), glassMat);
    glass.position.set(0, -0.004, -0.11);
    glass.rotation.y = Math.PI;
    g.add(body, prism, grip, lensBarrel, ring, glass);
    return g;
  }

  if (key.includes('caller')) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.16, 14), makeMat('#734624', 0.55));
    tube.rotation.x = Math.PI / 2;
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.022, 0.055, 14), brassMat);
    bell.rotation.x = Math.PI / 2;
    bell.position.z = -0.1;
    const mouthpiece = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.035, 12), darkMetal);
    mouthpiece.rotation.x = Math.PI / 2;
    mouthpiece.position.z = 0.09;
    g.add(tube, bell, mouthpiece);
    return g;
  }

  if (key.includes('consumable')) {
    const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.13, 14), makeGlossMat('#344e39', 0.45, 0.25));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.024, 12), brassMat);
    cap.position.y = 0.075;
    g.add(flask, cap);
    return g;
  }

  // Default: Detailed Hunting Rifles (Bolt-Action, Magnum Chassis, Lever-Action, Safari .375, Varmint .223)
  const isCamo = key.includes('camo');
  const isLever = key.includes('lever');
  const is338 = key.includes('338');
  const is375 = key.includes('375');
  const is223 = key.includes('223');
  const isSynth = key.includes('synthetic') || is338 || is223;
  const stockColor = isCamo ? '#4a5738' : isSynth ? '#262c2e' : is375 ? '#592e16' : '#6e4021';
  const stockMat = makeMat(stockColor, isSynth ? 0.56 : 0.36, isSynth ? 0.08 : 0.05);
  const padMat = makeMat('#18191a', 0.9);
  const receiverMat = isLever ? brassMat : is338 ? makeGlossMat('#374046', 0.28, 0.88) : steelMat;
  const barrelMat = is223 || key.includes('magnum') ? makeGlossMat('#aeb6be', 0.2, 0.92) : steelMat;

  const buttPad = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.124, 0.028), padMat);
  buttPad.position.set(0, -0.028, 0.435);
  const buttStock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.106, 0.29), stockMat);
  buttStock.position.set(0, -0.018, 0.29);
  const comb = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.032, 0.19), stockMat);
  comb.position.set(0, 0.038, 0.28);
  const gripNeck = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.088, 0.11), stockMat);
  gripNeck.position.set(0, -0.034, 0.118);
  gripNeck.rotation.x = 0.48;
  const gripCap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 12), is375 || isLever ? brassMat : darkMetal);
  gripCap.position.set(0, -0.068, 0.145);
  const forend = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.054, is375 ? 0.48 : 0.44), stockMat);
  forend.position.set(0, 0.008, -0.145);
  const forendTip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.052, 0.045), isSynth ? darkMetal : makeMat('#241610', 0.5));
  forendTip.position.set(0, 0.008, is375 ? -0.39 : -0.37);

  // Sling swivel studs
  const studF = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.018, 8), brassMat);
  studF.position.set(0, -0.024, -0.31);
  const studR = studF.clone();
  studR.position.set(0, -0.072, 0.34);

  // Receiver & trigger guard
  const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.215, 18), receiverMat);
  receiver.rotation.x = Math.PI / 2;
  receiver.position.set(0, 0.046, 0.02);
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 8, 16, Math.PI), darkMetal);
  guard.rotation.z = Math.PI;
  guard.rotation.y = Math.PI / 2;
  guard.position.set(0, -0.012, 0.065);
  const trig = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.022, 0.009), brassMat);
  trig.position.set(0, -0.008, 0.068);

  const bLen = is338 ? 0.72 : isLever ? 0.54 : is375 ? 0.68 : 0.64;
  const barrelR = is375 ? 0.016 : is338 ? 0.014 : 0.0115;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(barrelR, barrelR + 0.004, bLen, 18), barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.046, -0.08 - bLen * 0.5);
  const muzzle = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelR + (is338 || is375 ? 0.006 : 0.003), barrelR + (is338 ? 0.006 : 0.003), is338 ? 0.072 : 0.042, 16),
    darkMetal
  );
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 0.046, -0.08 - bLen);

  // Under-barrel tube & finger lever loop for Lever-Action; bolt & detachable mag for Bolt-Actions
  if (isLever) {
    const tubeMag = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.48, 12), darkMetal);
    tubeMag.rotation.x = Math.PI / 2;
    tubeMag.position.set(0, 0.021, -0.34);
    const leverLoop = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0055, 8, 18), receiverMat);
    leverLoop.scale.set(0.45, 0.85, 1.85);
    leverLoop.rotation.y = Math.PI / 2;
    leverLoop.position.set(0, -0.034, 0.09);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.056, 0.024), brassMat);
    band.position.set(0, 0.03, -0.38);
    g.add(tubeMag, leverLoop, band);
  } else {
    const boltStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.06, 10), makeGlossMat('#c8ced4', 0.2, 0.94));
    boltStem.rotation.z = Math.PI / 2;
    boltStem.position.set(0.034, 0.044, 0.062);
    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), is338 ? brassMat : darkMetal);
    boltKnob.position.set(0.065, 0.034, 0.062);
    const magBox = new THREE.Mesh(new THREE.BoxGeometry(0.03, is338 ? 0.068 : 0.048, 0.082), darkMetal);
    magBox.position.set(0, -0.022, -0.01);
    g.add(boltStem, boltKnob, magBox);
  }

  // Detailed Rifle Scope + Rings + Gold Objective Trim + Turrets + Sunshade
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.014, 0.17), darkMetal);
  rail.position.set(0, 0.072, 0.01);
  const ringF = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0055, 8, 16), darkMetal);
  ringF.position.set(0, 0.099, -0.05);
  const ringR = ringF.clone();
  ringR.position.z = 0.06;
  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.3, 18), darkMetal);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.099, 0.0);
  const scopeObj = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.0185, 0.11, 18), darkMetal);
  scopeObj.rotation.x = Math.PI / 2;
  scopeObj.position.set(0, 0.099, -0.185);
  const scopeGoldRing = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.0028, 8, 18), brassMat);
  scopeGoldRing.position.set(0, 0.099, -0.238);
  const scopeLens = new THREE.Mesh(new THREE.CircleGeometry(0.025, 18), glassMat);
  scopeLens.position.set(0, 0.099, -0.241);
  scopeLens.rotation.y = Math.PI;
  const scopeOcular = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.0175, 0.07, 16), darkMetal);
  scopeOcular.rotation.x = Math.PI / 2;
  scopeOcular.position.set(0, 0.099, 0.17);
  const elevTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.028, 14), steelMat);
  elevTurret.position.set(0, 0.121, 0.0);
  const windTurret = elevTurret.clone();
  windTurret.rotation.z = Math.PI / 2;
  windTurret.position.set(0.022, 0.099, 0.0);

  g.add(
    buttPad,
    buttStock,
    comb,
    gripNeck,
    gripCap,
    forend,
    forendTip,
    studF,
    studR,
    receiver,
    guard,
    trig,
    barrel,
    muzzle,
    rail,
    ringF,
    ringR,
    scopeTube,
    scopeObj,
    scopeGoldRing,
    scopeLens,
    scopeOcular,
    elevTurret,
    windTurret
  );
  return g;
}

function buildHandMesh(mat: THREE.MeshStandardMaterial): THREE.Group {
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.076, 0.036), mat);
  palm.position.set(0, -0.028, 0);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.032, 12), mat);
  cuff.position.set(0, 0.012, 0);
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.032, 4, 8), mat);
  thumb.position.set(0.038, -0.024, 0.016);
  thumb.rotation.set(0.35, 0, -0.58);
  const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.044, 0.032), mat);
  fingers.position.set(0, -0.072, 0.008);
  fingers.rotation.x = 0.28;
  hand.add(palm, cuff, thumb, fingers);
  return hand;
}

function buildBootMesh(bootColor: string): THREE.Group {
  const boot = new THREE.Group();
  const bootMat = makeMat(bootColor, 0.62, 0.06);
  const soleMat = makeMat('#181816', 0.92, 0.02);
  const laceMat = makeMat('#b89f74', 0.85, 0.0);
  const collarMat = makeMat('#2f231b', 0.85, 0.0);

  // Sole sits strictly at bottom y = -0.095 so ankle.y = 0.095 puts sole flush at y = 0
  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.026, 0.255), soleMat);
  sole.position.set(0, -0.082, -0.045);
  const heel = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.034, 0.09), soleMat);
  heel.position.set(0, -0.074, 0.038);

  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.106, 0.085, 0.16), bootMat);
  upper.position.set(0, -0.03, 0.002);
  const toeBox = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 10), bootMat);
  toeBox.scale.set(0.95, 0.72, 1.38);
  toeBox.position.set(0, -0.042, -0.098);
  const ankleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.06, 0.048, 14), collarMat);
  ankleCollar.position.set(0, 0.022, 0.01);
  const laces = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.038, 0.095), laceMat);
  laces.position.set(0, -0.002, -0.068);
  laces.rotation.x = 0.58;

  boot.add(sole, heel, upper, toeBox, ankleCollar, laces);
  return boot;
}

export function buildFullBodyAvatar(
  appearance: AvatarAppearance,
  options?: { castShadow?: boolean; labelName?: string }
): FullBodyAvatarRig {
  const castShadow = Boolean(options?.castShadow);
  const root = new THREE.Group();

  const jacketItem = appearance.jacketId ? ITEM_MAP[appearance.jacketId] : null;
  const trousersItem = appearance.trousersId ? ITEM_MAP[appearance.trousersId] : null;
  const bootsItem = appearance.bootsId ? ITEM_MAP[appearance.bootsId] : null;
  const glovesItem = appearance.glovesId ? ITEM_MAP[appearance.glovesId] : null;

  const jacketColor = jacketItem?.colorHex || appearance.fallbackColor || '#3f6e49';
  const trousersColor = trousersItem?.colorHex || '#49453c';
  const bootsColor = bootsItem?.colorHex || '#4a311e';
  const skinColor = appearance.skinTone || '#d8a67d';
  const glovesColor = glovesItem?.colorHex || skinColor;

  const jacketMat = makeMat(jacketColor, 0.78, 0.04);
  const jacketTrimMat = makeMat('#242725', 0.85, 0.05);
  const trousersMat = makeMat(trousersColor, 0.84, 0.02);
  const beltMat = makeMat('#3b2718', 0.65, 0.06);
  const brassMat = makeGlossMat('#cfa243', 0.28, 0.85);
  const skinMat = makeMat(skinColor, 0.7, 0.02);
  const gloveMat = makeMat(glovesColor, 0.74, 0.04);

  // Pelvis height: boot sole (-0.095) + ankle(0.095) + calf(0.35) + thigh(0.37) = 0.815
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.815, 0);
  root.add(pelvis);

  const hipMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.178, 0.15, 18), trousersMat);
  hipMesh.scale.set(1.12, 1.0, 0.82);
  hipMesh.position.y = 0.02;
  hipMesh.castShadow = castShadow;
  pelvis.add(hipMesh);

  // Belt & brass buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.194, 0.194, 0.048, 20), beltMat);
  belt.scale.set(1.12, 1.0, 0.83);
  belt.position.y = 0.095;
  const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.046, 0.022), brassMat);
  beltBuckle.position.set(0, 0.095, -0.158);
  pelvis.add(belt, beltBuckle);

  // ---- TORSO ----
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.11, 0);
  pelvis.add(torsoGroup);

  const chestMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.188, 0.52, 22), jacketMat);
  chestMesh.scale.set(1.14, 1.0, 0.8);
  chestMesh.position.y = 0.26;
  chestMesh.castShadow = castShadow;
  torsoGroup.add(chestMesh);

  // Rounded jacket shoulders cap
  const shoulderBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.34, 8, 16), jacketMat);
  shoulderBar.rotation.z = Math.PI / 2;
  shoulderBar.scale.set(1.0, 1.0, 1.15);
  shoulderBar.position.set(0, 0.455, 0);
  shoulderBar.castShadow = castShadow;
  torsoGroup.add(shoulderBar);

  // Collar + center zipper placket + chest pockets
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.132, 0.078, 18), jacketTrimMat);
  collar.position.set(0, 0.54, 0);
  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.49, 0.02), jacketTrimMat);
  zipper.position.set(0, 0.255, -0.175);
  torsoGroup.add(collar, zipper);

  for (const side of [-1, 1]) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.072, 0.02), jacketTrimMat);
    pocket.position.set(side * 0.105, 0.34, -0.17);
    const hemPocket = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.082, 0.02), jacketMat);
    hemPocket.position.set(side * 0.115, 0.125, -0.16);
    torsoGroup.add(pocket, hemPocket);
  }

  // Optional Backpack mounted on back (+Z since forward is -Z!)
  if (appearance.backpackId) {
    const pack = buildBackpackMesh(appearance.backpackId);
    pack.position.set(0, 0.26, 0.185);
    pack.rotation.y = Math.PI;
    torsoGroup.add(pack);
  }

  // ---- HEAD (customizable shape + expressive Rec Room-style face) ----
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.625, 0);
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.12, 14), skinMat);
  neck.position.y = -0.055;
  headGroup.add(neck);

  const headShape = appearance.headShape || 'round';
  let headGeo: THREE.BufferGeometry;
  if (headShape === 'square') {
    headGeo = new THREE.BoxGeometry(0.26, 0.27, 0.25, 3, 3, 3);
    // Soften box corners subtly into rounded-square stylised Rec Room look
    const pos = headGeo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const len = v.length();
      const sphere = v.clone().normalize().multiplyScalar(0.165);
      v.lerp(sphere, 0.42);
      if (len > 0) pos.setXYZ(i, v.x, v.y, v.z);
    }
    headGeo.computeVertexNormals();
  } else {
    headGeo = new THREE.SphereGeometry(0.155, 24, 18);
  }

  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.position.y = 0.06;
  if (headShape === 'oval') {
    headMesh.scale.set(0.92, 1.12, 0.96);
  }
  headMesh.castShadow = castShadow;
  headGroup.add(headMesh);

  // Ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), skinMat);
    ear.scale.set(0.6, 1.0, 0.85);
    ear.position.set(side * (headShape === 'oval' ? 0.145 : 0.155), 0.058, 0.0);
    headGroup.add(ear);
  }

  // Face oriented toward -Z (player forward direction)
  const faceZ = headShape === 'square' ? -0.148 : -0.138;
  const eyeMat = makeGlossMat('#171412', 0.15, 0.1);
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const browMat = makeMat('#2e2017', 0.85);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 10), eyeMat);
    eye.scale.set(0.95, 1.2, 0.65);
    eye.position.set(side * 0.052, 0.072, faceZ);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 6), catchMat);
    glint.position.set(side * 0.048, 0.08, faceZ - 0.011);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.012, 0.014), browMat);
    brow.position.set(side * 0.052, 0.112, faceZ + 0.006);
    brow.rotation.z = side * -0.06;
    headGroup.add(eye, glint, brow);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), skinMat);
  nose.scale.set(0.9, 0.85, 1.15);
  nose.position.set(0, 0.042, faceZ - 0.018);
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.028, 0.005, 6, 14, Math.PI),
    makeMat('#523225', 0.78)
  );
  smile.position.set(0, 0.012, faceZ + 0.002);
  smile.rotation.z = Math.PI;
  smile.rotation.x = -0.15;
  headGroup.add(nose, smile);

  // Subtle sculpted hair if bare-headed
  if (appearance.hatId) {
    const hat = buildHatMesh(appearance.hatId);
    hat.rotation.y = Math.PI; // face forward (-Z)
    hat.position.y = headShape === 'oval' ? 0.078 : 0.062;
    headGroup.add(hat);
  } else {
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.158, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      makeMat('#3d291a', 0.88)
    );
    hair.position.set(0, headShape === 'oval' ? 0.075 : 0.068, 0.008);
    if (headShape === 'oval') hair.scale.set(0.94, 1.08, 0.96);
    headGroup.add(hair);
  }

  // ---- COMPLETE ARTICULATED ARMS (Shoulder -> Upper Arm -> Elbow -> Forearm -> Wrist -> Hand) ----
  const buildArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.275, 0.445, 0);

    const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.074, 14, 12), jacketMat);
    shoulderJoint.castShadow = castShadow;
    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.19, 6, 12), jacketMat);
    upperArm.position.y = -0.125;
    upperArm.castShadow = castShadow;
    arm.add(shoulderJoint, upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.255, 0);
    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), jacketMat);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.18, 6, 12), jacketMat);
    forearm.position.y = -0.115;
    forearm.castShadow = castShadow;
    const hand = buildHandMesh(gloveMat);
    hand.position.set(0, -0.245, 0);
    elbow.add(elbowBall, forearm, hand);
    arm.add(elbow);
    torsoGroup.add(arm);

    return { arm, elbow };
  };

  const { arm: armL, elbow: elbowL } = buildArm(-1);
  const { arm: armR, elbow: elbowR } = buildArm(1);

  // ---- WEAPON / TOOL MOUNT (attached to torso space so arms grip cleanly during aim/reload) ----
  const toolMount = new THREE.Group();
  toolMount.position.set(0.16, 0.25, -0.34);
  const equippedToolKey = appearance.equippedTool || 'rifle_walnut';
  toolMount.add(buildHeldToolMesh(equippedToolKey));
  torsoGroup.add(toolMount);

  // ---- COMPLETE ARTICULATED LEGS (Hip -> Thigh -> Knee -> Calf -> Ankle -> Boot at y=0) ----
  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.115, -0.025, 0);

    const hipBall = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), trousersMat);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.22, 6, 12), trousersMat);
    thigh.position.y = -0.175;
    thigh.castShadow = castShadow;
    leg.add(hipBall, thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.365, 0);
    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), trousersMat);
    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.22, 6, 12), trousersMat);
    calf.position.y = -0.165;
    calf.castShadow = castShadow;

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.33, 0);
    const boot = buildBootMesh(bootsColor);
    boot.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = castShadow;
    });
    ankle.add(boot);
    knee.add(kneeBall, calf, ankle);
    leg.add(knee);
    pelvis.add(leg);

    return { leg, knee, ankle };
  };

  const { leg: legL, knee: kneeL, ankle: ankleL } = buildLeg(-1);
  const { leg: legR, knee: kneeR, ankle: ankleR } = buildLeg(1);

  // Optional floating multiplayer nametag
  if (options?.labelName) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(10, 15, 12, 0.8)';
      ctx.fillRect(8, 10, 240, 44);
      ctx.strokeStyle = jacketColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 10, 240, 44);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(options.labelName.slice(0, 16), 128, 32);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.set(0, 1.98, 0);
    sprite.scale.set(1.38, 0.34, 1);
    root.add(sprite);
  }

  return {
    root,
    pelvis,
    torsoGroup,
    headGroup,
    armL,
    elbowL,
    armR,
    elbowR,
    legL,
    kneeL,
    ankleL,
    legR,
    kneeR,
    ankleR,
    toolMount,
    equippedToolKey,
    appearanceKey: getAppearanceKey(appearance),
    animPhase: Math.random() * Math.PI * 2,
    breathPhase: Math.random() * Math.PI * 2,
    reloadPhase: 0,
    lastWorldPos: new THREE.Vector3(),
    smoothedSpeed: 0,
  };
}

export function replaceAvatarTool(rig: FullBodyAvatarRig, equippedTool: string) {
  if (rig.equippedToolKey === equippedTool) return;
  while (rig.toolMount.children.length > 0) {
    const child = rig.toolMount.children[0];
    rig.toolMount.remove(child);
    child.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
  }
  rig.toolMount.add(buildHeldToolMesh(equippedTool));
  rig.equippedToolKey = equippedTool;
}

export function updateFullBodyAvatarAnimation(rig: FullBodyAvatarRig, input: AvatarAnimationInput) {
  const dt = Math.min(0.1, Math.max(0.001, input.dt));
  const damp = Math.min(1, dt * 12);

  rig.smoothedSpeed = THREE.MathUtils.lerp(rig.smoothedSpeed, input.moveSpeed, Math.min(1, dt * 10));
  rig.breathPhase += dt * 1.9;

  const isMoving = rig.smoothedSpeed > 0.25 && input.grounded;
  const isRunning = rig.smoothedSpeed > 4.6 && !input.crouching;
  const freq = isRunning ? 10.2 : 6.4;
  if (isMoving) rig.animPhase += dt * freq;

  if (input.reloading) {
    rig.reloadPhase += dt * 5.0;
  } else {
    rig.reloadPhase = 0;
  }

  // ---- LEG & PELVIS KINEMATICS (keeping boots grounded at y = 0!) ----
  let targetPelvisY = 0.815;
  let torsoLean = 0;
  let lLegX = 0, rLegX = 0, lKneeX = 0, rKneeX = 0, lAnkleX = 0, rAnkleX = 0;

  if (!input.grounded) {
    targetPelvisY = 0.86;
    lLegX = 0.42;
    rLegX = -0.22;
    lKneeX = -0.78;
    rKneeX = -0.45;
    lAnkleX = 0.25;
    rAnkleX = 0.15;
    torsoLean = -0.14;
  } else if (input.crouching) {
    // Clean squat lowering pelvis while bending knees & ankles forward so feet stay grounded
    targetPelvisY = 0.625;
    torsoLean = -0.18;
    if (isMoving) {
      const s = Math.sin(rig.animPhase * 0.82);
      lLegX = 0.62 + s * 0.28;
      rLegX = 0.62 - s * 0.28;
      lKneeX = -1.12 - Math.max(0, s) * 0.18;
      rKneeX = -1.12 - Math.max(0, -s) * 0.18;
      lAnkleX = 0.48;
      rAnkleX = 0.48;
      targetPelvisY += Math.abs(s) * 0.024;
    } else {
      lLegX = 0.66;
      rLegX = 0.58;
      lKneeX = -1.16;
      rKneeX = -1.08;
      lAnkleX = 0.5;
      rAnkleX = 0.5;
    }
  } else if (isMoving) {
    const stride = isRunning ? 0.68 : 0.42;
    const s = Math.sin(rig.animPhase);
    const c = Math.cos(rig.animPhase);
    lLegX = s * stride;
    rLegX = -s * stride;
    lKneeX = -Math.max(0, -c) * (isRunning ? 0.92 : 0.54);
    rKneeX = -Math.max(0, c) * (isRunning ? 0.92 : 0.54);
    lAnkleX = -lLegX * 0.32 - lKneeX * 0.45;
    rAnkleX = -rLegX * 0.32 - rKneeX * 0.45;
    targetPelvisY = 0.815 + Math.abs(s) * (isRunning ? 0.036 : 0.018);
    torsoLean = isRunning ? -0.14 : -0.04;
  } else {
    targetPelvisY = 0.815 + Math.sin(rig.breathPhase) * 0.008;
  }

  rig.pelvis.position.y = THREE.MathUtils.lerp(rig.pelvis.position.y, targetPelvisY, damp);
  rig.torsoGroup.rotation.x = THREE.MathUtils.lerp(rig.torsoGroup.rotation.x, torsoLean, damp);
  rig.legL.rotation.x = THREE.MathUtils.lerp(rig.legL.rotation.x, lLegX, damp);
  rig.legR.rotation.x = THREE.MathUtils.lerp(rig.legR.rotation.x, rLegX, damp);
  rig.kneeL.rotation.x = THREE.MathUtils.lerp(rig.kneeL.rotation.x, lKneeX, damp);
  rig.kneeR.rotation.x = THREE.MathUtils.lerp(rig.kneeR.rotation.x, rKneeX, damp);
  rig.ankleL.rotation.x = THREE.MathUtils.lerp(rig.ankleL.rotation.x, lAnkleX, damp);
  rig.ankleR.rotation.x = THREE.MathUtils.lerp(rig.ankleR.rotation.x, rAnkleX, damp);

  // Subtle torso twist while walking/running
  const twist = isMoving ? Math.sin(rig.animPhase) * (isRunning ? 0.09 : 0.045) : 0;
  rig.torsoGroup.rotation.y = THREE.MathUtils.lerp(rig.torsoGroup.rotation.y, twist, damp);
  rig.headGroup.rotation.x = THREE.MathUtils.lerp(rig.headGroup.rotation.x, input.pitch * 0.72, damp);

  // ---- ARMS & WEAPON / TOOL POSE ----
  const tool = (input.equippedTool || 'none').toLowerCase();
  const hasLongGun =
    tool.includes('rifle') || tool.includes('shotgun');
  const hasBow = tool.includes('bow');
  const hasOptics = tool.includes('binoculars') || tool.includes('camera');

  rig.toolMount.visible = tool !== 'none';

  if (tool === 'none') {
    const swing = isMoving ? Math.sin(rig.animPhase) * (isRunning ? 0.62 : 0.34) : 0;
    rig.armL.rotation.set(-swing, 0, -0.08);
    rig.elbowL.rotation.set(isRunning ? 0.72 : 0.22, 0, 0);
    rig.armR.rotation.set(swing, 0, 0.08);
    rig.elbowR.rotation.set(isRunning ? 0.72 : 0.22, 0, 0);
    return;
  }

  if (hasOptics) {
    const lift = input.aiming ? 1.15 : 0.58;
    rig.armL.rotation.x = THREE.MathUtils.lerp(rig.armL.rotation.x, lift + input.pitch * 0.4, damp);
    rig.armL.rotation.y = THREE.MathUtils.lerp(rig.armL.rotation.y, -0.35, damp);
    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, input.aiming ? 1.38 : 0.85, damp);
    rig.armR.rotation.x = THREE.MathUtils.lerp(rig.armR.rotation.x, lift + input.pitch * 0.4, damp);
    rig.armR.rotation.y = THREE.MathUtils.lerp(rig.armR.rotation.y, 0.35, damp);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, input.aiming ? 1.38 : 0.85, damp);
    rig.toolMount.position.lerp(
      new THREE.Vector3(0, input.aiming ? 0.63 : 0.36, input.aiming ? -0.24 : -0.3),
      damp
    );
    rig.toolMount.rotation.set(input.pitch * 0.55, 0, 0);
    return;
  }

  if (hasBow) {
    rig.armL.rotation.x = THREE.MathUtils.lerp(rig.armL.rotation.x, 1.38 + input.pitch * 0.55, damp);
    rig.armL.rotation.y = THREE.MathUtils.lerp(rig.armL.rotation.y, 0.08, damp);
    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, 0.16, damp);
    rig.armR.rotation.x = THREE.MathUtils.lerp(rig.armR.rotation.x, 1.05 + input.pitch * 0.55, damp);
    rig.armR.rotation.y = THREE.MathUtils.lerp(rig.armR.rotation.y, input.aiming ? -0.45 : -0.22, damp);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, input.aiming ? 1.28 : 0.72, damp);
    rig.toolMount.position.lerp(
      new THREE.Vector3(-0.18, input.aiming ? 0.46 : 0.36, -0.46),
      damp
    );
    rig.toolMount.rotation.set(input.pitch * 0.65, 0, 0.14);
    return;
  }

  if (hasLongGun) {
    const reloadWave = input.reloading ? Math.sin(rig.reloadPhase) * 0.32 : 0;
    const baseArmX = input.aiming ? 0.96 : 0.58;
    const bob = isMoving ? Math.sin(rig.animPhase * 2) * 0.02 : Math.sin(rig.breathPhase) * 0.008;

    rig.armR.rotation.x = THREE.MathUtils.lerp(rig.armR.rotation.x, baseArmX + input.pitch * 0.6 + bob, damp);
    rig.armR.rotation.y = THREE.MathUtils.lerp(rig.armR.rotation.y, 0.2, damp);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, input.aiming ? 0.88 : 0.72, damp);

    rig.armL.rotation.x = THREE.MathUtils.lerp(rig.armL.rotation.x, baseArmX + 0.16 + input.pitch * 0.6 + reloadWave, damp);
    rig.armL.rotation.y = THREE.MathUtils.lerp(rig.armL.rotation.y, -0.62, damp);
    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, input.aiming ? 0.72 : 0.66 + reloadWave * 0.5, damp);

    rig.toolMount.position.lerp(
      new THREE.Vector3(
        input.aiming ? 0.12 : 0.15,
        input.aiming ? 0.46 : 0.31 + bob * 0.5,
        input.aiming ? -0.32 : -0.34
      ),
      damp
    );
    rig.toolMount.rotation.set(
      input.pitch * 0.65 + (input.reloading ? -0.22 : 0),
      input.aiming ? 0.02 : 0.12,
      input.reloading ? 0.38 : 0
    );
    return;
  }

  // Callers, consumables, phone
  rig.armR.rotation.x = THREE.MathUtils.lerp(rig.armR.rotation.x, 0.68, damp);
  rig.armR.rotation.y = THREE.MathUtils.lerp(rig.armR.rotation.y, 0.22, damp);
  rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, 0.88, damp);
  const swing = isMoving ? Math.sin(rig.animPhase) * 0.3 : 0;
  rig.armL.rotation.set(-swing, 0, -0.08);
  rig.elbowL.rotation.set(0.22, 0, 0);
  rig.toolMount.position.lerp(new THREE.Vector3(0.16, 0.36, -0.34), damp);
  rig.toolMount.rotation.set(0, 0, 0);
}

export function disposeFullBodyAvatar(rig: FullBodyAvatarRig) {
  rig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material.dispose();
    } else if (obj instanceof THREE.Sprite) {
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  });
}
