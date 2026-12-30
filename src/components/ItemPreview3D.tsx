import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildHeldToolMesh } from '../engine/avatar';
import { detectSoftwareGl } from '../engine/deviceProfile';
import { buildAtvMesh, buildBoatMesh } from '../engine/vehicles';
import { GameItem } from '../types/game';

interface ItemPreview3DProps {
  item: GameItem;
  className?: string;
}

function makeStd(
  color: THREE.ColorRepresentation,
  roughness = 0.65,
  metalness = 0.05
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function buildItemPreviewObject(item: GameItem): THREE.Group {
  const g = new THREE.Group();

  if (item.category === 'vehicle') {
    if (item.id.includes('motor')) {
      const is40 = item.id.includes('40');
      const cowlMat = makeStd(is40 ? '#1f2937' : '#0f4c5c', 0.3, 0.42);
      const stripeMat = makeStd(is40 ? '#fbbf24' : '#38bdf8', 0.34, 0.25);
      const metalMat = makeStd('#252a2e', 0.4, 0.78);
      const brassMat = makeStd('#d0a246', 0.26, 0.88);

      const cowling = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.19, 8, 16), cowlMat);
      cowling.rotation.x = Math.PI / 2;
      cowling.scale.set(0.95, 1.0, 1.18);
      cowling.position.set(0, 0.26, 0.04);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.34), stripeMat);
      stripe.position.set(0, 0.26, 0.04);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.72, 0.15), metalMat);
      leg.position.set(0, -0.18, 0.04);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.024, 0.2), metalMat);
      fin.position.set(0, -0.39, 0.09);
      const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.52, 10), metalMat);
      tiller.rotation.x = Math.PI / 2;
      tiller.position.set(-0.08, 0.15, -0.24);
      const propHub = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.095, 10), brassMat);
      propHub.rotation.x = Math.PI / 2;
      propHub.position.set(0, -0.48, 0.17);
      g.add(cowling, stripe, leg, fin, tiller, propHub);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.058, 0.016), brassMat);
        blade.position.set(0, -0.48, 0.17);
        blade.rotation.z = (b / 3) * Math.PI * 2;
        blade.rotation.y = 0.26;
        g.add(blade);
      }
      g.rotation.y = Math.PI * 0.28;
      return g;
    }

    if (item.id.includes('winch')) {
      const steelMat = makeStd('#23272b', 0.38, 0.8);
      const cableMat = makeStd('#9ca3af', 0.3, 0.85);
      const springMat = makeStd('#eab308', 0.35, 0.35);
      const rubberMat = makeStd('#17191b', 0.88, 0.04);
      const hookMat = makeStd('#dc2626', 0.4, 0.3);

      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.22), steelMat);
      frame.position.set(0, -0.05, 0);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.26, 16), cableMat);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(0, 0.07, 0);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.014, 8, 12), hookMat);
      hook.position.set(0, 0.06, 0.16);
      g.add(frame, drum, hook);

      for (const sx of [-0.22, 0.22]) {
        const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.34, 12), springMat);
        shock.position.set(sx, 0.14, -0.06);
        shock.rotation.z = sx * -0.45;
        const tire = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.065, 10, 18), rubberMat);
        tire.rotation.y = Math.PI / 2;
        tire.position.set(sx * 1.45, -0.02, -0.14);
        g.add(shock, tire);
      }
      return g;
    }

    if (item.vehicleKind === 'boat') {
      const rig = buildBoatMesh(
        item.vehicleVariant === 'duck' || item.vehicleVariant === 'skiff' ? item.vehicleVariant : 'row'
      );
      rig.group.rotation.y = Math.PI * 0.35;
      g.add(rig.group);
    } else {
      const rig = buildAtvMesh(item.vehicleVariant === 'pro' ? 'pro' : 'ranger', false);
      rig.group.rotation.y = Math.PI * 0.25;
      g.add(rig.group);
    }
    return g;
  }

  if (item.category === 'weapon') {
    const key = item.weaponType || item.id;
    const mesh = buildHeldToolMesh(key);
    mesh.rotation.y = Math.PI * 0.5;
    if (key.includes('bow')) {
      mesh.rotation.y = Math.PI * 0.2;
    }
    g.add(mesh);
    return g;
  }

  if (item.category === 'scope') {
    const bodyMat = makeStd('#171a1c', 0.24, 0.88);
    const ringMat = makeStd('#23282b', 0.32, 0.84);
    const goldMat = makeStd('#d6a846', 0.22, 0.9);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x164e54,
      roughness: 0.06,
      metalness: 0.15,
      clearcoat: 1.0,
    });

    const mainTube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.42, 24), bodyMat);
    mainTube.rotation.z = Math.PI / 2;
    const objBell = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.034, 0.16, 24), bodyMat);
    objBell.rotation.z = Math.PI / 2;
    objBell.position.x = -0.26;
    const objRim = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.004, 10, 24), goldMat);
    objRim.rotation.y = Math.PI / 2;
    objRim.position.x = -0.338;
    const objLens = new THREE.Mesh(new THREE.CircleGeometry(0.049, 24), glassMat);
    objLens.rotation.y = -Math.PI / 2;
    objLens.position.x = -0.342;

    const ocular = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.11, 22), bodyMat);
    ocular.rotation.z = Math.PI / 2;
    ocular.position.x = 0.25;
    const magRing = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.038, 22), ringMat);
    magRing.rotation.z = Math.PI / 2;
    magRing.position.x = 0.18;
    const ocularLens = new THREE.Mesh(new THREE.CircleGeometry(0.036, 22), glassMat);
    ocularLens.rotation.y = Math.PI / 2;
    ocularLens.position.x = 0.306;

    const elevTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.048, 18), bodyMat);
    elevTurret.position.set(0, 0.052, 0);
    const windTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.048, 18), bodyMat);
    windTurret.rotation.x = Math.PI / 2;
    windTurret.position.set(0, 0, 0.052);
    const parallaxTurret = windTurret.clone();
    parallaxTurret.position.z = -0.052;

    for (const rx of [-0.11, 0.1]) {
      const mountRing = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.008, 10, 20), ringMat);
      mountRing.rotation.y = Math.PI / 2;
      mountRing.position.x = rx;
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.036, 0.055), ringMat);
      base.position.set(rx, -0.048, 0);
      g.add(mountRing, base);
    }

    g.add(
      mainTube,
      objBell,
      objRim,
      objLens,
      ocular,
      magRing,
      ocularLens,
      elevTurret,
      windTurret,
      parallaxTurret
    );
    return g;
  }

  if (item.category === 'ammo') {
    const isShotgun = (item.compatibleCaliber || '').includes('12') || item.id.includes('shot');
    const isArrow = item.id.includes('arrow') || (item.compatibleCaliber || '').toLowerCase().includes('arrow');

    if (isArrow) {
      const shaftMat = makeStd('#1f2326', 0.35, 0.65);
      const fletchMat = makeStd('#ea580c', 0.62, 0.04);
      const tipMat = makeStd('#b8bec4', 0.2, 0.92);
      for (let i = -2; i <= 2; i++) {
        const arrow = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.68, 10), shaftMat);
        shaft.rotation.z = Math.PI / 2;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.055, 4), tipMat);
        tip.rotation.z = -Math.PI / 2;
        tip.position.x = 0.36;
        const f1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.032, 0.004), fletchMat);
        f1.position.x = -0.26;
        const f2 = f1.clone();
        f2.rotation.x = Math.PI / 2;
        arrow.add(shaft, tip, f1, f2);
        arrow.position.set(0, i * 0.028, (i % 2) * 0.02);
        g.add(arrow);
      }
      return g;
    }

    const boxMat = makeStd(isShotgun ? '#6e211b' : '#2d4430', 0.72, 0.04);
    const labelMat = makeStd('#e4d5b7', 0.8, 0.0);
    const brassMat = makeStd('#cfa243', 0.26, 0.88);
    const copperMat = makeStd('#b8683c', 0.3, 0.86);
    const shellMat = makeStd(isShotgun ? '#a6261d' : '#283629', 0.55, 0.06);

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.18), boxMat);
    box.position.y = -0.02;
    const label = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.184), labelMat);
    label.position.y = -0.02;
    g.add(box, label);

    for (let i = 0; i < 4; i++) {
      const cx = -0.095 + i * 0.063;
      if (isShotgun) {
        const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.11, 14), shellMat);
        hull.position.set(cx, 0.095, 0.035);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.032, 14), brassMat);
        rim.position.set(cx, 0.056, 0.035);
        g.add(hull, rim);
      } else {
        const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.095, 14), brassMat);
        casing.position.set(cx, 0.088, 0.032);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.022, 12), brassMat);
        neck.position.set(cx, 0.146, 0.032);
        const bullet = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.044, 12), copperMat);
        bullet.position.set(cx, 0.178, 0.032);
        g.add(casing, neck, bullet);
      }
    }
    return g;
  }

  if (item.category === 'caller') {
    const mesh = buildHeldToolMesh('caller');
    mesh.scale.setScalar(2.4);
    mesh.rotation.y = Math.PI * 0.35;
    g.add(mesh);
    return g;
  }

  if (item.category === 'equipment') {
    const key = item.id.includes('camera') ? 'camera' : 'binoculars';
    const mesh = buildHeldToolMesh(key);
    mesh.scale.setScalar(2.4);
    g.add(mesh);
    return g;
  }

  if (item.category === 'consumable') {
    if (item.id.includes('decoy')) {
      const greenHead = makeStd('#166534', 0.45, 0.08);
      const bodyMat = makeStd('#7c6a56', 0.72, 0.02);
      const billMat = makeStd('#eab308', 0.42, 0.05);
      for (const ox of [-0.14, 0.14]) {
        const d = new THREE.Group();
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), bodyMat);
        body.scale.set(1, 0.68, 1.55);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 0.08, 12), greenHead);
        neck.position.set(0, 0.06, 0.08);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), greenHead);
        head.position.set(0, 0.11, 0.09);
        const bill = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.015, 0.055), billMat);
        bill.position.set(0, 0.1, 0.135);
        d.add(body, neck, head, bill);
        d.position.set(ox, 0, ox * 0.45);
        d.rotation.y = ox > 0 ? -0.45 : 0.45;
        g.add(d);
      }
      return g;
    }

    const flaskMat = makeStd(item.id.includes('scent') ? '#3a5442' : '#4a3d31', 0.42, 0.25);
    const capMat = makeStd('#cfa243', 0.28, 0.85);
    const labelMat = makeStd('#e6d9be', 0.82);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, 0.24, 22), flaskMat);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 12), flaskMat);
    shoulder.position.y = 0.12;
    shoulder.scale.y = 0.52;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.042, 0.06, 16), flaskMat);
    neck.position.y = 0.17;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.045, 16), capMat);
    cap.position.y = 0.21;
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.093, 0.095, 0.1, 22, 1, true, -0.9, 1.8), labelMat);
    label.position.y = -0.01;
    g.add(body, shoulder, neck, cap, label);
    return g;
  }

  // Cosmetics (hat, jacket, trousers, boots, gloves, backpack, or stock finish)
  const color = item.colorHex || '#5a4028';
  const mat = makeStd(color, 0.72, 0.04);

  if (item.cosmeticType === 'hat') {
    if (item.id.includes('beanie')) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.18, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), mat);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.038, 12, 24), mat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = 0.01;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), mat);
      pom.position.y = 0.18;
      g.add(dome, cuff, pom);
    } else if (item.id.includes('ushanka')) {
      const fur = makeStd('#d6c7b2', 0.94);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.16, 20), mat);
      crown.position.y = 0.05;
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.095, 0.08), fur);
      brow.position.set(0, 0.04, 0.14);
      for (const s of [-1, 1]) {
        const flap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.13), mat);
        flap.position.set(s * 0.175, -0.05, 0);
        flap.rotation.z = s * -0.08;
        g.add(flap);
      }
      g.add(crown, brow);
    } else {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.285, 0.022, 28), mat);
      brim.scale.set(1, 1, 1.12);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.165, 0.145, 22), mat);
      crown.position.y = 0.08;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.163, 0.167, 0.032, 22), makeStd('#2b1d12', 0.65));
      band.position.y = 0.025;
      g.add(brim, crown, band);
    }
    return g;
  }

  if (item.cosmeticType === 'jacket') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.175, 0.44, 22), mat);
    body.scale.set(1.12, 1, 0.78);
    const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.32, 8, 16), mat);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.position.y = 0.175;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.12, 0.075, 18), makeStd('#262927', 0.85));
    collar.position.y = 0.25;
    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.43, 0.02), makeStd('#1f2220', 0.8));
    zip.position.set(0, 0, 0.155);
    for (const s of [-1, 1]) {
      const slv = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.24, 6, 12), mat);
      slv.position.set(s * 0.245, 0.02, 0);
      slv.rotation.z = s * 0.22;
      g.add(slv);
    }
    g.add(body, shoulders, collar, zip);
    return g;
  }

  if (item.cosmeticType === 'trousers') {
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.16, 0.11, 18), mat);
    waist.scale.set(1.1, 1, 0.76);
    waist.position.y = 0.16;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.04, 18), makeStd('#3b2718', 0.65));
    belt.scale.set(1.1, 1, 0.76);
    belt.position.y = 0.2;
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.42, 16), mat);
      leg.position.set(s * 0.095, -0.09, 0);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.088), mat);
      pocket.position.set(s * 0.16, -0.02, 0);
      g.add(leg, pocket);
    }
    g.add(waist, belt);
    return g;
  }

  if (item.cosmeticType === 'boots') {
    const soleMat = makeStd('#171816', 0.92);
    for (const s of [-1, 1]) {
      const boot = new THREE.Group();
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.028, 0.26), soleMat);
      sole.position.set(0, -0.085, 0);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.106, 0.11, 0.16), mat);
      upper.position.set(0, -0.02, -0.04);
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 10), mat);
      toe.scale.set(0.95, 0.72, 1.38);
      toe.position.set(0, -0.04, 0.068);
      boot.add(sole, upper, toe);
      boot.position.set(s * 0.1, 0, s * 0.02);
      boot.rotation.y = s * -0.18;
      g.add(boot);
    }
    return g;
  }

  if (item.cosmeticType === 'gloves') {
    for (const s of [-1, 1]) {
      const glove = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.125, 0.042), mat);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.058, 0.06, 14), makeStd('#232524', 0.8));
      cuff.position.y = -0.085;
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.048, 4, 8), mat);
      thumb.position.set(s * -0.066, -0.015, 0.01);
      thumb.rotation.z = s * 0.52;
      const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.075, 0.036), mat);
      fingers.position.y = 0.095;
      glove.add(palm, cuff, thumb, fingers);
      glove.position.x = s * 0.1;
      glove.rotation.z = s * -0.12;
      g.add(glove);
    }
    return g;
  }

  if (item.cosmeticType === 'backpack') {
    const leather = makeStd('#4c301c', 0.65);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.16), mat);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.18), mat);
    flap.position.y = 0.19;
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.06), mat);
    pocket.position.set(0, -0.08, 0.1);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.36, 14), makeStd('#5c6650', 0.9));
    roll.rotation.z = Math.PI / 2;
    roll.position.y = 0.27;
    for (const s of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.32, 0.02), leather);
      strap.position.set(s * 0.085, 0.04, 0.088);
      const pouch = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 12), mat);
      pouch.position.set(s * 0.19, -0.08, 0);
      g.add(strap, pouch);
    }
    g.add(body, flap, pocket, roll);
    return g;
  }

  // Rifle stock finish swatch
  const finishColor =
    item.finishStyle === 'camo'
      ? '#4e5d3a'
      : item.finishStyle === 'synthetic'
      ? '#262b2c'
      : item.finishStyle === 'blued'
      ? '#1d2d3d'
      : '#6e4020';
  const swatch = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.11, 0.065),
    makeStd(finishColor, item.finishStyle === 'walnut' ? 0.38 : 0.52, item.finishStyle === 'blued' ? 0.72 : 0.06)
  );
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.068), makeStd('#1a1c1e', 0.85));
  grip.position.set(-0.08, -0.05, 0);
  grip.rotation.z = 0.42;
  g.add(swatch, grip);
  return g;
}

