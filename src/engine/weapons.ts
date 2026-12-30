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

  // ================= PROCEDURAL WEAPON PBR TEXTURE SUITE =================
  // Mirrors the tactile albedo + bump + roughness detail of the first-person gloved arms
  const makeSeededRand = (seed: number) => {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  const finalizeTex = (canvas: HTMLCanvasElement, srgb: boolean, rx = 1, ry = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = 4;
    return tex;
  };

  // Oil-rubbed figured American walnut pore bump + satin roughness maps
  const makeWalnutPbrMaps = () => {
    const size = 256;
    const rng = makeSeededRand(4109);
    const b = document.createElement('canvas');
    b.width = b.height = size;
    const bctx = b.getContext('2d')!;
    const r = document.createElement('canvas');
    r.width = r.height = size;
    const rctx = r.getContext('2d')!;

    bctx.fillStyle = '#848484';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#707070';
    rctx.fillRect(0, 0, size, size);

    // Flowing wood grain growth lines + open-pore oil depressions
    for (let x = 0; x < size; x++) {
      const wave = Math.sin(x * 0.11) * 18 + Math.sin(x * 0.27) * 9 + Math.cos(x * 0.045) * 26;
      const gShade = Math.round(126 + wave * 0.72 + (rng() - 0.5) * 12);
      const rShade = Math.round(108 - wave * 0.55 + (rng() - 0.5) * 14);
      bctx.fillStyle = `rgb(${gShade},${gShade},${gShade})`;
      bctx.fillRect(x, 0, 1, size);
      rctx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
      rctx.fillRect(x, 0, 1, size);
    }
    for (let i = 0; i < 2400; i++) {
      const px = rng() * size;
      const py = rng() * size;
      const len = 3 + rng() * 14;
      const dark = Math.round(58 + rng() * 40);
      bctx.fillStyle = `rgba(${dark},${dark},${dark},0.48)`;
      bctx.fillRect(px, py, 1.2, len);
      const rough = Math.round(155 + rng() * 55);
      rctx.fillStyle = `rgba(${rough},${rough},${rough},0.42)`;
      rctx.fillRect(px, py, 1.2, len);
    }
    return {
      bump: finalizeTex(b, false, 2, 1),
      rough: finalizeTex(r, false, 2, 1),
    };
  };

  // Crisp 20-LPI diamond-cut grip & forend checkering
  const makeCheckeringPbrMaps = () => {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const b = document.createElement('canvas');
    b.width = b.height = size;
    const bctx = b.getContext('2d')!;
    const r = document.createElement('canvas');
    r.width = r.height = size;
    const rctx = r.getContext('2d')!;

    ctx.fillStyle = '#4e2d18';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#d4d4d4';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#cccccc';
    rctx.fillRect(0, 0, size, size);

    const step = 12;
    ctx.lineWidth = 2.6;
    bctx.lineWidth = 3.2;
    rctx.lineWidth = 3.2;
    for (let o = -size; o < size * 2; o += step) {
      ctx.strokeStyle = 'rgba(26,13,6,0.92)';
      bctx.strokeStyle = '#181818';
      rctx.strokeStyle = '#f8f8f8';
      ctx.beginPath(); ctx.moveTo(o, 0); ctx.lineTo(o + size * 0.72, size); ctx.stroke();
      bctx.beginPath(); bctx.moveTo(o, 0); bctx.lineTo(o + size * 0.72, size); bctx.stroke();
      rctx.beginPath(); rctx.moveTo(o, 0); rctx.lineTo(o + size * 0.72, size); rctx.stroke();

      ctx.beginPath(); ctx.moveTo(o + size * 0.72, 0); ctx.lineTo(o, size); ctx.stroke();
      bctx.beginPath(); bctx.moveTo(o + size * 0.72, 0); bctx.lineTo(o, size); bctx.stroke();
      rctx.beginPath(); rctx.moveTo(o + size * 0.72, 0); rctx.lineTo(o, size); rctx.stroke();
    }
    // Tiny specular crown highlights on the diamond peaks
    ctx.strokeStyle = 'rgba(130,84,52,0.30)';
    ctx.lineWidth = 1;
    for (let o = -size; o < size * 2; o += step) {
      ctx.beginPath(); ctx.moveTo(o + 1.5, 0); ctx.lineTo(o + size * 0.72 + 1.5, size); ctx.stroke();
    }
    return {
      color: finalizeTex(c, true, 3, 2),
      bump: finalizeTex(b, false, 3, 2),
      rough: finalizeTex(r, false, 3, 2),
    };
  };

  // Fine CNC-machined / brushed gunmetal micro-grain maps
  const makeSteelMicroMaps = (seed = 7711, contrast = 1.0) => {
    const size = 256;
    const rng = makeSeededRand(seed);
    const b = document.createElement('canvas');
    b.width = b.height = size;
    const bctx = b.getContext('2d')!;
    const r = document.createElement('canvas');
    r.width = r.height = size;
    const rctx = r.getContext('2d')!;

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#686868';
    rctx.fillRect(0, 0, size, size);

    // Circumferential lathe/brush streaks
    for (let y = 0; y < size; y++) {
      const n = (rng() - 0.5) * 34 * contrast;
      const bv = Math.max(0, Math.min(255, Math.round(128 + n)));
      const rv = Math.max(0, Math.min(255, Math.round(108 + (rng() - 0.5) * 46 * contrast)));
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(0, y, size, 1);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(0, y, size, 1);
    }
    // Subtle gun-oil sheen smudges & microscopic handling wear
    for (let i = 0; i < 48; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 12 + rng() * 34;
      const gr = rctx.createRadialGradient(x, y, 0, x, y, rad);
      const isGloss = rng() > 0.45;
      gr.addColorStop(0, isGloss ? 'rgba(52,52,52,0.18)' : 'rgba(175,175,175,0.14)');
      gr.addColorStop(1, 'rgba(108,108,108,0)');
      rctx.fillStyle = gr;
      rctx.beginPath();
      rctx.arc(x, y, rad, 0, Math.PI * 2);
      rctx.fill();
    }
    return {
      bump: finalizeTex(b, false, 2, 2),
      rough: finalizeTex(r, false, 2, 2),
    };
  };

  // Fine English scroll & acanthus engraving relief for vintage shotgun receiver
  const makeEngravedPbrMaps = () => {
    const size = 256;
    const b = document.createElement('canvas');
    b.width = b.height = size;
    const bctx = b.getContext('2d')!;
    const r = document.createElement('canvas');
    r.width = r.height = size;
    const rctx = r.getContext('2d')!;

    bctx.fillStyle = '#c8c8c8';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#484848';
    rctx.fillRect(0, 0, size, size);

    // Subtle border fillet frames + swirling acanthus rosettes
    const drawScroll = (ctx: CanvasRenderingContext2D, color: string, lw: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.strokeRect(8, 8, size - 16, size - 16);
      ctx.strokeRect(14, 14, size - 28, size - 28);
      for (let gy = 0; gy < 4; gy++) {
        for (let gx = 0; gx < 4; gx++) {
          const cx = 36 + gx * 60;
          const cy = 36 + gy * 60;
          ctx.beginPath();
          for (let a = 0; a < Math.PI * 3.4; a += 0.22) {
            const rad = 2 + a * 2.2;
            const px = cx + Math.cos(a + gx * 1.1) * rad;
            const py = cy + Math.sin(a + gy * 1.3) * rad;
            if (a === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy, 4, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    };
    drawScroll(bctx, '#262626', 2.4);
    drawScroll(rctx, '#c6c6c6', 2.8);
    return {
      bump: finalizeTex(b, false, 1, 1),
      rough: finalizeTex(r, false, 1, 1),
    };
  };

  // Pebbled rubber / glass-filled polymer stipple maps
  const makeStipplePbrMaps = (seed = 3307, density = 3200, baseRough = 212) => {
    const size = 256;
    const rng = makeSeededRand(seed);
    const b = document.createElement('canvas');
    b.width = b.height = size;
    const bctx = b.getContext('2d')!;
    const r = document.createElement('canvas');
    r.width = r.height = size;
    const rctx = r.getContext('2d')!;

    bctx.fillStyle = '#787878';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
    rctx.fillRect(0, 0, size, size);

    for (let i = 0; i < density; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 0.8 + rng() * 1.9;
      const bv = Math.round(92 + rng() * 115);
      bctx.fillStyle = `rgba(${bv},${bv},${bv},0.65)`;
      bctx.beginPath();
      bctx.arc(x, y, rad, 0, Math.PI * 2);
      bctx.fill();
      const rv = Math.max(120, Math.min(250, Math.round(baseRough + (rng() - 0.5) * 44)));
      rctx.fillStyle = `rgba(${rv},${rv},${rv},0.5)`;
      rctx.fillRect(x, y, rad, rad);
    }
    return {
      bump: finalizeTex(b, false, 3, 3),
      rough: finalizeTex(r, false, 3, 3),
    };
  };

  // Multi-tone woodland bark & moss matte camo (replaces spottedFur on camo rifles & bow riser!)
  const makeWoodlandCamoMaps = () => {
    const size = 256;
    const rng = makeSeededRand(9923);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#47523a';
    ctx.fillRect(0, 0, size, size);

    const palette = ['#2f3825', '#585c42', '#3d3629', '#676d4f', '#252a1e', '#766b4e'];
    for (let i = 0; i < 165; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rx = 8 + rng() * 26;
      const ry = 5 + rng() * 18;
      const rot = rng() * Math.PI;
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.globalAlpha = 0.72 + rng() * 0.24;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Fine bark twig strokes
    ctx.lineCap = 'round';
    for (let t = 0; t < 44; t++) {
      ctx.strokeStyle = t % 2 === 0 ? 'rgba(30,26,18,0.52)' : 'rgba(130,122,88,0.32)';
      ctx.lineWidth = 1.2 + rng() * 2.2;
      const sx = rng() * size;
      const sy = rng() * size;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + (rng() - 0.5) * 42, sy + (rng() - 0.5) * 42, sx + (rng() - 0.5) * 65, sy + (rng() - 0.5) * 65);
      ctx.stroke();
    }
    return finalizeTex(c, true, 2, 2);
  };

  // Authentic 2x2 twill carbon-fiber weave for compound bow limbs, stabilizer & arrows
  const makeCarbonTwillMaps = () => {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const b = document.createElement('canvas');
    b.width = b.height = size;
    const bctx = b.getContext('2d')!;
    const cell = 8;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const phase = ((x / cell) + (y / cell)) & 3;
        const bright = phase < 2;
        const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
        if (bright) {
          g.addColorStop(0, '#2a3036');
          g.addColorStop(0.5, '#3b424a');
          g.addColorStop(1, '#1a1e22');
        } else {
          g.addColorStop(0, '#14171a');
          g.addColorStop(0.5, '#202429');
          g.addColorStop(1, '#101214');
        }
        ctx.fillStyle = g;
        ctx.fillRect(x, y, cell, cell);
        bctx.fillStyle = bright ? '#b8b8b8' : '#585858';
        bctx.fillRect(x, y, cell, cell);
      }
    }
    return {
      color: finalizeTex(c, true, 4, 4),
      bump: finalizeTex(b, false, 4, 4),
    };
  };

  const walnutMaps = makeWalnutPbrMaps();
  const checkeringMaps = makeCheckeringPbrMaps();
  const bluedMicroMaps = makeSteelMicroMaps(7711, 0.9);
  const matteMicroMaps = makeSteelMicroMaps(5543, 1.35);
  const engravedMaps = makeEngravedPbrMaps();
  const rubberMaps = makeStipplePbrMaps(3307, 3400, 224);
  const polyMaps = makeStipplePbrMaps(2101, 2800, 178);
  const camoColorTex = makeWoodlandCamoMaps();
  const carbonMaps = makeCarbonTwillMaps();

  // High-contrast tactile PBR Materials
  const walnutMat = new THREE.MeshPhysicalMaterial({
    map: textures.walnutStock,
    bumpMap: walnutMaps.bump,
    bumpScale: 0.0022,
    roughnessMap: walnutMaps.rough,
    color: 0x7a4525,
    roughness: 0.44,
    metalness: 0.03,
    clearcoat: 0.34,
    clearcoatRoughness: 0.32,
  });
  const syntheticMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e2226,
    bumpMap: polyMaps.bump,
    bumpScale: 0.0018,
    roughnessMap: polyMaps.rough,
    roughness: 0.78,
    metalness: 0.05,
    clearcoat: 0.12,
    clearcoatRoughness: 0.58,
  });
  const camoMat = new THREE.MeshPhysicalMaterial({
    map: camoColorTex,
    bumpMap: polyMaps.bump,
    bumpScale: 0.002,
    roughnessMap: polyMaps.rough,
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.04,
    clearcoat: 0.08,
    clearcoatRoughness: 0.65,
  });
  const bluedSlateMat = new THREE.MeshPhysicalMaterial({
    color: 0x242c37,
    bumpMap: polyMaps.bump,
    bumpScale: 0.0016,
    roughnessMap: polyMaps.rough,
    roughness: 0.46,
    metalness: 0.30,
    clearcoat: 0.24,
    clearcoatRoughness: 0.34,
  });
  const checkeringMat = new THREE.MeshStandardMaterial({
    map: checkeringMaps.color,
    bumpMap: checkeringMaps.bump,
    bumpScale: 0.0046,
    roughnessMap: checkeringMaps.rough,
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.02,
  });
  const bluedSteelMat = new THREE.MeshPhysicalMaterial({
    map: textures.brushedSteel,
    bumpMap: bluedMicroMaps.bump,
    bumpScale: 0.001,
    roughnessMap: bluedMicroMaps.rough,
    color: 0x1d2631,
    roughness: 0.22,
    metalness: 0.94,
    anisotropy: 0.72,
    clearcoat: 0.26,
    clearcoatRoughness: 0.22,
  });
  const matteSteelMat = new THREE.MeshStandardMaterial({
    map: textures.brushedSteel,
    bumpMap: matteMicroMaps.bump,
    bumpScale: 0.0016,
    roughnessMap: matteMicroMaps.rough,
    color: 0x282f36,
    roughness: 0.40,
    metalness: 0.86,
  });
  const engravedSteelMat = new THREE.MeshPhysicalMaterial({
    map: textures.engravedMetal,
    bumpMap: engravedMaps.bump,
    bumpScale: 0.0036,
    roughnessMap: engravedMaps.rough,
    color: 0x737b85,
    roughness: 0.28,
    metalness: 0.92,
    anisotropy: 0.6,
    clearcoat: 0.3,
    clearcoatRoughness: 0.2,
  });
  const stainlessMat = new THREE.MeshPhysicalMaterial({
    map: textures.brushedSteel,
    bumpMap: bluedMicroMaps.bump,
    bumpScale: 0.0009,
    roughnessMap: bluedMicroMaps.rough,
    color: 0xbac2ca,
    roughness: 0.18,
    metalness: 0.96,
    anisotropy: 0.76,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdcb256,
    bumpMap: bluedMicroMaps.bump,
    bumpScale: 0.0008,
    roughnessMap: bluedMicroMaps.rough,
    roughness: 0.22,
    metalness: 0.93,
  });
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
  const shellRedMat = new THREE.MeshStandardMaterial({
    color: 0x991d1d,
    bumpMap: matteMicroMaps.bump,
    bumpScale: 0.001,
    roughness: 0.36,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x16181a,
    bumpMap: rubberMaps.bump,
    bumpScale: 0.0034,
    roughnessMap: rubberMaps.rough,
    roughness: 0.92,
    metalness: 0.02,
  });

  // Hero close-up geometry helpers (rounded beveled recoil pads, curved triggers, knurled rings)
  const buildRecoilPad = (w: number, h: number, depth: number, yCenter: number, zPos: number) => {
    const g = new THREE.Group();
    const hw = w * 0.5;
    const hh = h * 0.5;
    const r = Math.min(hw * 0.65, 0.014);
    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    const padGeo = new THREE.ExtrudeGeometry(shape, {
      depth: depth * 0.72,
      bevelEnabled: true,
      bevelThickness: depth * 0.18,
      bevelSize: 0.0024,
      bevelSegments: 3,
      curveSegments: 10,
    });
    padGeo.center();
    const pad = new THREE.Mesh(padGeo, rubberMat);
    g.add(pad);
    // Subtle dark spacer collar + horizontal vent ribs + twin countersunk brass screws
    const spacer = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.003, bevelEnabled: false }), syntheticMat);
    spacer.geometry.center();
    spacer.position.z = -depth * 0.52;
    g.add(spacer);
    for (let v = -2; v <= 2; v++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.0024, depth * 0.55), darkBoreMat);
      rib.position.set(0, v * (h * 0.145), 0);
      g.add(rib);
    }
    for (const sy of [-hh * 0.56, hh * 0.56]) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.0022, 10), brassMat);
      screw.rotation.x = Math.PI / 2;
      screw.position.set(0, sy, depth * 0.52);
      g.add(screw);
    }
    g.position.set(0, yCenter, zPos);
    return g;
  };

  const buildCurvedTrigger = (mat: THREE.Material, height = 0.022) => {
    const sh = new THREE.Shape();
    sh.moveTo(-0.002, height * 0.5);
    sh.lineTo(0.0038, height * 0.5);
    sh.quadraticCurveTo(0.0022, 0, 0.0068, -height * 0.5);
    sh.lineTo(0.0018, -height * 0.5);
    sh.quadraticCurveTo(-0.0034, 0, -0.002, height * 0.5);
    const tg = new THREE.ExtrudeGeometry(sh, {
      depth: 0.0032,
      bevelEnabled: true,
      bevelThickness: 0.0006,
      bevelSize: 0.0005,
      bevelSegments: 2,
      curveSegments: 10,
    });
    tg.center();
    tg.rotateY(Math.PI / 2);
    return new THREE.Mesh(tg, mat);
  };

  const buildKnurledRing = (radius: number, width: number, mat: THREE.Material, ridges = 20) => {
    const kg = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, ridges), mat);
    core.rotation.x = Math.PI / 2;
    kg.add(core);
    for (let k = 0; k < ridges; k++) {
      const ang = (k / ridges) * Math.PI * 2;
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.0011, 0.0013, width * 0.92), darkBoreMat);
      notch.position.set(Math.cos(ang) * (radius + 0.0003), Math.sin(ang) * (radius + 0.0003), 0);
      notch.rotation.z = ang;
      kg.add(notch);
    }
    return kg;
  };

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

  // Helper: sealed front telescopic scope with sleek machined silver accents (no hollow cylinder glitch!)
  const buildRifleOptic = (bellRadius = 0.0278, tubeLen = 0.275) => {
    const scopeGroup = new THREE.Group();
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, tubeLen, 22), bluedSteelMat);
    scopeTube.rotation.x = Math.PI / 2;
    const scopeSaddle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.044), matteSteelMat);
    const scopeBellFront = new THREE.Mesh(new THREE.CylinderGeometry(0.017, bellRadius, 0.085, 24), bluedSteelMat);
    scopeBellFront.rotation.x = Math.PI / 2;
    scopeBellFront.position.z = -0.155;
    const scopeFrontBackplate = new THREE.Mesh(new THREE.CircleGeometry(bellRadius - 0.0012, 24), matteSteelMat);
    scopeFrontBackplate.rotation.y = Math.PI;
    scopeFrontBackplate.position.z = -0.194;
    const scopeLensFront = new THREE.Mesh(new THREE.CircleGeometry(bellRadius - 0.0022, 24), lensMat);
    scopeLensFront.rotation.y = Math.PI;
    scopeLensFront.position.z = -0.197;
    const scopeBellLip = new THREE.Mesh(new THREE.TorusGeometry(bellRadius - 0.001, 0.0016, 10, 24), matteSteelMat);
    scopeBellLip.position.z = -0.197;

    const scopeSunshadeMat = matteSteelMat.clone();
    scopeSunshadeMat.side = THREE.FrontSide;
    const scopeSunshade = new THREE.Mesh(
      new THREE.CylinderGeometry(bellRadius + 0.0005, bellRadius + 0.0005, 0.044, 24, 1, true),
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
      new THREE.CylinderGeometry(bellRadius - 0.002, bellRadius - 0.002, 0.044, 24, 1, true),
      scopeBaffleMat
    );
    scopeSunshadeInner.rotation.x = Math.PI / 2;
    scopeSunshadeInner.position.z = -0.21;
    const scopeSunshadeFace = new THREE.Mesh(
      new THREE.RingGeometry(bellRadius - 0.002, bellRadius + 0.0005, 24),
      matteSteelMat
    );
    scopeSunshadeFace.rotation.y = Math.PI;
    scopeSunshadeFace.position.z = -0.232;
    const scopeSunshadeLip = new THREE.Mesh(
      new THREE.TorusGeometry(bellRadius - 0.0008, 0.0014, 10, 24),
      matteSteelMat
    );
    scopeSunshadeLip.position.z = -0.232;

    const scopeBellRear = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.017, 0.07, 22), bluedSteelMat);
    scopeBellRear.rotation.x = Math.PI / 2;
    scopeBellRear.position.z = 0.138;
    const scopeZoomRing = buildKnurledRing(0.0206, 0.018, matteSteelMat, 22);
    scopeZoomRing.position.z = 0.095;
    const scopeZoomTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.0195, 0.0011, 8, 24),
      stainlessMat
    );
    scopeZoomTrim.position.z = 0.105;
    const scopeObjTrim = new THREE.Mesh(
      new THREE.TorusGeometry(bellRadius - 0.0002, 0.0011, 8, 24),
      stainlessMat
    );
    scopeObjTrim.position.z = -0.184;
    const scopeLensRear = new THREE.Mesh(new THREE.CircleGeometry(0.0195, 22), lensMat);
    scopeLensRear.position.z = 0.174;
    const scopeRearLip = new THREE.Mesh(new THREE.TorusGeometry(0.0216, 0.0014, 10, 22), rubberMat);
    scopeRearLip.position.z = 0.174;

    const turretElev = buildKnurledRing(0.0112, 0.021, matteSteelMat, 16);
    turretElev.rotation.x = Math.PI / 2;
    turretElev.position.set(0, 0.024, 0);
    const turretElevIndex = new THREE.Mesh(new THREE.TorusGeometry(0.0108, 0.0009, 8, 18), stainlessMat);
    turretElevIndex.rotation.x = Math.PI / 2;
    turretElevIndex.position.set(0, 0.017, 0);
    const turretCapTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0092, 0.0092, 0.004, 18),
      stainlessMat
    );
    turretCapTop.position.set(0, 0.0355, 0);
    const turretWind = buildKnurledRing(0.0106, 0.018, matteSteelMat, 16);
    turretWind.rotation.y = Math.PI / 2;
    turretWind.position.set(0.022, 0, 0);
    const turretWindCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0086, 0.0086, 0.0035, 16), stainlessMat);
    turretWindCap.rotation.z = Math.PI / 2;
    turretWindCap.position.set(0.032, 0, 0);
    const turretSide = buildKnurledRing(0.0102, 0.016, matteSteelMat, 14);
    turretSide.rotation.y = Math.PI / 2;
    turretSide.position.set(-0.021, 0, 0);
    const turretSideCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0082, 0.0032, 16), stainlessMat);
    turretSideCap.rotation.z = Math.PI / 2;
    turretSideCap.position.set(-0.03, 0, 0);
    scopeGroup.add(scopeZoomTrim, scopeObjTrim, scopeRearLip, turretElevIndex, turretWindCap, turretSideCap);

    for (const rz of [-0.065, 0.055]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.0215, 0.0215, 0.019, 18), matteSteelMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0, rz);
      const ringBase = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.028, 0.021), matteSteelMat);
      ringBase.position.set(0, -0.018, rz);
      const clampBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.03, 10), stainlessMat);
      clampBolt.rotation.z = Math.PI / 2;
      clampBolt.position.set(0, -0.018, rz);
      scopeGroup.add(ring, ringBase, clampBolt);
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
  const gripCap = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.0192, 0.011, 16), rubberMat);
  gripCap.rotation.x = -0.42;
  gripCap.position.set(0, -0.095, 0.174);
  const gripCheckering = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0168, 0.0194, 0.062, 16),
    checkeringMat
  );
  gripCheckering.scale.set(0.91, 1, 1.18);
  gripCheckering.rotation.x = -0.42;
  gripCheckering.position.set(0, -0.058, 0.156);
  const gripBrassSpacer = new THREE.Mesh(new THREE.CylinderGeometry(0.0178, 0.0182, 0.003, 16), brassMat);
  gripBrassSpacer.rotation.x = -0.42;
  gripBrassSpacer.position.set(0, -0.09, 0.171);
  const rifleRecPad = buildRecoilPad(0.043, 0.114, 0.024, -0.058, 0.501);
  const forendCheckering = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0238, 0.0215, 0.16, 14, 1, false, -0.8, 1.6),
    checkeringMat
  );
  forendCheckering.rotation.x = Math.PI / 2;
  forendCheckering.position.set(0, -0.012, -0.24);
  const slingStudFront = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.0018, 8, 14), bluedSteelMat);
  slingStudFront.position.set(0, -0.031, -0.36);
  rifleGroup.add(pistolGripMesh, gripCap, gripCheckering, gripBrassSpacer, rifleRecPad, forendCheckering, slingStudFront);

  const trigGuard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0028, 10, 18, Math.PI * 1.1), bluedSteelMat);
  trigGuard.rotation.y = Math.PI / 2;
  trigGuard.rotation.z = Math.PI;
  trigGuard.position.set(0, -0.03, 0.092);
  const triggerBlade = buildCurvedTrigger(stainlessMat, 0.022);
  triggerBlade.position.set(0, -0.03, 0.096);
  rifleGroup.add(trigGuard, triggerBlade);

  const rifleReceiver = new THREE.Mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.215, 22), bluedSteelMat);
  rifleReceiver.rotation.x = Math.PI / 2;
  rifleReceiver.position.set(0, 0.021, -0.015);
  // Chamfered ejection port rim + dark recessed interior cavity framing the brass chamber hint
  const ejRimShape = new THREE.Shape();
  ejRimShape.moveTo(-0.04, -0.0085);
  ejRimShape.lineTo(0.04, -0.0085);
  ejRimShape.quadraticCurveTo(0.045, 0, 0.04, 0.0085);
  ejRimShape.lineTo(-0.04, 0.0085);
  ejRimShape.quadraticCurveTo(-0.045, 0, -0.04, -0.0085);
  const ejRimGeo = new THREE.ExtrudeGeometry(ejRimShape, {
    depth: 0.004,
    bevelEnabled: true,
    bevelThickness: 0.0012,
    bevelSize: 0.001,
    bevelSegments: 2,
  });
  ejRimGeo.center();
  ejRimGeo.rotateY(Math.PI / 2);
  const ejectionPort = new THREE.Mesh(ejRimGeo, matteSteelMat);
  ejectionPort.position.set(0.0175, 0.023, -0.022);
  const ejCavity = new THREE.Mesh(new THREE.PlaneGeometry(0.072, 0.012), darkBoreMat);
  ejCavity.rotation.y = Math.PI / 2;
  ejCavity.position.set(0.0208, 0.023, -0.022);
  rifleGroup.add(ejCavity);
  const chamberBrassHint = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.042, 12), brassMat);
  chamberBrassHint.rotation.x = Math.PI / 2;
  chamberBrassHint.position.set(0.013, 0.021, -0.022);
  const recoilLug = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 20), matteSteelMat);
  recoilLug.rotation.x = Math.PI / 2;
  recoilLug.position.set(0, 0.021, -0.126);

  const rifleBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0152, 0.0108, 0.64, 20), bluedSteelMat);
  rifleBarrel.rotation.x = Math.PI / 2;
  rifleBarrel.position.set(0, 0.022, -0.45);
  const rifleCrownBrake = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0112, 0),
        new THREE.Vector2(0.0132, 0.006),
        new THREE.Vector2(0.0132, 0.036),
        new THREE.Vector2(0.0118, 0.044),
        new THREE.Vector2(0.006, 0.044),
      ],
      20
    ),
    matteSteelMat
  );
  rifleCrownBrake.rotation.x = -Math.PI / 2;
  rifleCrownBrake.position.set(0, 0.022, -0.764);
  const rifleBore = new THREE.Mesh(new THREE.CircleGeometry(0.0044, 14), darkBoreMat);
  rifleBore.rotation.y = Math.PI;
  rifleBore.position.set(0, 0.022, -0.809);
  for (let p = 0; p < 2; p++) {
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.006, 0.008), darkBoreMat);
    port.position.set(0, 0.022, -0.778 - p * 0.014);
    rifleGroup.add(port);
  }
  for (let f = 0; f < 6; f++) {
    const ang = (f / 6) * Math.PI * 2;
    const flute = new THREE.Mesh(new THREE.BoxGeometry(0.0022, 0.0022, 0.44), matteSteelMat);
    flute.position.set(Math.cos(ang) * 0.0128, 0.022 + Math.sin(ang) * 0.0128, -0.44);
    rifleGroup.add(flute);
  }
  // Sloped tapered front backup iron sight ramp + brass bead
  const rampShape = new THREE.Shape();
  rampShape.moveTo(-0.014, -0.0045);
  rampShape.lineTo(0.014, -0.0045);
  rampShape.lineTo(0.009, 0.005);
  rampShape.lineTo(-0.006, 0.003);
  rampShape.closePath();
  const rampGeo = new THREE.ExtrudeGeometry(rampShape, {
    depth: 0.006,
    bevelEnabled: true,
    bevelThickness: 0.0008,
    bevelSize: 0.0006,
    bevelSegments: 2,
  });
  rampGeo.center();
  rampGeo.rotateY(Math.PI / 2);
  const rifleFrontRamp = new THREE.Mesh(rampGeo, bluedSteelMat);
  rifleFrontRamp.position.set(0, 0.034, -0.742);
  const rifleFrontBead = new THREE.Mesh(new THREE.SphereGeometry(0.0018, 10, 10), brassMat);
  rifleFrontBead.position.set(0, 0.039, -0.742);
  const rifleMuzzle = new THREE.Object3D();
  rifleMuzzle.position.set(0, 0.022, -0.81);
  rifleGroup.add(
    rifleReceiver,
    ejectionPort,
    chamberBrassHint,
    recoilLug,
    rifleBarrel,
    rifleCrownBrake,
    rifleBore,
    rifleFrontRamp,
    rifleFrontBead,
    rifleMuzzle
  );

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

  const scopeGroup = buildRifleOptic(0.0278, 0.275);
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

  // Beveled forged steel lever-action receiver profile
  const leverRecShape = new THREE.Shape();
  leverRecShape.moveTo(-0.088, -0.026);
  leverRecShape.lineTo(0.088, -0.026);
  leverRecShape.quadraticCurveTo(0.095, -0.012, 0.086, 0.016);
  leverRecShape.lineTo(0.056, 0.028);
  leverRecShape.lineTo(-0.082, 0.028);
  leverRecShape.quadraticCurveTo(-0.092, 0.018, -0.088, -0.026);
  const leverRecGeo = new THREE.ExtrudeGeometry(leverRecShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 3,
  });
  leverRecGeo.center();
  leverRecGeo.rotateY(Math.PI / 2);
  const leverReceiver = new THREE.Mesh(leverRecGeo, bluedSteelMat);
  leverReceiver.position.set(0, 0.014, -0.01);
  const leverLoadingGate = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.005, 12), brassMat);
  leverLoadingGate.rotation.z = Math.PI / 2;
  leverLoadingGate.scale.set(1, 0.55, 1.45);
  leverLoadingGate.position.set(0.02, 0.012, 0.005);
  const leverSaddleRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0022, 8, 18), brassMat);
  leverSaddleRing.rotation.y = Math.PI / 2;
  leverSaddleRing.position.set(-0.022, 0.006, 0.045);
  const leverRecPad = buildRecoilPad(0.041, 0.106, 0.02, -0.061, 0.47);
  leverRifleGroup.add(leverRecPad);
  for (const [sx, sy, sz] of [
    [0.0205, -0.004, -0.038],
    [0.0205, -0.008, 0.048],
    [-0.0205, -0.004, -0.038],
    [-0.0205, 0.008, -0.01],
  ]) {
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.003, 10), brassMat);
    screw.rotation.z = Math.PI / 2;
    screw.position.set(sx, sy, sz);
    leverRifleGroup.add(screw);
  }

  // Heavy Octagonal Barrel + Full-Length Under-Tube Magazine + Front Hooded Brass Bead
  const leverBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0138, 0.0122, 0.56, 8), bluedSteelMat);
  leverBarrel.rotation.x = Math.PI / 2;
  leverBarrel.position.set(0, 0.024, -0.38);
  const leverFrontHood = new THREE.Mesh(new THREE.TorusGeometry(0.0085, 0.0014, 8, 16, Math.PI * 1.15), matteSteelMat);
  leverFrontHood.rotation.z = -0.22;
  leverFrontHood.position.set(0, 0.041, -0.635);
  const leverFrontPost = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 10, 10), brassMat);
  leverFrontPost.position.set(0, 0.042, -0.635);
  const leverMagTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0102, 0.0102, 0.53, 16), matteSteelMat);
  leverMagTube.rotation.x = Math.PI / 2;
  leverMagTube.position.set(0, -0.003, -0.365);
  const leverMagPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.0108, 0.0108, 0.018, 14), brassMat);
  leverMagPlug.rotation.x = Math.PI / 2;
  leverMagPlug.position.set(0, -0.003, -0.635);
  const leverBore = new THREE.Mesh(new THREE.CircleGeometry(0.0058, 14), darkBoreMat);
  leverBore.rotation.y = Math.PI;
  leverBore.position.set(0, 0.024, -0.661);
  const leverHammer = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.026, 10), stainlessMat);
  leverHammer.position.set(0, 0.038, 0.084);
  leverHammer.rotation.x = -0.42;
  const leverHammerSpur = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.012, 10), stainlessMat);
  leverHammerSpur.rotation.z = Math.PI / 2;
  leverHammerSpur.position.set(0, 0.048, 0.095);
  leverRifleGroup.add(leverFrontHood, leverFrontPost, leverHammerSpur);

  const leverScopeGroup = buildRifleOptic(0.022, 0.23);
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
  const mag338Pad = buildRecoilPad(0.044, 0.118, 0.026, -0.058, 0.52);
  // Subtle anodized cheek-riser locking bolts on the precision buttstock
  for (const cz of [0.355, 0.42]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.048, 12), stainlessMat);
    knob.rotation.z = Math.PI / 2;
    knob.position.set(0, -0.012, cz);
    magnum338Group.add(knob);
  }
  // Chamfered billet receiver + top Picatinny rail
  const magRecShape = new THREE.Shape();
  magRecShape.moveTo(-0.02, -0.022);
  magRecShape.lineTo(0.02, -0.022);
  magRecShape.lineTo(0.022, 0.014);
  magRecShape.lineTo(0.012, 0.025);
  magRecShape.lineTo(-0.012, 0.025);
  magRecShape.lineTo(-0.022, 0.014);
  magRecShape.closePath();
  const magRecGeo = new THREE.ExtrudeGeometry(magRecShape, {
    depth: 0.228,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  magRecGeo.center();
  const mag338Receiver = new THREE.Mesh(magRecGeo, matteSteelMat);
  mag338Receiver.position.set(0, 0.022, -0.015);
  const mag338Rail = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.007, 0.21), bluedSteelMat);
  mag338Rail.position.set(0, 0.048, -0.015);
  magnum338Group.add(mag338Rail);
  for (let ri = -0.102; ri <= 0.08; ri += 0.016) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.004, 0.007), matteSteelMat);
    slot.position.set(0, 0.052, ri);
    magnum338Group.add(slot);
  }
  const mag338Barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0178, 0.0138, 0.72, 22), stainlessMat);
  mag338Barrel.rotation.x = Math.PI / 2;
  mag338Barrel.position.set(0, 0.023, -0.48);
  // Fluted heavy match barrel ribs
  for (let f = 0; f < 6; f++) {
    const ang = (f / 6) * Math.PI * 2;
    const fl = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.0026, 0.56), matteSteelMat);
    fl.position.set(Math.cos(ang) * 0.0154, 0.023 + Math.sin(ang) * 0.0154, -0.47);
    magnum338Group.add(fl);
  }
  // 3-Chamber Slotted Tactical Muzzle Brake with beveled baffles
  const brakeShape = new THREE.Shape();
  brakeShape.moveTo(-0.017, -0.012);
  brakeShape.lineTo(0.017, -0.012);
  brakeShape.lineTo(0.019, 0);
  brakeShape.lineTo(0.017, 0.012);
  brakeShape.lineTo(-0.017, 0.012);
  brakeShape.lineTo(-0.019, 0);
  brakeShape.closePath();
  const brakeGeo = new THREE.ExtrudeGeometry(brakeShape, {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0018,
    bevelSegments: 2,
  });
  brakeGeo.center();
  const mag338Brake = new THREE.Mesh(brakeGeo, matteSteelMat);
  mag338Brake.position.set(0, 0.023, -0.87);
  for (let b = 0; b < 3; b++) {
    const baffle = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.009, 0.012), darkBoreMat);
    baffle.position.set(0, 0.023, -0.85 - b * 0.02);
    magnum338Group.add(baffle);
  }
  const mag338Bore = new THREE.Mesh(new THREE.CircleGeometry(0.0052, 14), darkBoreMat);
  mag338Bore.rotation.y = Math.PI;
  mag338Bore.position.set(0, 0.023, -0.909);
  // Sculpted steel magazine with rubber floorplate bumper
  const mag338BoxMag = new THREE.Group();
  mag338BoxMag.position.set(0, -0.052, -0.025);
  const mBody = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.074, 0.088), matteSteelMat);
  const mBase = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.012, 0.095), rubberMat);
  mBase.position.y = -0.04;
  mag338BoxMag.add(mBody, mBase);
  const mag338Scope = buildRifleOptic(0.031, 0.305);
  mag338Scope.position.set(0, 0.075, -0.038);
  const mag338BoltPivot = new THREE.Group();
  mag338BoltPivot.position.set(0.005, 0.025, 0.025);
  const mag338BoltBody = boltBody.clone();
  const mag338BoltArm = boltHandleArm.clone();
  const mag338BoltKnob = buildKnurledRing(0.0122, 0.026, rubberMat, 14);
  mag338BoltKnob.rotation.x = Math.PI / 2;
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
  const sgButtPlate = buildRecoilPad(0.041, 0.106, 0.018, -0.065, 0.478);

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
  const sgTrig1 = buildCurvedTrigger(brassMat, 0.02);
  sgTrig1.position.set(0, -0.026, 0.062);
  const sgTrig2 = buildCurvedTrigger(brassMat, 0.02);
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

  const sgBreechShape = new THREE.Shape();
  sgBreechShape.moveTo(-0.023, -0.014);
  sgBreechShape.lineTo(0.023, -0.014);
  sgBreechShape.quadraticCurveTo(0.026, 0.006, 0.02, 0.0155);
  sgBreechShape.lineTo(-0.02, 0.0155);
  sgBreechShape.quadraticCurveTo(-0.026, 0.006, -0.023, -0.014);
  const sgBreechGeo = new THREE.ExtrudeGeometry(sgBreechShape, {
    depth: 0.058,
    bevelEnabled: true,
    bevelThickness: 0.0024,
    bevelSize: 0.0018,
    bevelSegments: 2,
  });
  sgBreechGeo.center();
  const sgBreechBlock = new THREE.Mesh(sgBreechGeo, bluedSteelMat);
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
  const pumpButt = buildRecoilPad(0.042, 0.106, 0.02, -0.065, 0.478);
  // Rounded beveled shotgun receiver
  const pumpRecShape = new THREE.Shape();
  pumpRecShape.moveTo(-0.021, -0.026);
  pumpRecShape.lineTo(0.021, -0.026);
  pumpRecShape.lineTo(0.022, 0.015);
  pumpRecShape.quadraticCurveTo(0.018, 0.03, 0, 0.032);
  pumpRecShape.quadraticCurveTo(-0.018, 0.03, -0.022, 0.015);
  pumpRecShape.closePath();
  const pumpRecGeo = new THREE.ExtrudeGeometry(pumpRecShape, {
    depth: 0.19,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.0025,
    bevelSegments: 3,
  });
  pumpRecGeo.center();
  const pumpReceiver = new THREE.Mesh(pumpRecGeo, matteSteelMat);
  pumpReceiver.position.set(0, 0.012, 0.01);
  const pumpEjectBolt = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.074), stainlessMat);
  pumpEjectBolt.position.set(0.022, 0.022, 0.015);
  const pumpBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0158, 0.0138, 0.68, 22), bluedSteelMat);
  pumpBarrel.rotation.x = Math.PI / 2;
  pumpBarrel.position.set(0, 0.026, -0.41);
  const pumpChokeCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.0168, 0.0155, 0.034, 20), brassMat);
  pumpChokeCollar.rotation.x = Math.PI / 2;
  pumpChokeCollar.position.set(0, 0.026, -0.735);
  const pumpMagTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0132, 0.0132, 0.54, 18), matteSteelMat);
  pumpMagTube.rotation.x = Math.PI / 2;
  pumpMagTube.position.set(0, -0.004, -0.34);
  const pumpTubeCap = buildKnurledRing(0.0146, 0.026, rubberMat, 16);
  pumpTubeCap.position.set(0, -0.004, -0.615);
  const pumpBarrelClamp = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.056, 0.024), matteSteelMat);
  pumpBarrelClamp.position.set(0, 0.011, -0.57);
  const pumpBore = new THREE.Mesh(new THREE.CircleGeometry(0.0096, 16), darkBoreMat);
  pumpBore.rotation.y = Math.PI;
  pumpBore.position.set(0, 0.026, -0.753);

  // Vented top barrel rib with 8 raised cooling posts
  const pumpRib = new THREE.Mesh(new THREE.BoxGeometry(0.0095, 0.004, 0.65), matteSteelMat);
  pumpRib.position.set(0, 0.044, -0.405);
  for (let vp = 0; vp < 8; vp++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.008, 0.012), matteSteelMat);
    post.position.set(0, 0.039, -0.12 - vp * 0.082);
    pumpShotgunGroup.add(post);
  }
  pumpShotgunGroup.add(pumpChokeCollar, pumpBarrelClamp);
  // Ghost-ring rear sight with protective ears + front hi-viz fiber bead
  const pumpGhostRing = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0018, 8, 18), matteSteelMat);
  pumpGhostRing.position.set(0, 0.047, -0.045);
  const pumpFrontBead = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 12, 12), fiberOpticFrontMat);
  pumpFrontBead.position.set(0, 0.048, -0.725);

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

  // ================= 2C. APEX 70LB CNC SKELETONIZED COMPOUND BOW =================
  const bowGroup = new THREE.Group();
  const bowAnodizedBronze = new THREE.MeshPhysicalMaterial({
    color: 0xa67c3c,
    bumpMap: matteMicroMaps.bump,
    bumpScale: 0.0009,
    roughnessMap: matteMicroMaps.rough,
    roughness: 0.28,
    metalness: 0.9,
    clearcoat: 0.22,
    clearcoatRoughness: 0.24,
  });
  const bowCarbonMat = new THREE.MeshPhysicalMaterial({
    map: carbonMaps.color,
    bumpMap: carbonMaps.bump,
    bumpScale: 0.0022,
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.28,
    clearcoat: 0.45,
    clearcoatRoughness: 0.24,
  });
  const bowCableMat = new THREE.MeshStandardMaterial({
    color: 0x262b2e,
    bumpMap: bluedMicroMaps.bump,
    bumpScale: 0.0012,
    roughness: 0.46,
    metalness: 0.58,
  });
  const bowServingMat = new THREE.MeshStandardMaterial({
    color: 0xeb5e28,
    bumpMap: rubberMaps.bump,
    bumpScale: 0.002,
    roughness: 0.62,
    metalness: 0.0,
  });
  const bowRedFiberMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

  // Sculpted CNC-machined reflex aluminum riser with skeletonized truss cutouts
  const riserShape = new THREE.Shape();
  riserShape.moveTo(0.024, -0.26);
  riserShape.quadraticCurveTo(0.012, -0.18, -0.008, -0.11);
  riserShape.quadraticCurveTo(-0.028, -0.06, -0.016, -0.02);
  riserShape.quadraticCurveTo(-0.004, 0.012, -0.018, 0.048);
  riserShape.quadraticCurveTo(-0.03, 0.1, -0.008, 0.16);
  riserShape.quadraticCurveTo(0.012, 0.21, 0.024, 0.26);
  riserShape.lineTo(0.058, 0.246);
  riserShape.quadraticCurveTo(0.038, 0.16, 0.032, 0.075);
  riserShape.lineTo(0.034, -0.06);
  riserShape.quadraticCurveTo(0.04, -0.16, 0.058, -0.246);
  riserShape.closePath();

  // Skeletonized truss lightening cutouts
  const addRiserCutout = (y1: number, y2: number, xL: number, xR: number) => {
    const hole = new THREE.Path();
    hole.moveTo(xL, y1);
    hole.lineTo(xR, y1 + 0.008);
    hole.lineTo(xR - 0.004, y2 - 0.008);
    hole.lineTo(xL, y2);
    hole.closePath();
    riserShape.holes.push(hole);
  };
  addRiserCutout(0.115, 0.19, 0.012, 0.032);
  addRiserCutout(0.042, 0.098, 0.002, 0.025);
  addRiserCutout(-0.145, -0.072, 0.004, 0.027);
  addRiserCutout(-0.222, -0.162, 0.014, 0.035);

  const riserGeo = new THREE.ExtrudeGeometry(riserShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.0032,
    bevelSize: 0.0024,
    bevelSegments: 3,
    curveSegments: 16,
  });
  riserGeo.translate(0, 0, -0.013);
  // Map shape X -> world Z (forward/back), depth Z -> world X (left/right width)
  riserGeo.rotateY(-Math.PI / 2);
  const bowRiser = new THREE.Mesh(riserGeo, camoMat);
  bowRiser.position.set(0, 0, -0.012);

  // Contoured ergonomic walnut/rubber side grip panels + wrist sling
  const gripCore = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.0185, 0.115, 16), rubberMat);
  gripCore.scale.set(0.88, 1, 1.38);
  gripCore.rotation.x = 0.18;
  gripCore.position.set(0, -0.035, 0.006);
  const wristSling = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0042, 8, 22, Math.PI * 1.15), bowServingMat);
  wristSling.rotation.set(Math.PI / 2 - 0.18, 0.1, Math.PI * 0.9);
  wristSling.position.set(0.005, -0.078, 0.018);

  // Dual machined aluminum limb pockets + hex bolts
  const buildLimbPocket = (sign: 1 | -1) => {
    const g = new THREE.Group();
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.036, 0.056), bowAnodizedBronze);
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.05, 6), matteSteelMat);
    bolt.rotation.x = 0.45 * sign;
    bolt.position.set(0, 0.004 * sign, -0.012);
    g.add(block, bolt);
    g.position.set(0, 0.252 * sign, 0.022);
    g.rotation.x = -0.32 * sign;
    return g;
  };
  const bowPocketTop = buildLimbPocket(1);
  const bowPocketBot = buildLimbPocket(-1);

  // Curved split quad carbon limbs (2 parallel sculpted blades per end)
  const buildSplitQuadLimbs = (sign: 1 | -1) => {
    const lg = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.245 * sign, 0.015),
      new THREE.Vector3(0, 0.305 * sign, 0.052),
      new THREE.Vector3(0, 0.358 * sign, 0.088),
      new THREE.Vector3(0, 0.398 * sign, 0.112),
    ]);
    const bladeGeo = new THREE.TubeGeometry(curve, 16, 0.0068, 8, false);
    bladeGeo.scale(0.95, 1, 1.32);
    for (const sx of [-0.0155, 0.0155]) {
      const blade = new THREE.Mesh(bladeGeo, bowCarbonMat);
      blade.position.x = sx;
      lg.add(blade);
    }
    const accentStripe = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.008, 0.018), bowAnodizedBronze);
    accentStripe.position.set(0, 0.328 * sign, 0.072);
    accentStripe.rotation.x = 0.58 * sign;
    lg.add(accentStripe);
    return lg;
  };
  const bowLimbTop = buildSplitQuadLimbs(1);
  const bowLimbBot = buildSplitQuadLimbs(-1);

  // Spoked CNC-machined eccentric binary cam wheels (rotate dynamically during draw!)
  const buildEccentricCam = (sign: 1 | -1) => {
    const cg = new THREE.Group();
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0055, 10, 28), bowAnodizedBronze);
    outerRim.rotation.y = Math.PI / 2;
    outerRim.scale.set(1.22, 0.94, 1);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 14), matteSteelMat);
    hub.rotation.z = Math.PI / 2;
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.048, 10), stainlessMat);
    axle.rotation.z = Math.PI / 2;
    const innerTrack = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0038, 8, 20), bowCarbonMat);
    innerTrack.rotation.y = Math.PI / 2;
    innerTrack.position.y = -0.006 * sign;
    cg.add(outerRim, hub, axle, innerTrack);
    for (let s = 0; s < 5; s++) {
      const sa = (s / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.032, 0.0045), bowAnodizedBronze);
      spoke.position.set(0, Math.sin(sa) * 0.017, Math.cos(sa) * 0.02);
      spoke.rotation.x = -sa;
      cg.add(spoke);
    }
    cg.position.set(0, 0.398 * sign, 0.112);
    return cg;
  };
  const bowCamTop = buildEccentricCam(1);
  const bowCamBot = buildEccentricCam(-1);

  // Cable guard rod & roller slide + dual buss cables
  const cableGuardRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.135, 10), bowCarbonMat);
  cableGuardRod.rotation.x = Math.PI / 2;
  cableGuardRod.position.set(0.018, -0.01, 0.048);
  const rollerSlide = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.018), bowAnodizedBronze);
  rollerSlide.position.set(0.02, -0.01, 0.095);

  const bussCableA = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.42, 6), bowCableMat);
  bussCableA.position.set(0.018, 0.195, 0.104);
  bussCableA.rotation.x = 0.03;
  const bussCableB = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.42, 6), bowCableMat);
  bussCableB.position.set(0.018, -0.195, 0.104);
  bussCableB.rotation.x = -0.03;

  // Dynamic bowstring halves + D-loop + peep sight (re-aimed every frame to arrow nock!)
  const bowStringTop = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 1, 8), bowStringMat);
  const bowStringBot = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 1, 8), bowStringMat);
  const bowDLoop = new THREE.Mesh(new THREE.TorusGeometry(0.0085, 0.0014, 6, 12), bowServingMat);
  bowDLoop.rotation.y = Math.PI / 2;
  const bowPeepSight = new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0018, 8, 16), matteSteelMat);

  // Harmonic forward carbon stabilizer with rubber vibration damper + counterweight cap
  const stabilizer = new THREE.Group();
  stabilizer.position.set(0, -0.125, -0.048);
  const stabRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.009, 0.24, 14), bowCarbonMat);
  stabRod.rotation.x = Math.PI / 2;
  stabRod.position.z = -0.11;
  const stabDamper = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.032, 16), rubberMat);
  stabDamper.rotation.x = Math.PI / 2;
  stabDamper.position.z = -0.23;
  const stabWeight = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.022, 16), bowAnodizedBronze);
  stabWeight.rotation.x = Math.PI / 2;
  stabWeight.position.z = -0.255;
  stabilizer.add(stabRod, stabDamper, stabWeight);

  // 3-Pin Hooded Fiber-Optic Hunting Sight with bubble level & dovetail bracket
  const bowSightArm = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.011, 0.095), matteSteelMat);
  bowSightArm.position.set(-0.024, 0.072, -0.068);
  const bowSightHood = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.028, 24, 1, true), matteSteelMat);
  bowSightHood.rotation.x = Math.PI / 2;
  bowSightHood.position.set(-0.044, 0.072, -0.115);
  const bowSightRing = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0028, 10, 26), bowServingMat);
  bowSightRing.position.set(-0.044, 0.072, -0.102);
  const levelBubble = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.018, 10), greenFiberMat);
  levelBubble.rotation.z = Math.PI / 2;
  levelBubble.position.set(-0.044, 0.052, -0.102);
  const pinGreen = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 10, 10), greenFiberMat);
  pinGreen.position.set(-0.044, 0.08, -0.112);
  const pinAmber = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 10, 10), fiberOpticFrontMat);
  pinAmber.position.set(-0.044, 0.072, -0.112);
  const pinRed = new THREE.Mesh(new THREE.SphereGeometry(0.002, 10, 10), bowRedFiberMat);
  pinRed.position.set(-0.044, 0.064, -0.112);
  const pinStem = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.028, 0.003), matteSteelMat);
  pinStem.position.set(-0.044, 0.072, -0.112);

  // Full-capture whisker biscuit arrow rest
  const bowArrowRest = new THREE.Group();
  bowArrowRest.position.set(-0.028, 0.026, -0.024);
  const restRing = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0035, 10, 22), matteSteelMat);
  const restBrush = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0045, 6, 16), rubberMat);
  const restMount = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.009, 0.016), bowAnodizedBronze);
  restMount.position.x = 0.018;
  bowArrowRest.add(restRing, restBrush, restMount);

  // Side-mounted 3-arrow hunting quiver with spare broadheads
  const quiverGroup = new THREE.Group();
  quiverGroup.position.set(0.056, -0.02, -0.045);
  quiverGroup.rotation.z = 0.08;
  const quiverHood = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.072, 14), camoMat);
  quiverHood.scale.set(0.75, 1, 1.35);
  quiverHood.position.y = 0.145;
  const quiverArm = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.012, 0.02), matteSteelMat);
  quiverArm.position.set(-0.024, 0.04, 0);
  quiverGroup.add(quiverHood, quiverArm);
  for (let qa = -1; qa <= 1; qa++) {
    const qShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.44, 8), bowCarbonMat);
    qShaft.position.set(0.004, -0.06, qa * 0.016);
    const qFletch = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.038, 0.016), qa === 0 ? bowServingMat : greenFiberMat);
    qFletch.position.set(0.004, -0.22, qa * 0.016);
    quiverGroup.add(qShaft, qFletch);
  }

  // Hero Nocked Carbon Arrow with 3 helical vanes + 3-blade mechanical broadhead
  const bowArrow = new THREE.Group();
  bowArrow.position.set(-0.028, 0.026, -0.16);
  const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.64, 12), bowCarbonMat);
  arrowShaft.rotation.x = Math.PI / 2;
  const arrowNock = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0032, 0.022, 10), bowServingMat);
  arrowNock.rotation.x = Math.PI / 2;
  arrowNock.position.z = 0.32;
  const arrowInsert = new THREE.Mesh(new THREE.CylinderGeometry(0.0044, 0.0036, 0.026, 12), bowAnodizedBronze);
  arrowInsert.rotation.x = Math.PI / 2;
  arrowInsert.position.z = -0.312;
  const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.0075, 0.044, 6), stainlessMat);
  arrowHead.rotation.x = -Math.PI / 2;
  arrowHead.position.z = -0.342;
  bowArrow.add(arrowShaft, arrowNock, arrowInsert, arrowHead);
  for (let bi = 0; bi < 3; bi++) {
    const ba = (bi / 3) * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.018, 0.032), stainlessMat);
    blade.position.set(Math.sin(ba) * 0.0085, Math.cos(ba) * 0.0085, -0.332);
    blade.rotation.z = -ba;
    bowArrow.add(blade);
    const vane = new THREE.Mesh(
      new THREE.BoxGeometry(0.0015, 0.016, 0.048),
      bi === 0 ? bowServingMat : greenFiberMat
    );
    vane.position.set(Math.sin(ba) * 0.0095, Math.cos(ba) * 0.0095, 0.258);
    vane.rotation.z = -ba;
    vane.rotation.x = 0.04;
    bowArrow.add(vane);
  }

  const bowMuzzle = new THREE.Object3D();
  bowMuzzle.position.set(-0.028, 0.026, -0.52);

  const bowLeftArmHandle = buildArm(false, 'pistol');
  const bowLeftArm = bowLeftArmHandle.arm;
  bowLeftArm.position.set(0.018, -0.038, 0.014);
  bowLeftArm.rotation.set(0, 0.14, 0.05);

  const bowRightRestPos = new THREE.Vector3(-0.02, 0.024, 0.15);
  const bowRightArmHandle = buildArm(true, 'pistol');
  const bowRightArm = bowRightArmHandle.arm;
  bowRightArm.position.copy(bowRightRestPos);
  bowRightArm.rotation.set(-0.2, 0.35, -0.9);

  // Reusable vectors for zero-GC per-frame dynamic bowstring alignment
  const _bowTopAnchor = new THREE.Vector3(0, 0.398, 0.142);
  const _bowBotAnchor = new THREE.Vector3(0, -0.398, 0.142);
  const _bowNockPos = new THREE.Vector3(0, 0.026, 0.152);
  const _bowSegDir = new THREE.Vector3();
  const _bowUp = new THREE.Vector3(0, 1, 0);

  bowGroup.add(
    bowRiser,
    gripCore,
    wristSling,
    bowPocketTop,
    bowPocketBot,
    bowLimbTop,
    bowLimbBot,
    bowCamTop,
    bowCamBot,
    cableGuardRod,
    rollerSlide,
    bussCableA,
    bussCableB,
    bowStringTop,
    bowStringBot,
    bowDLoop,
    bowPeepSight,
    stabilizer,
    bowSightArm,
    bowSightHood,
    bowSightRing,
    levelBubble,
    pinGreen,
    pinAmber,
    pinRed,
    pinStem,
    bowArrowRest,
    quiverGroup,
    bowArrow,
    bowMuzzle,
    bowLeftArm,
    bowRightArm
  );
  root.add(bowGroup);

  // ================= SHARED HELPER: ROUNDED RECT EXTRUSION =================
  const makeRoundedRectShape = (w: number, h: number, r: number) => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const rad = Math.min(r, hw * 0.9, hh * 0.9);
    const sh = new THREE.Shape();
    sh.moveTo(-hw + rad, -hh);
    sh.lineTo(hw - rad, -hh);
    sh.quadraticCurveTo(hw, -hh, hw, -hh + rad);
    sh.lineTo(hw, hh - rad);
    sh.quadraticCurveTo(hw, hh, hw - rad, hh);
    sh.lineTo(-hw + rad, hh);
    sh.quadraticCurveTo(-hw, hh, -hw, hh - rad);
    sh.lineTo(-hw, -hh + rad);
    sh.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
    return sh;
  };

  // Procedural topographic GPS map texture for the smartphone screen
  const makePhoneMapTexture = () => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const bg = ctx.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0, '#16241b');
    bg.addColorStop(0.55, '#1e3024');
    bg.addColorStop(1, '#121c16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 512);

    // Subtle elevation contour lines
    ctx.strokeStyle = 'rgba(138, 179, 134, 0.22)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      const baseY = 65 + i * 26;
      ctx.moveTo(-10, baseY);
      ctx.bezierCurveTo(65, baseY - 22 + (i % 3) * 14, 175, baseY + 26 - (i % 2) * 18, 266, baseY - 8);
      ctx.stroke();
    }
    // River ribbon
    ctx.strokeStyle = 'rgba(72, 168, 206, 0.68)';
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-12, 345);
    ctx.bezierCurveTo(85, 315, 138, 235, 268, 210);
    ctx.stroke();
    // Dashed hiking trail + waypoint pin
    ctx.strokeStyle = 'rgba(235, 185, 86, 0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(42, 420);
    ctx.quadraticCurveTo(118, 320, 152, 180);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(152, 180, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Player heading cone & dot
    ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
    ctx.beginPath();
    ctx.moveTo(122, 290);
    ctx.arc(122, 290, 56, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(122, 290, 7, 0, Math.PI * 2);
    ctx.fill();
    // Top status bar + bottom nav pills
    ctx.fillStyle = 'rgba(8, 13, 10, 0.8)';
    ctx.fillRect(0, 0, 256, 34);
    ctx.fillRect(0, 468, 256, 44);
    ctx.fillStyle = '#d1fae5';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('09:46', 16, 22);
    ctx.fillText('GPS', 194, 22);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(228, 12, 14, 10);
    // Clean bottom compass/map icons
    ctx.fillStyle = 'rgba(134, 239, 172, 0.72)';
    ctx.beginPath(); ctx.arc(64, 490, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.beginPath(); ctx.arc(128, 490, 9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(192, 490, 9, 0, Math.PI * 2); ctx.fill();
    // Corner compass rose
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(216, 78, 20, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#f87171';
    ctx.beginPath(); ctx.moveTo(216, 62); ctx.lineTo(222, 78); ctx.lineTo(210, 78); ctx.closePath(); ctx.fill();
    return finalizeTex(c, true, 1, 1);
  };

  // Procedural DSLR rear viewfinder LCD screen
  const makeCameraLcdTexture = () => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 172;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 172);
    g.addColorStop(0, '#1e3440');
    g.addColorStop(0.5, '#3b5742');
    g.addColorStop(1, '#1a271d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 172);
    // Subtle pine ridge silhouette
    ctx.fillStyle = 'rgba(15, 24, 18, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, 118);
    ctx.lineTo(42, 82);
    ctx.lineTo(86, 108);
    ctx.lineTo(148, 72);
    ctx.lineTo(202, 100);
    ctx.lineTo(256, 86);
    ctx.lineTo(256, 172);
    ctx.lineTo(0, 172);
    ctx.closePath();
    ctx.fill();
    // Crisp rule-of-thirds & center AF focus box
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(86, 0, 84, 172);
    ctx.strokeRect(0, 58, 256, 56);
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 2;
    ctx.strokeRect(108, 68, 40, 36);
    // Exposure metadata bar
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(0, 142, 256, 30);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px monospace';
    ctx.fillText('1/500  f/4.0  ISO200', 14, 162);
    return finalizeTex(c, true, 1, 1);
  };

  // Procedural wrap-around label for the field scent-cover spray bottle
  const makeSprayLabelTexture = () => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#253322';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#d4d9cc';
    ctx.fillRect(0, 18, 256, 92);
    ctx.fillStyle = '#1f2e1d';
    ctx.fillRect(0, 24, 256, 12);
    ctx.fillRect(0, 92, 256, 12);
    ctx.fillStyle = '#2c4228';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SCENT SHIELD', 128, 63);
    ctx.fillStyle = '#5f7254';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('FIELD NEUTRALIZER', 128, 81);
    return finalizeTex(c, true, 1, 1);
  };

  const phoneScreenTex = makePhoneMapTexture();
  const cameraLcdTex = makeCameraLcdTexture();
  const sprayLabelTex = makeSprayLabelTexture();

  // ================= 3. FIELD BINOCULARS (PRO 10x42 ROOF-PRISM, ZERO FLOATING PARTS) =================
  const binoGroup = new THREE.Group();
  // Lathe along +Y; rotateX(-Math.PI/2) maps +Y -> -Z (forward objective), -Y -> +Z (eyepiece toward player)
  const binoBarrelPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0178, -0.072), // rear eye end -> z = +0.072
    new THREE.Vector2(0.0206, -0.068), // eyepiece collar -> z = +0.068
    new THREE.Vector2(0.0218, -0.052), // eyepiece neck -> z = +0.052
    new THREE.Vector2(0.0238, -0.028), // prism body -> z = +0.028
    new THREE.Vector2(0.0222, -0.002), // ergonomic grip waist -> z = +0.002
    new THREE.Vector2(0.0246, 0.024),  // mid taper -> z = -0.024
    new THREE.Vector2(0.0272, 0.056),  // objective swell -> z = -0.056
    new THREE.Vector2(0.0290, 0.088),  // front armor flare -> z = -0.088
    new THREE.Vector2(0.0294, 0.098),  // front outer rim -> z = -0.098
    new THREE.Vector2(0.0256, 0.098),  // recessed front lip face
    new THREE.Vector2(0.0252, 0.084),  // inner lens seat -> z = -0.084
  ];
  const binoBarrelGeo = new THREE.LatheGeometry(binoBarrelPts, 24);
  binoBarrelGeo.rotateX(-Math.PI / 2);

  // Eyecup rotates +Math.PI/2 so +Y extends backward toward +Z (overlapping into barrel neck at z=+0.068)
  const binoEyecupPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0208, 0.0),
    new THREE.Vector2(0.0212, 0.012),
    new THREE.Vector2(0.0200, 0.026),
    new THREE.Vector2(0.0160, 0.026),
    new THREE.Vector2(0.0154, 0.008),
  ];
  const binoEyecupGeo = new THREE.LatheGeometry(binoEyecupPts, 20);
  binoEyecupGeo.rotateX(Math.PI / 2);

  const binoSleeveGeo = new THREE.CylinderGeometry(0.0258, 0.0236, 0.068, 22);
  binoSleeveGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1] as const) {
    const unit = new THREE.Group();
    unit.position.set(side * 0.038, 0, 0);

    const barrel = new THREE.Mesh(binoBarrelGeo, rubberMat);

    // Snug olive-slate grip sleeve wrapping exact taper from z=-0.042 to z=+0.026
    const armorSleeve = new THREE.Mesh(binoSleeveGeo, syntheticMat);
    armorSleeve.position.z = -0.008;

    // Front objective silver trim collar, dark baffle, deeply seated coated glass & front rubber bumper
    const frontCollar = new THREE.Mesh(new THREE.TorusGeometry(0.0291, 0.0014, 8, 24), stainlessMat);
    frontCollar.position.z = -0.089;
    const frontBaffle = new THREE.Mesh(new THREE.CylinderGeometry(0.0253, 0.0253, 0.014, 22, 1, true), darkBoreMat);
    frontBaffle.rotation.x = Math.PI / 2;
    frontBaffle.position.z = -0.091;
    const objGlass = new THREE.Mesh(new THREE.CircleGeometry(0.025, 22), lensMat);
    objGlass.rotation.y = Math.PI;
    objGlass.position.z = -0.085;
    const objLip = new THREE.Mesh(new THREE.TorusGeometry(0.0276, 0.0021, 10, 24), rubberMat);
    objLip.position.z = -0.0975;

    // Rear twist-up eyecup seated 4mm inside barrel eye neck, silver collar & recessed ocular glass
    const eyecup = new THREE.Mesh(binoEyecupGeo, rubberMat);
    eyecup.position.z = 0.066;
    const rearGlass = new THREE.Mesh(new THREE.CircleGeometry(0.0156, 18), lensMat);
    rearGlass.position.z = 0.075;
    const rearAccent = new THREE.Mesh(new THREE.TorusGeometry(0.0211, 0.0012, 8, 20), stainlessMat);
    rearAccent.position.z = 0.066;
    if (side === 1) {
      const diopter = buildKnurledRing(0.0222, 0.011, matteSteelMat, 18);
      diopter.position.z = 0.056;
      unit.add(diopter);
    }

    // Neck-strap silver lug anchored directly into outer prism wall
    const lug = new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0016, 8, 14), stainlessMat);
    lug.rotation.y = Math.PI / 2;
    lug.position.set(side * 0.0232, 0.002, 0.028);

    // Tactile grip ribs seated directly along the objective taper
    const ribRadii: [number, number][] = [
      [-0.028, 0.0249],
      [-0.040, 0.0259],
      [-0.052, 0.0269],
      [-0.064, 0.0278],
    ];
    for (const [rz, rr] of ribRadii) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.0011, 6, 22), matteSteelMat);
      rib.position.z = rz;
      unit.add(rib);
    }

    unit.add(barrel, armorSleeve, frontCollar, frontBaffle, objGlass, objLip, eyecup, rearGlass, rearAccent, lug);
    binoGroup.add(unit);
  }

  // Solid dual open-hinge bridges spanning deeply into BOTH barrels (no air gaps)
  const bridgeShape = makeRoundedRectShape(0.076, 0.016, 0.006);
  const bridgeGeo = new THREE.ExtrudeGeometry(bridgeShape, {
    depth: 0.020,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0014,
    bevelSegments: 2,
  });
  bridgeGeo.center();
  const binoBridgeRear = new THREE.Mesh(bridgeGeo, matteSteelMat);
  binoBridgeRear.position.set(0, 0.002, 0.026);
  const binoBridgeFront = new THREE.Mesh(bridgeGeo, matteSteelMat);
  binoBridgeFront.position.set(0, 0.002, -0.048);

  // Continuous center hinge axle passing directly through BOTH bridges + concentric focus wheel
  const axleY = 0.008;
  const binoCenterAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0082, 0.092, 16), bluedSteelMat);
  binoCenterAxle.rotation.x = Math.PI / 2;
  binoCenterAxle.position.set(0, axleY, -0.011);
  const binoFocusWheel = buildKnurledRing(0.0138, 0.032, rubberMat, 20);
  binoFocusWheel.position.set(0, axleY, -0.002);
  const binoFocusTrimF = new THREE.Mesh(new THREE.TorusGeometry(0.0134, 0.0012, 8, 20), stainlessMat);
  binoFocusTrimF.position.set(0, axleY, -0.018);
  const binoFocusTrimR = new THREE.Mesh(new THREE.TorusGeometry(0.0134, 0.0012, 8, 20), stainlessMat);
  binoFocusTrimR.position.set(0, axleY, 0.014);
  // Tripod-thread silver cap seated flush on front face of front bridge
  const binoTripodCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.005, 14), stainlessMat);
  binoTripodCap.rotation.x = Math.PI / 2;
  binoTripodCap.position.set(0, 0.002, -0.059);

  const binoArmLHandle = buildArm(false, 'pistol');
  const binoArmL = binoArmLHandle.arm;
  binoArmL.position.set(-0.056, -0.012, -0.008);
  binoArmL.rotation.set(-0.08, -0.12, 0.14);
  const binoArmRHandle = buildArm(true, 'pistol');
  const binoArmR = binoArmRHandle.arm;
  binoArmR.position.set(0.056, -0.012, -0.008);
  binoArmR.rotation.set(-0.08, 0.12, -0.14);

  binoGroup.add(
    binoBridgeRear,
    binoBridgeFront,
    binoCenterAxle,
    binoFocusWheel,
    binoFocusTrimF,
    binoFocusTrimR,
    binoTripodCap,
    binoArmL,
    binoArmR
  );
  root.add(binoGroup);

  // ================= 4. ANIMAL CALLER (TURNED WALNUT & STAINLESS REED) =================
  const callerGroup = new THREE.Group();
  const callerBodyPts: THREE.Vector2[] = [
    new THREE.Vector2(0.011, -0.078),
    new THREE.Vector2(0.017, -0.075),
    new THREE.Vector2(0.0255, -0.068),
    new THREE.Vector2(0.0245, -0.05),
    new THREE.Vector2(0.0195, -0.028),
    new THREE.Vector2(0.0165, -0.006),
    new THREE.Vector2(0.0175, 0.012),
    new THREE.Vector2(0.0148, 0.024),
    new THREE.Vector2(0.0168, 0.036),
    new THREE.Vector2(0.0155, 0.044),
  ];
  const callerBodyGeo = new THREE.LatheGeometry(callerBodyPts, 24);
  callerBodyGeo.rotateX(Math.PI / 2);
  const callerWoodBody = new THREE.Mesh(callerBodyGeo, walnutMat);
  // Machined silver acoustic compression band
  const callerBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0174, 0.0174, 0.014, 24), stainlessMat);
  callerBand.rotation.x = Math.PI / 2;
  callerBand.position.z = 0.04;
  // Turned slate/acrylic mouthpiece with flared lip & sound-chamber notch
  const mpPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0148, 0.0),
    new THREE.Vector2(0.0152, 0.012),
    new THREE.Vector2(0.0132, 0.028),
    new THREE.Vector2(0.0108, 0.044),
    new THREE.Vector2(0.0122, 0.056),
    new THREE.Vector2(0.0098, 0.06),
    new THREE.Vector2(0.0045, 0.058),
  ];
  const mpGeo = new THREE.LatheGeometry(mpPts, 20);
  mpGeo.rotateX(Math.PI / 2);
  const callerMouthpiece = new THREE.Mesh(mpGeo, bluedSteelMat);
  callerMouthpiece.position.z = 0.042;
  // Recessed dark acoustic bell bore + subtle silver reed strip visible inside
  const callerBellLip = new THREE.Mesh(new THREE.TorusGeometry(0.0235, 0.0022, 10, 24), walnutMat);
  callerBellLip.position.z = -0.074;
  const callerBellBore = new THREE.Mesh(new THREE.CircleGeometry(0.0215, 22), darkBoreMat);
  callerBellBore.rotation.y = Math.PI;
  callerBellBore.position.z = -0.071;
  const callerReedPlate = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.0014, 0.026), stainlessMat);
  callerReedPlate.position.set(0, 0.008, 0.088);
  // Lanyard groove ring + braided olive cord loop
  const callerCordRing = new THREE.Mesh(new THREE.TorusGeometry(0.0158, 0.0018, 8, 22), bowServingMat);
  callerCordRing.position.z = 0.024;
  const callerLanyard = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0022, 8, 22), cuffKnitMat);
  callerLanyard.rotation.x = 0.55;
  callerLanyard.position.set(0, -0.024, 0.026);

  const callerAssembly = new THREE.Group();
  callerAssembly.rotation.x = -0.14;
  callerAssembly.add(
    callerWoodBody,
    callerBand,
    callerMouthpiece,
    callerBellLip,
    callerBellBore,
    callerReedPlate,
    callerCordRing,
    callerLanyard
  );
  const callerArmHandle = buildArm(true, 'pistol');
  const callerArm = callerArmHandle.arm;
  callerArm.position.set(0.0, -0.008, 0.01);
  callerArm.rotation.set(-0.1, 0.08, -0.08);
  callerGroup.add(callerAssembly, callerArm);
  root.add(callerGroup);

  // ================= 5. WILDERNESS DSLR CAMERA (WEATHER-SEALED MAGNESIUM) =================
  const cameraGroup = new THREE.Group();
  const camBodyShape = makeRoundedRectShape(0.142, 0.086, 0.012);
  const camBodyGeo = new THREE.ExtrudeGeometry(camBodyShape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.0045,
    bevelSize: 0.003,
    bevelSegments: 3,
    curveSegments: 10,
  });
  camBodyGeo.center();
  const camBodyMesh = new THREE.Mesh(camBodyGeo, syntheticMat);

  // Sculpted ergonomic right-hand rubber grip + recessed silver shutter collar
  const camGripGeo = new THREE.CapsuleGeometry(0.021, 0.048, 8, 16);
  const camGripBump = new THREE.Mesh(camGripGeo, rubberMat);
  camGripBump.scale.set(0.95, 1, 1.25);
  camGripBump.position.set(0.056, -0.004, -0.008);
  // Subtle pentaprism housing + beveled flash hood + stainless hot shoe
  const prismShape = new THREE.Shape();
  prismShape.moveTo(-0.026, -0.002);
  prismShape.lineTo(0.026, -0.002);
  prismShape.lineTo(0.018, 0.022);
  prismShape.lineTo(-0.018, 0.022);
  prismShape.closePath();
  const prismGeo = new THREE.ExtrudeGeometry(prismShape, {
    depth: 0.048,
    bevelEnabled: true,
    bevelThickness: 0.0035,
    bevelSize: 0.0024,
    bevelSegments: 2,
  });
  prismGeo.center();
  const camPrismHump = new THREE.Mesh(prismGeo, syntheticMat);
  camPrismHump.position.set(0, 0.051, -0.004);
  const camHotShoe = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.0032, 0.018), stainlessMat);
  camHotShoe.position.set(0, 0.065, -0.002);
  const camModeDial = buildKnurledRing(0.0125, 0.01, matteSteelMat, 18);
  camModeDial.rotation.x = Math.PI / 2;
  camModeDial.position.set(-0.044, 0.049, 0.004);
  const camSubDial = buildKnurledRing(0.0095, 0.008, matteSteelMat, 14);
  camSubDial.rotation.x = Math.PI / 2;
  camSubDial.position.set(0.042, 0.048, -0.002);
  const camShutterCollar = new THREE.Mesh(new THREE.TorusGeometry(0.0068, 0.0014, 8, 16), stainlessMat);
  camShutterCollar.rotation.x = Math.PI / 2;
  camShutterCollar.position.set(0.056, 0.043, -0.016);
  const camShutterBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.006, 14), stainlessMat);
  camShutterBtn.position.set(0.056, 0.045, -0.016);
  const camRecLed = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  camRecLed.position.set(0.036, 0.025, -0.032);

  // Rear viewfinder glass & crisp live-view LCD preview screen
  const camLcdFrame = new THREE.Mesh(
    new THREE.PlaneGeometry(0.072, 0.05),
    darkBoreMat
  );
  camLcdFrame.position.set(-0.008, -0.006, 0.0308);
  const camLcdScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.066, 0.044),
    new THREE.MeshBasicMaterial({ map: cameraLcdTex })
  );
  camLcdScreen.position.set(-0.008, -0.006, 0.0315);
  const camEvfCup = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0032, 8, 16), rubberMat);
  camEvfCup.position.set(0, 0.044, 0.029);

  // Multi-stepped Lathe telephoto lens barrel with silver bayonet ring, knurled zoom/focus & scalloped hood
  const lensPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0355, 0.0),
    new THREE.Vector2(0.0355, 0.018),
    new THREE.Vector2(0.0392, 0.026),
    new THREE.Vector2(0.0392, 0.068),
    new THREE.Vector2(0.0365, 0.082),
    new THREE.Vector2(0.038, 0.114),
    new THREE.Vector2(0.0415, 0.132),
    new THREE.Vector2(0.0355, 0.132),
  ];
  const lensGeo = new THREE.LatheGeometry(lensPts, 28);
  lensGeo.rotateX(-Math.PI / 2);
  const camLensBarrel = new THREE.Mesh(lensGeo, bluedSteelMat);
  camLensBarrel.position.set(0, -0.004, -0.028);
  const camBayonetRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0018, 10, 26), stainlessMat);
  camBayonetRing.position.set(0, -0.004, -0.033);
  const camFocusRing = buildKnurledRing(0.0398, 0.024, rubberMat, 28);
  camFocusRing.position.set(0, -0.004, -0.074);
  const camZoomRing = buildKnurledRing(0.0382, 0.02, rubberMat, 26);
  camZoomRing.position.set(0, -0.004, -0.122);
  const camRedProRing = new THREE.Mesh(new THREE.TorusGeometry(0.0382, 0.0012, 8, 28), stainlessMat);
  camRedProRing.position.set(0, -0.004, -0.138);
  const camGlassFront = new THREE.Mesh(new THREE.CircleGeometry(0.033, 24), lensMat);
  camGlassFront.rotation.y = Math.PI;
  camGlassFront.position.set(0, -0.004, -0.156);
  const camHoodOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0425, 0.0405, 0.034, 24, 1, true),
    matteSteelMat
  );
  camHoodOuter.rotation.x = Math.PI / 2;
  camHoodOuter.position.set(0, -0.004, -0.172);
  const camHoodInner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.040, 0.038, 0.034, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.96, side: THREE.BackSide })
  );
  camHoodInner.rotation.x = Math.PI / 2;
  camHoodInner.position.set(0, -0.004, -0.172);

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
    camSubDial,
    camShutterCollar,
    camShutterBtn,
    camRecLed,
    camLcdFrame,
    camLcdScreen,
    camEvfCup,
    camLensBarrel,
    camBayonetRing,
    camFocusRing,
    camZoomRing,
    camRedProRing,
    camGlassFront,
    camHoodOuter,
    camHoodInner,
    camArmL,
    camArmR
  );
  root.add(cameraGroup);

  // ================= 6. RUGGED GPS SMARTPHONE IN HAND =================
  const phoneGroup = new THREE.Group();
  const phoneShape = makeRoundedRectShape(0.078, 0.152, 0.012);
  const phoneBodyGeo = new THREE.ExtrudeGeometry(phoneShape, {
    depth: 0.009,
    bevelEnabled: true,
    bevelThickness: 0.0022,
    bevelSize: 0.0018,
    bevelSegments: 3,
    curveSegments: 10,
  });
  phoneBodyGeo.center();
  const phoneChassis = new THREE.Mesh(phoneBodyGeo, rubberMat);
  const bezelShape = makeRoundedRectShape(0.072, 0.144, 0.009);
  const phoneFrame = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bezelShape, { depth: 0.002, bevelEnabled: false }),
    matteSteelMat
  );
  phoneFrame.geometry.center();
  phoneFrame.position.z = 0.0062;
  const phoneScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.067, 0.136),
    new THREE.MeshPhysicalMaterial({
      map: phoneScreenTex,
      emissiveMap: phoneScreenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.45,
      roughness: 0.09,
      metalness: 0.05,
      clearcoat: 1.0,
    })
  );
  phoneScreen.position.z = 0.0078;
  // Side power/volume stainless buttons + rear triple camera island
  const phoneBtnR = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.018, 0.004), stainlessMat);
  phoneBtnR.position.set(0.041, 0.022, 0);
  const phoneBtnL = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.032, 0.004), stainlessMat);
  phoneBtnL.position.set(-0.041, 0.018, 0);
  const phoneCamBump = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.032, 0.005), matteSteelMat);
  phoneCamBump.position.set(-0.018, 0.048, -0.0085);
  const phoneArmHandle = buildArm(true, 'pistol');
  const phoneArm = phoneArmHandle.arm;
  phoneArm.position.set(0.022, -0.04, 0.015);
  phoneArm.rotation.set(-0.18, 0.06, -0.08);
  phoneGroup.add(phoneChassis, phoneFrame, phoneScreen, phoneBtnR, phoneBtnL, phoneCamBump, phoneArm);
  root.add(phoneGroup);

  // ================= 7. SCENT-SHIELD FIELD SPRAY BOTTLE =================
  const consumableGroup = new THREE.Group();
  const bottlePts: THREE.Vector2[] = [
    new THREE.Vector2(0.004, -0.068),
    new THREE.Vector2(0.022, -0.068),
    new THREE.Vector2(0.0265, -0.062),
    new THREE.Vector2(0.027, 0.028),
    new THREE.Vector2(0.0245, 0.044),
    new THREE.Vector2(0.0155, 0.056),
    new THREE.Vector2(0.0135, 0.064),
    new THREE.Vector2(0.0155, 0.067),
  ];
  const bottleGeo = new THREE.LatheGeometry(bottlePts, 24);
  const bottleBody = new THREE.Mesh(bottleGeo, syntheticMat);
  // Printed wrap-around field label
  const bottleLabel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0274, 0.0274, 0.068, 24, 1, true),
    new THREE.MeshStandardMaterial({
      map: sprayLabelTex,
      roughness: 0.62,
      metalness: 0.04,
    })
  );
  bottleLabel.position.y = -0.012;
  bottleLabel.rotation.y = Math.PI;
  // Machined silver neck crimp collar
  const bottleCrimp = new THREE.Mesh(new THREE.CylinderGeometry(0.0158, 0.0168, 0.012, 20), stainlessMat);
  bottleCrimp.position.y = 0.068;
  // Contoured trigger sprayer head & ergonomic squeeze lever
  const shroudShape = new THREE.Shape();
  shroudShape.moveTo(-0.016, -0.008);
  shroudShape.lineTo(0.02, -0.008);
  shroudShape.quadraticCurveTo(0.032, 0.004, 0.026, 0.016);
  shroudShape.lineTo(-0.026, 0.012);
  shroudShape.quadraticCurveTo(-0.032, 0.002, -0.016, -0.008);
  const shroudGeo = new THREE.ExtrudeGeometry(shroudShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0018,
    bevelSegments: 2,
  });
  shroudGeo.center();
  shroudGeo.rotateY(Math.PI / 2);
  const bottleHead = new THREE.Mesh(shroudGeo, rubberMat);
  bottleHead.position.set(0, 0.084, -0.004);
  const bottleNozzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.006, 0.008, 12), stainlessMat);
  bottleNozzleTip.rotation.x = Math.PI / 2;
  bottleNozzleTip.position.set(0, 0.085, -0.033);
  const bottleTrigger = buildCurvedTrigger(bowServingMat, 0.036);
  bottleTrigger.rotation.x = -0.35;
  bottleTrigger.position.set(0, 0.062, -0.022);

  const consArmHandle = buildArm(true, 'pistol');
  const consArm = consArmHandle.arm;
  consArm.position.set(0.015, -0.024, 0.014);
  consArm.rotation.set(-0.15, 0.08, -0.08);
  consumableGroup.add(bottleBody, bottleLabel, bottleCrimp, bottleHead, bottleNozzleTip, bottleTrigger, consArm);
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

    // Compound bow draw: exact vertex-locked dynamic bowstring, rotating eccentric cams & limb flex
    const targetDraw = visualMode === 'bow_compound' && effectiveAds ? 1 : 0;
    bowDrawBlend = THREE.MathUtils.lerp(bowDrawBlend, targetDraw, 1 - Math.exp(-9 * dt));
    const drawZ = bowDrawBlend * 0.245;
    bowArrow.position.z = -0.16 + drawZ;

    // Subtle realistic limb flex & eccentric cam wheel roll
    bowCamTop.rotation.x = -bowDrawBlend * 1.65;
    bowCamBot.rotation.x = bowDrawBlend * 1.65;
    bowLimbTop.rotation.x = -bowDrawBlend * 0.045;
    bowLimbBot.rotation.x = bowDrawBlend * 0.045;

    // Recompute exact string segments from cam tangents straight into the D-loop nock vertex
    _bowTopAnchor.set(0, 0.398 - bowDrawBlend * 0.022, 0.145 + bowDrawBlend * 0.015);
    _bowBotAnchor.set(0, -0.398 + bowDrawBlend * 0.022, 0.145 + bowDrawBlend * 0.015);
    _bowNockPos.set(-0.028 * (1 - bowDrawBlend * 0.35), 0.026, 0.162 + drawZ);

    bowDLoop.position.copy(_bowNockPos);
    bowPeepSight.position.lerpVectors(_bowTopAnchor, _bowNockPos, 0.62);

    _bowSegDir.subVectors(_bowNockPos, _bowTopAnchor);
    const topLen = _bowSegDir.length();
    bowStringTop.position.addVectors(_bowTopAnchor, _bowNockPos).multiplyScalar(0.5);
    bowStringTop.scale.set(1, topLen, 1);
    bowStringTop.quaternion.setFromUnitVectors(_bowUp, _bowSegDir.normalize());

    _bowSegDir.subVectors(_bowNockPos, _bowBotAnchor);
    const botLen = _bowSegDir.length();
    bowStringBot.position.addVectors(_bowBotAnchor, _bowNockPos).multiplyScalar(0.5);
    bowStringBot.scale.set(1, botLen, 1);
    bowStringBot.quaternion.setFromUnitVectors(_bowUp, _bowSegDir.normalize());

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