function disposeObjectTree(root: THREE.Object3D) {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      if (o.geometry && !seenGeo.has(o.geometry)) {
        seenGeo.add(o.geometry);
        o.geometry.dispose();
      }
      if (Array.isArray(o.material)) {
        for (const m of o.material) {
          if (!seenMat.has(m)) {
            seenMat.add(m);
            m.dispose();
          }
        }
      } else if (o.material && !seenMat.has(o.material)) {
        seenMat.add(o.material);
        o.material.dispose();
      }
    }
  });
}

/**
 * Persistent single-context 3D item previewer.
 * Reuses ONE WebGLRenderer across item selections to prevent browser WebGL context exhaustion
 * and white-screen glitches when browsing the shop catalog.
 */
export const ItemPreview3D: React.FC<ItemPreview3DProps> = ({ item, className = '' }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const stageRef = useRef<{
    scene: THREE.Scene;
    modelHolder: THREE.Group;
    camera: THREE.PerspectiveCamera;
    orbit: { dist: number; yaw: number; pitch: number; maxDim: number };
  } | null>(null);

  // Initialize persistent WebGL context ONCE per modal mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const w = Math.max(180, container.clientWidth || 320);
    const h = Math.max(180, container.clientHeight || 260);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      setContextLost(true);
      return;
    }

    renderer.setSize(w, h);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const dom = renderer.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
    };
    dom.addEventListener('webglcontextlost', onLost, false);
    dom.addEventListener('webglcontextrestored', onRestored, false);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = env.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(32, w / h, 0.05, 45);

    // Rich 3-point warm/cool gallery lighting so blued steel, walnut, brass & camo pop
    scene.add(new THREE.HemisphereLight(0xf3f6fa, 0x3a3228, 0.95));
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.5);
    keyLight.position.set(3.2, 4.4, 4.2);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffe6c4, 0.85);
    fillLight.position.set(-2.5, 1.5, 3.0);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0x9bc4e8, 1.25);
    rimLight.position.set(-4, 3.0, -3.5);
    scene.add(rimLight);

    const modelHolder = new THREE.Group();
    scene.add(modelHolder);

    const orbit = { dist: 1.8, yaw: 0.52, pitch: 0.22, maxDim: 1.0 };
    stageRef.current = { scene, modelHolder, camera, orbit };

    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      orbit.yaw -= (e.clientX - lastX) * 0.011;
      orbit.pitch = Math.max(-0.85, Math.min(0.95, orbit.pitch + (e.clientY - lastY) * 0.009));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbit.dist = Math.max(
        orbit.maxDim * 0.9,
        Math.min(orbit.maxDim * 3.8, orbit.dist + e.deltaY * 0.002 * orbit.maxDim)
      );
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      const nw = Math.max(120, container.clientWidth);
      const nh = Math.max(120, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let frameId = 0;
    let disposed = false;
    const renderTick = () => {
      if (disposed) return;
      if (!renderer.getContext().isContextLost()) {
        if (!dragging) orbit.yaw += 0.0055;
        camera.position.set(
          Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist,
          Math.sin(orbit.pitch) * orbit.dist,
          Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist
        );
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
      }
      if (isSoftwareGl) {
        frameId = window.setTimeout(renderTick, 75);
      } else {
        frameId = requestAnimationFrame(renderTick);
      }
    };
    renderTick();

    return () => {
      disposed = true;
      stageRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      dom.removeEventListener('webglcontextlost', onLost);
      dom.removeEventListener('webglcontextrestored', onRestored);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      disposeObjectTree(modelHolder);
      env.dispose();
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, []);

  // Swap ONLY the 3D object whenever `item` changes (zero WebGL context churn!)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    while (stage.modelHolder.children.length > 0) {
      const old = stage.modelHolder.children[0];
      stage.modelHolder.remove(old);
      disposeObjectTree(old);
    }

    const model = buildItemPreviewObject(item);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    model.position.sub(center);
    stage.modelHolder.add(model);

    const maxDim = Math.max(size.x, size.y, size.z, 0.25);
    stage.orbit.maxDim = maxDim;
    stage.orbit.dist =
      item.category === 'weapon' ? maxDim * 1.62 : item.category === 'vehicle' ? maxDim * 1.8 : maxDim * 1.95;
    stage.orbit.yaw = item.category === 'weapon' ? 0.35 : 0.58;
    stage.orbit.pitch = item.category === 'vehicle' ? 0.28 : 0.18;
  }, [item]);

  if (contextLost) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center bg-[#0d130f] text-stone-300 px-4 text-center ${className}`}
      >
        <div className="text-xs uppercase tracking-wider text-amber-400 font-semibold">{item.category}</div>
        <div className="font-display text-xl text-white mt-1">{item.name}</div>
        <div className="text-[11px] text-stone-400 mt-1">3D preview paused — purchase &amp; stats ready below.</div>
      </div>
    );
  }

  return <div ref={containerRef} className={`w-full h-full cursor-grab active:cursor-grabbing ${className}`} />;
};
