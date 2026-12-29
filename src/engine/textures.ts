import * as THREE from 'three';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
  maxAniso = 8,
  clampT = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function computeNormalCanvasFromHeight(
  heightBuf: Float32Array,
  size: number,
  strength: number
): HTMLCanvasElement {
  const [nC, nCtx] = createCanvas(size);
  const nImg = nCtx.createImageData(size, size);
  const sampleH = (sx: number, sy: number) => {
    const wx = ((sx % size) + size) % size;
    const wy = ((sy % size) + size) % size;
    return heightBuf[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1 / Math.hypot(dX, dY, 1.0);
      const nx = -dX * invLen;
      const ny = -dY * invLen;
      const nz = invLen;

      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.floor((nz * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  return nC;
}

export interface ProceduralTexturePack {
  bark: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  barkBirch: THREE.CanvasTexture;
  foliagePine: THREE.CanvasTexture;
  foliageLeaf: THREE.CanvasTexture;
  terrainGrass: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  terrainRock: THREE.CanvasTexture;
  terrainRockNormal: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  lilypad: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  walnutStock: THREE.CanvasTexture;
  engravedMetal: THREE.CanvasTexture;
  brushedSteel: THREE.CanvasTexture;
  stoneWall: THREE.CanvasTexture;
  spottedFur: THREE.CanvasTexture;
  furDetail: THREE.CanvasTexture;
  furNormal: THREE.CanvasTexture;
  furRoughness: THREE.CanvasTexture;
  featherDetail: THREE.CanvasTexture;
  featherNormal: THREE.CanvasTexture;
  antlerNormal: THREE.CanvasTexture;
  radialShadow: THREE.CanvasTexture;
  footprintHoof: THREE.CanvasTexture;
  footprintPaw: THREE.CanvasTexture;
  bloodSplatter: THREE.CanvasTexture;
  dispose: () => void;
}

export function buildTexturePack(maxAnisotropy = 8, textureScale = 1.0): ProceduralTexturePack {
  const textures: THREE.Texture[] = [];
  const reg = (t: THREE.CanvasTexture) => {
    textures.push(t);
    return t;
  };
  const sz = (base: number, min = 128) =>
    Math.max(min, Math.pow(2, Math.round(Math.log2(base * textureScale))));

  const hash2d = (ix: number, iy: number, seed: number) => {
    const n = Math.sin(((ix & 1023) * 127.1 + (iy & 1023) * 311.7 + seed * 74.7)) * 43758.5453123;
    return n - Math.floor(n);
  };
  const makeTileNoise = (size: number) => (px: number, py: number, period: number, seed: number) => {
    const gx = (px / size) * period;
    const gy = (py / size) * period;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const x0 = ((ix % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y0 = ((iy % period) + period) % period;
    const y1 = (y0 + 1) % period;
    const a = hash2d(x0, y0, seed);
    const b = hash2d(x1, y0, seed);
    const c = hash2d(x0, y1, seed);
    const d = hash2d(x1, y1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  // 1. High-Detail Pine Bark + Furrowed Normal Map
  const barkSize = sz(512, 256);
  const barkNoise = makeTileNoise(barkSize);
  const barkHeight = new Float32Array(barkSize * barkSize);
  const [barkC, barkCtx] = createCanvas(barkSize);
  const barkImg = barkCtx.createImageData(barkSize, barkSize);
  for (let y = 0; y < barkSize; y++) {
    for (let x = 0; x < barkSize; x++) {
      const f1 = barkNoise(x * 2.6, y * 0.28, 12, 31);
      const f2 = barkNoise(x * 5.2, y * 0.55, 24, 32);
      const fine = barkNoise(x * 9.0, y * 1.4, 40, 33);
      const ridge = Math.pow(f1 * 0.6 + f2 * 0.4, 1.35);
      const crevice = Math.max(0, 1 - Math.abs(f1 - 0.5) / 0.14);
      const hVal = Math.max(0, Math.min(1, ridge * 0.72 + fine * 0.28 - crevice * 0.35));
      barkHeight[y * barkSize + x] = hVal;

      const idx = (y * barkSize + x) * 4;
      barkImg.data[idx] = Math.floor(62 + hVal * 68 - crevice * 26);
      barkImg.data[idx + 1] = Math.floor(45 + hVal * 52 - crevice * 20);
      barkImg.data[idx + 2] = Math.floor(33 + hVal * 38 - crevice * 14);
      barkImg.data[idx + 3] = 255;
    }
  }
  barkCtx.putImageData(barkImg, 0, 0);
  const bark = reg(finalizeTexture(barkC, 2, 3, true, maxAnisotropy));
  const barkNormalCanvas = computeNormalCanvasFromHeight(barkHeight, barkSize, 2.8);
  const barkNormal = reg(finalizeTexture(barkNormalCanvas, 2, 3, false, maxAnisotropy));

  // 1b. Natural Papery Birch Bark with Charcoal Lenticels & Moss Base Shading
  const birchSize = sz(512, 256);
  const birchNoise = makeTileNoise(birchSize);
  const [birchC, birchCtx] = createCanvas(birchSize);
  const birchImg = birchCtx.createImageData(birchSize, birchSize);
  for (let y = 0; y < birchSize; y++) {
    for (let x = 0; x < birchSize; x++) {
      const n1 = birchNoise(x * 0.5, y * 2.2, 8, 41);
      const n2 = birchNoise(x * 0.8, y * 6.0, 18, 42);
      const paper = 212 + (n1 - 0.5) * 26 + (n2 - 0.5) * 14;
      const idx = (y * birchSize + x) * 4;
      birchImg.data[idx] = Math.min(242, Math.max(150, paper + 4));
      birchImg.data[idx + 1] = Math.min(238, Math.max(145, paper));
      birchImg.data[idx + 2] = Math.min(226, Math.max(134, paper - 10));
      birchImg.data[idx + 3] = 255;
    }
  }
  birchCtx.putImageData(birchImg, 0, 0);
  const lenticelCount = Math.floor(180 * (birchSize / 512));
  for (let i = 0; i < lenticelCount; i++) {
    const x = Math.random() * birchSize;
    const y = Math.random() * birchSize;
    const w = (18 + Math.random() * 68) * (birchSize / 512);
    const h = (1.6 + Math.random() * 3.8) * (birchSize / 512);
    birchCtx.fillStyle =
      i % 5 === 0
        ? 'rgba(34,32,30,0.82)'
        : i % 3 === 0
        ? 'rgba(64,58,52,0.58)'
        : 'rgba(112,96,76,0.34)';
    birchCtx.beginPath();
    birchCtx.ellipse(x, y, w * 0.5, h * 0.5, (Math.random() - 0.5) * 0.06, 0, Math.PI * 2);
    birchCtx.fill();
  }
  const barkBirch = reg(finalizeTexture(birchC, 1, 3, true, maxAnisotropy));

  // 2. Layered Pine Needle Bough Texture with Feathery Alpha Skirt Fringe
  const pineSize = sz(512, 256);
  const [pineC, pineCtx] = createCanvas(pineSize);
  const pScale = pineSize / 512;
  // Dense organic conifer core from y=0..438, feathered needle tips along bottom skirt y=418..512
  pineCtx.clearRect(0, 0, pineSize, pineSize);
  const coreGrad = pineCtx.createLinearGradient(0, 0, 0, pineSize);
  coreGrad.addColorStop(0.0, '#6a7c62');
  coreGrad.addColorStop(0.68, '#7e9073');
  coreGrad.addColorStop(0.84, 'rgba(114, 130, 104, 0.85)');
  coreGrad.addColorStop(0.91, 'rgba(92, 108, 84, 0.0)');
  pineCtx.fillStyle = coreGrad;
  pineCtx.fillRect(0, 0, pineSize, pineSize);

  // Subtle woody twigs
  for (let i = 0; i < Math.floor(110 * pScale); i++) {
    const x = Math.random() * pineSize;
    const y = Math.random() * pineSize * 0.88;
    pineCtx.strokeStyle = 'rgba(66, 52, 38, 0.42)';
    pineCtx.lineWidth = 2.4 * pScale;
    pineCtx.beginPath();
    pineCtx.moveTo(x, y);
    pineCtx.lineTo(x + (Math.random() - 0.5) * 26 * pScale, y + (16 + Math.random() * 24) * pScale);
    pineCtx.stroke();
  }

  // Dense multi-tonal pine needle sprays (including downward fringe needles along bottom skirt!)
  const needleTotal = Math.floor(2600 * pScale);
  for (let i = 0; i < needleTotal; i++) {
    const isSkirt = i < needleTotal * 0.24;
    const x = Math.random() * pineSize;
    const y = isSkirt ? (392 + Math.random() * 78) * pScale : Math.random() * 448 * pScale;
    const baseAng = isSkirt ? Math.PI * 0.5 + (Math.random() - 0.5) * 1.15 : (Math.random() - 0.5) * 2.2 + Math.PI * 0.5;
    const len = (isSkirt ? 16 + Math.random() * 28 : 10 + Math.random() * 18) * pScale;
    pineCtx.strokeStyle =
      i % 4 === 0
        ? 'rgba(42, 64, 38, 0.92)'
        : i % 4 === 1
        ? 'rgba(72, 98, 62, 0.88)'
        : i % 4 === 2
        ? 'rgba(128, 148, 114, 0.82)'
        : 'rgba(56, 80, 48, 0.9)';
    pineCtx.lineWidth = (1.6 + Math.random() * 1.4) * pScale;
    pineCtx.beginPath();
    pineCtx.moveTo(x, y);
    pineCtx.lineTo(x + Math.cos(baseAng) * len, y + Math.sin(baseAng) * len);
    pineCtx.stroke();
  }
  const foliagePine = reg(finalizeTexture(pineC, 3, 1, true, maxAnisotropy, true));

  // 2b. Broadleaf Canopy Texture with Crisp Overlapping Leaf Clusters & Subtle Sky-Peek Cutouts
  const leafSize = sz(512, 256);
  const [leafC, leafCtx] = createCanvas(leafSize);
  const lScale = leafSize / 512;
  leafCtx.fillStyle = 'rgba(138, 150, 122, 0.92)';
  leafCtx.fillRect(0, 0, leafSize, leafSize);
  // Subtle airy leaf gaps so crowns breathe naturally with alphaTest
  leafCtx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < Math.floor(85 * lScale); i++) {
    leafCtx.fillStyle = 'rgba(0,0,0,0.88)';
    leafCtx.beginPath();
    leafCtx.ellipse(
      Math.random() * leafSize,
      Math.random() * leafSize,
      (6 + Math.random() * 11) * lScale,
      (4 + Math.random() * 7) * lScale,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    leafCtx.fill();
  }
  leafCtx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < Math.floor(1450 * lScale); i++) {
    const x = Math.random() * leafSize;
    const y = Math.random() * leafSize;
    const rx = (6.5 + Math.random() * 10) * lScale;
    const ry = (3.8 + Math.random() * 5.2) * lScale;
    leafCtx.fillStyle =
      i % 4 === 0
        ? 'rgba(72, 92, 54, 0.9)'
        : i % 4 === 1
        ? 'rgba(176, 188, 148, 0.88)'
        : i % 4 === 2
        ? 'rgba(122, 144, 96, 0.88)'
        : 'rgba(94, 114, 70, 0.9)';
    leafCtx.beginPath();
    leafCtx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
    leafCtx.fill();
  }
  const foliageLeaf = reg(finalizeTexture(leafC, 2, 2, true, maxAnisotropy));

  // 3. High-Resolution Crisp Seamless Grass Turf & Humus Texture + Relief Normal Map (1024px desktop, 512px mobile)
  const groundSize = sz(1024, 512);
  const gNoise = makeTileNoise(groundSize);
  const heightBuf = new Float32Array(groundSize * groundSize);
  const [grassC, grassCtx] = createCanvas(groundSize);
  const grassImg = grassCtx.createImageData(groundSize, groundSize);

  for (let y = 0; y < groundSize; y++) {
    for (let x = 0; x < groundSize; x++) {
      const f1 = gNoise(x, y, 10, 1);
      const f2 = gNoise(x, y, 26, 2);
      const f3 = gNoise(x, y, 68, 3);
      const f4 = gNoise(x, y, 156, 4);
      const micro = hash2d(x, y, 91);
      const h = f1 * 0.30 + f2 * 0.28 + f3 * 0.22 + f4 * 0.14 + micro * 0.06;
      heightBuf[y * groundSize + x] = h;

      // Crisp sunlit meadow greens mixed with warm soil micro-gaps (prevents muddy/mushed blending)
      const clumpMask = Math.max(0, Math.min(1, (f2 - 0.35) * 1.9));
      const baseLum = 186 + (h - 0.5) * 76 + (micro - 0.5) * 18;
      const soilGap = Math.max(0, 0.44 - f3) * 1.5;
      const r = Math.max(118, Math.min(242, baseLum - 6 + soilGap * 22 + (1 - clumpMask) * 10));
      const g = Math.max(132, Math.min(248, baseLum + 12 - soilGap * 8 + clumpMask * 10));
      const b = Math.max(98, Math.min(218, baseLum - 22 - soilGap * 18));
      const idx = (y * groundSize + x) * 4;
      grassImg.data[idx] = r;
      grassImg.data[idx + 1] = g;
      grassImg.data[idx + 2] = b;
      grassImg.data[idx + 3] = 255;
    }
  }
  grassCtx.putImageData(grassImg, 0, 0);

  // Dense crisp grass tufts, sunlit blade tips, dark root shadows, and tiny clover/needle specks
  const grScale = groundSize / 512;
  const tuftCount = Math.floor(3800 * grScale);
  for (let i = 0; i < tuftCount; i++) {
    const cx = Math.random() * groundSize;
    const cy = Math.random() * groundSize;
    const bladesInTuft = 3 + (i % 3);
    const tonePick = i % 6;

    // Tiny root shadow under tuft for immediate visual separation
    grassCtx.fillStyle = 'rgba(42, 54, 28, 0.22)';
    grassCtx.beginPath();
    grassCtx.ellipse(cx, cy, 2.2 * grScale, 1.4 * grScale, Math.random() * Math.PI, 0, Math.PI * 2);
    grassCtx.fill();

    for (let b = 0; b < bladesInTuft; b++) {
      const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.2;
      const len = (5.0 + Math.random() * 9.5) * grScale;
      const mx = cx + Math.cos(ang) * len * 0.55 + (Math.random() - 0.5) * 2.2 * grScale;
      const my = cy + Math.sin(ang) * len * 0.55;
      const ex = cx + Math.cos(ang) * len;
      const ey = cy + Math.sin(ang) * len;

      grassCtx.strokeStyle =
        tonePick === 0
          ? 'rgba(138, 174, 92, 0.42)'
          : tonePick === 1
          ? 'rgba(164, 194, 108, 0.36)'
          : tonePick === 2
          ? 'rgba(88, 118, 56, 0.38)'
          : tonePick === 3
          ? 'rgba(182, 196, 124, 0.30)'
          : tonePick === 4
          ? 'rgba(104, 134, 68, 0.34)'
          : 'rgba(128, 110, 74, 0.24)';
      grassCtx.lineWidth = (0.85 + Math.random() * 0.75) * grScale;
      grassCtx.lineCap = 'round';
      grassCtx.beginPath();
      grassCtx.moveTo(cx, cy);
      grassCtx.quadraticCurveTo(mx, my, ex, ey);
      grassCtx.stroke();

      // Carve crisp height ridges into heightBuf for sharp grass-blade normal relief
      const hx = ((Math.floor(mx) % groundSize) + groundSize) % groundSize;
      const hy = ((Math.floor(my) % groundSize) + groundSize) % groundSize;
      heightBuf[hy * groundSize + hx] = Math.min(1, heightBuf[hy * groundSize + hx] + 0.14);
    }
  }
  const terrainGrass = reg(finalizeTexture(grassC, 184, 184, true, maxAnisotropy));

  // 3b. Crisp Relief Normal Map from Ground Height
  const tnC = computeNormalCanvasFromHeight(heightBuf, groundSize, 2.85);
  const terrainNormal = reg(finalizeTexture(tnC, 184, 184, false, maxAnisotropy));

  // 4. Weathered Natural Granite/Slate Rock Texture + Rock Normal Map
  const rockSize = sz(512, 256);
  const rNoise = makeTileNoise(rockSize);
  const rockHeight = new Float32Array(rockSize * rockSize);
  const [rockC, rockCtx] = createCanvas(rockSize);
  const rockImg = rockCtx.createImageData(rockSize, rockSize);
  for (let y = 0; y < rockSize; y++) {
    for (let x = 0; x < rockSize; x++) {
      const n1 = rNoise(x, y, 6, 11);
      const n2 = rNoise(x, y, 16, 12);
      const n3 = rNoise(x, y, 42, 13);
      const strata = rNoise(x * 0.4, y * 1.8, 12, 14);
      const crackT = Math.max(0, 1 - Math.abs(n2 - 0.5) / 0.12);
      const crackSmooth = crackT * crackT * (3 - 2 * crackT);
      const hVal = Math.max(0, Math.min(1, n1 * 0.4 + strata * 0.35 + n3 * 0.25 - crackSmooth * 0.36));
      rockHeight[y * rockSize + x] = hVal;

      const lichen = Math.max(0, n3 - 0.72) * 32;
      const shade = 116 + n1 * 42 + strata * 22 + n3 * 22 - crackSmooth * 30;
      const idx = (y * rockSize + x) * 4;
      rockImg.data[idx] = Math.max(58, Math.min(212, shade + lichen * 0.45));
      rockImg.data[idx + 1] = Math.max(60, Math.min(214, shade + 2 + lichen * 0.65));
      rockImg.data[idx + 2] = Math.max(62, Math.min(218, shade + 4));
      rockImg.data[idx + 3] = 255;
    }
  }
  rockCtx.putImageData(rockImg, 0, 0);
  const terrainRock = reg(finalizeTexture(rockC, 2.8, 2.8, true, maxAnisotropy));
  const trnC = computeNormalCanvasFromHeight(rockHeight, rockSize, 2.6);
  const terrainRockNormal = reg(finalizeTexture(trnC, 2.8, 2.8, false, maxAnisotropy));

  // 5. High-Detail Seamless Water Ripple Normal Map
  const wSize = sz(512, 256);
  const [waterC, waterCtx] = createCanvas(wSize);
  const imgData = waterCtx.createImageData(wSize, wSize);
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const u = (x / wSize) * Math.PI * 2;
      const v = (y / wSize) * Math.PI * 2;
      const dx =
        Math.cos(u * 2 + v * 3) * 0.22 +
        Math.cos(u * 5 - v * 4) * 0.16 +
        Math.sin(u * 9 + v * 7) * 0.09 +
        Math.cos(u * 14 - v * 11) * 0.05;
      const dy =
        Math.sin(v * 3 - u * 2) * 0.22 +
        Math.cos(v * 6 + u * 3) * 0.16 +
        Math.cos(v * 10 - u * 6) * 0.09 +
        Math.sin(v * 15 + u * 9) * 0.05;
      const idx = (y * wSize + x) * 4;
      imgData.data[idx] = Math.floor((dx * 0.5 + 0.5) * 255);
      imgData.data[idx + 1] = Math.floor((dy * 0.5 + 0.5) * 255);
      imgData.data[idx + 2] = 242;
      imgData.data[idx + 3] = 255;
    }
  }
  waterCtx.putImageData(imgData, 0, 0);
  const waterNormal = reg(finalizeTexture(waterC, 22, 22, false, maxAnisotropy));

  // 5b. Notched Water Lilypad Texture
  const [lilyC, lilyCtx] = createCanvas(128);
  lilyCtx.clearRect(0, 0, 128, 128);
  lilyCtx.fillStyle = '#3b7e34';
  lilyCtx.beginPath();
  lilyCtx.moveTo(64, 64);
  lilyCtx.arc(64, 64, 56, 0.28, Math.PI * 2 - 0.28);
  lilyCtx.closePath();
  lilyCtx.fill();
  lilyCtx.strokeStyle = '#62a354';
  lilyCtx.lineWidth = 2.2;
  for (let i = 0; i < 8; i++) {
    const a = 0.55 + i * 0.72;
    lilyCtx.beginPath();
    lilyCtx.moveTo(64, 64);
    lilyCtx.lineTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50);
    lilyCtx.stroke();
  }
  const lilypad = reg(finalizeTexture(lilyC, 1, 1, true, maxAnisotropy));

  // 6. Lodge Wood Planks
  const plankSize = sz(512, 256);
  const [plankC, plankCtx] = createCanvas(plankSize);
  const plS = plankSize / 512;
  plankCtx.fillStyle = '#6c482c';
  plankCtx.fillRect(0, 0, plankSize, plankSize);
  for (let row = 0; row < 8; row++) {
    const y = row * 64 * plS;
    const tone = (row % 3) * 8 - 8;
    plankCtx.fillStyle = `rgb(${112 + tone}, ${74 + tone}, ${45 + tone})`;
    plankCtx.fillRect(0, y + 2 * plS, plankSize, 60 * plS);
    for (let g = 0; g < 40; g++) {
      plankCtx.fillStyle = 'rgba(42,24,12,0.18)';
      plankCtx.fillRect(0, y + (4 + Math.random() * 54) * plS, plankSize, (1 + Math.random() * 2) * plS);
    }
    plankCtx.fillStyle = '#2b1a0e';
    plankCtx.fillRect(0, y, plankSize, 2 * plS);
  }
  const woodPlank = reg(finalizeTexture(plankC, 4, 4, true, maxAnisotropy));

  // 7. Fine Walnut Rifle Stock
  const [walC, walCtx] = createCanvas(256);
  walCtx.fillStyle = '#5b341e';
  walCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 140; i++) {
    walCtx.strokeStyle = i % 2 === 0 ? 'rgba(32,16,8,0.38)' : 'rgba(128,78,44,0.25)';
    walCtx.lineWidth = 1.5 + Math.random() * 2;
    walCtx.beginPath();
    const y0 = Math.random() * 256;
    walCtx.moveTo(0, y0);
    walCtx.bezierCurveTo(85, y0 + (Math.random() - 0.5) * 28, 170, y0 + (Math.random() - 0.5) * 28, 256, y0);
    walCtx.stroke();
  }
  const walnutStock = reg(finalizeTexture(walC, 1, 1, true, maxAnisotropy));

  // 7b. Case-Hardened Gunmetal + Brushed Steel
  const [engC, engCtx] = createCanvas(256);
  engCtx.fillStyle = '#8e949b';
  engCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 48; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const rad = 18 + Math.random() * 34;
    const g = engCtx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(
      0,
      i % 3 === 0
        ? 'rgba(72, 86, 112, 0.24)'
        : i % 3 === 1
        ? 'rgba(132, 108, 86, 0.18)'
        : 'rgba(176, 184, 192, 0.22)'
    );
    g.addColorStop(1, 'rgba(142, 148, 155, 0)');
    engCtx.fillStyle = g;
    engCtx.beginPath();
    engCtx.arc(x, y, rad, 0, Math.PI * 2);
    engCtx.fill();
  }
  for (let y = 0; y < 256; y += 2) {
    engCtx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(18,22,26,0.08)';
    engCtx.fillRect(0, y, 256, 1);
  }
  const engravedMetal = reg(finalizeTexture(engC, 1, 1, true, maxAnisotropy));

  const [steelC, steelCtx] = createCanvas(256);
  steelCtx.fillStyle = '#c4ccd4';
  steelCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 320; i++) {
    const y = Math.random() * 256;
    steelCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(12,16,22,0.12)';
    steelCtx.fillRect(0, y, 256, 1);
  }
  const brushedSteel = reg(finalizeTexture(steelC, 2, 2, true, maxAnisotropy));

  // 8. Fireplace Stone Wall
  const [stoneC, stoneCtx] = createCanvas(256);
  stoneCtx.fillStyle = '#484540';
  stoneCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const shade = 75 + Math.floor(Math.random() * 35);
      stoneCtx.fillStyle = `rgb(${shade}, ${shade - 3}, ${shade - 7})`;
      stoneCtx.fillRect(col * 64 + offset + 3, row * 32 + 3, 58, 26);
    }
  }
  const stoneWall = reg(finalizeTexture(stoneC, 2, 3, true, maxAnisotropy));

  // 9. Spotted Fallow/Sika Fur
  const [furC, furCtx] = createCanvas(256);
  furCtx.fillStyle = '#ffffff';
  furCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 65; i++) {
    furCtx.fillStyle = 'rgba(255,248,235,0.85)';
    furCtx.beginPath();
    furCtx.arc(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 5, 0, Math.PI * 2);
    furCtx.fill();
  }
  const spottedFur = reg(finalizeTexture(furC, 1, 1, true, maxAnisotropy));

  // 10. Soft Radial Contact Shadow
  const [shadC, shadCtx] = createCanvas(128);
  const grad = shadCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shadCtx.fillStyle = grad;
  shadCtx.fillRect(0, 0, 128, 128);
  const radialShadow = reg(finalizeTexture(shadC, 1, 1, true, 1));

  // 11. Hoof Footprint Decal
  const [hoofC, hoofCtx] = createCanvas(128);
  hoofCtx.clearRect(0, 0, 128, 128);
  hoofCtx.fillStyle = 'rgba(28, 20, 13, 0.85)';
  hoofCtx.beginPath();
  hoofCtx.ellipse(46, 64, 15, 36, -0.14, 0, Math.PI * 2);
  hoofCtx.fill();
  hoofCtx.beginPath();
  hoofCtx.ellipse(82, 64, 15, 36, 0.14, 0, Math.PI * 2);
  hoofCtx.fill();
  const footprintHoof = reg(finalizeTexture(hoofC, 1, 1, true, maxAnisotropy));

  // 12. Paw Footprint Decal
  const [pawC, pawCtx] = createCanvas(128);
  pawCtx.clearRect(0, 0, 128, 128);
  pawCtx.fillStyle = 'rgba(24, 18, 12, 0.85)';
  pawCtx.beginPath();
  pawCtx.ellipse(64, 78, 22, 18, 0, 0, Math.PI * 2);
  pawCtx.fill();
  [
    [36, 44],
    [54, 32],
    [74, 32],
    [92, 44],
  ].forEach(([tx, ty]) => {
    pawCtx.beginPath();
    pawCtx.ellipse(tx, ty, 9, 12, 0, 0, Math.PI * 2);
    pawCtx.fill();
  });
  const footprintPaw = reg(finalizeTexture(pawC, 1, 1, true, maxAnisotropy));

  // 13. Blood Splatter Decal
  const [bloodC, bloodCtx] = createCanvas(128);
  bloodCtx.clearRect(0, 0, 128, 128);
  bloodCtx.fillStyle = 'rgba(135, 14, 18, 0.88)';
  bloodCtx.beginPath();
  bloodCtx.arc(64, 64, 24, 0, Math.PI * 2);
  bloodCtx.fill();
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 20 + Math.random() * 34;
    bloodCtx.beginPath();
    bloodCtx.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 3 + Math.random() * 6, 0, Math.PI * 2);
    bloodCtx.fill();
  }
  const bloodSplatter = reg(finalizeTexture(bloodC, 1, 1, true, maxAnisotropy));

  // 9b. Seamless Directional Fur PBR Maps (Color Micro-Tone, Normal, Roughness)
  const furSize = sz(512, 256);
  const furNoise = makeTileNoise(furSize);
  const furHeight = new Float32Array(furSize * furSize);
  const [furDetC, furDetCtx] = createCanvas(furSize);
  const furDetImg = furDetCtx.createImageData(furSize, furSize);
  const [furRoughC, furRoughCtx] = createCanvas(furSize);
  const furRoughImg = furRoughCtx.createImageData(furSize, furSize);
  for (let y = 0; y < furSize; y++) {
    for (let x = 0; x < furSize; x++) {
      // Anisotropic strand frequencies stretched vertically along V (head -> rump / top -> bottom)
      const macro = furNoise(x * 1.1, y * 0.45, 10, 61);
      const tuft = furNoise(x * 3.8, y * 0.9, 28, 62);
      const strand = furNoise(x * 9.5, y * 1.8, 64, 63);
      const micro = furNoise(x * 16.0, y * 3.2, 96, 64);
      const h = Math.max(0, Math.min(1, macro * 0.22 + tuft * 0.34 + strand * 0.28 + micro * 0.16));
      furHeight[y * furSize + x] = h;

      // White-centered multiplier (0.76..1.05) so species coat hex stays accurate with crisp hair grain
      const shade = Math.round((0.77 + h * 0.27) * 255);
      const warmShift = Math.round((tuft - 0.5) * 14);
      const idx = (y * furSize + x) * 4;
      furDetImg.data[idx] = Math.max(150, Math.min(255, shade + warmShift));
      furDetImg.data[idx + 1] = Math.max(148, Math.min(255, shade + Math.round(warmShift * 0.4)));
      furDetImg.data[idx + 2] = Math.max(142, Math.min(255, shade - Math.round(warmShift * 0.5)));
      furDetImg.data[idx + 3] = 255;

      // Roughness: hair crowns slightly sleeker (0.68), undercoat crevices matte (0.94)
      const roughVal = Math.round((0.94 - h * 0.26) * 255);
      furRoughImg.data[idx] = roughVal;
      furRoughImg.data[idx + 1] = roughVal;
      furRoughImg.data[idx + 2] = roughVal;
      furRoughImg.data[idx + 3] = 255;
    }
  }
  furDetCtx.putImageData(furDetImg, 0, 0);
  // Crisp overlapping directional hair strokes wrapped across edges for seamlessness
  const strokeCount = Math.floor(4200 * (furSize / 512));
  for (let i = 0; i < strokeCount; i++) {
    const sx = Math.random() * furSize;
    const sy = Math.random() * furSize;
    const len = (8 + Math.random() * 14) * (furSize / 512);
    const drift = (Math.random() - 0.5) * 2.8 * (furSize / 512);
    const bright = i % 3 === 0 ? 'rgba(255,252,244,0.16)' : i % 3 === 1 ? 'rgba(90,78,66,0.16)' : 'rgba(205,196,184,0.12)';
    furDetCtx.strokeStyle = bright;
    furDetCtx.lineWidth = (0.7 + Math.random() * 0.9) * (furSize / 512);
    for (const ox of [-furSize, 0, furSize]) {
      if (sx + ox < -24 || sx + ox > furSize + 24) continue;
      for (const oy of [-furSize, 0, furSize]) {
        if (sy + oy < -24 || sy + oy > furSize + 24) continue;
        furDetCtx.beginPath();
        furDetCtx.moveTo(sx + ox, sy + oy);
        furDetCtx.lineTo(sx + ox + drift, sy + oy + len);
        furDetCtx.stroke();
      }
    }
  }
  furRoughCtx.putImageData(furRoughImg, 0, 0);
  const furDetail = reg(finalizeTexture(furDetC, 2.2, 2.2, true, maxAnisotropy));
  const furNormalCanvas = computeNormalCanvasFromHeight(furHeight, furSize, 2.35);
  const furNormal = reg(finalizeTexture(furNormalCanvas, 2.2, 2.2, false, maxAnisotropy));
  const furRoughness = reg(finalizeTexture(furRoughC, 2.2, 2.2, false, maxAnisotropy));

  // 9c. Seamless Overlapping Feather Plumage PBR Maps
  const fthSize = sz(512, 256);
  const fthNoise = makeTileNoise(fthSize);
  const fthHeight = new Float32Array(fthSize * fthSize);
  const [fthC, fthCtx] = createCanvas(fthSize);
  const fthImg = fthCtx.createImageData(fthSize, fthSize);
  const cols = 8;
  const rows = 10;
  for (let y = 0; y < fthSize; y++) {
    const vRow = (y / fthSize) * rows;
    const rowIdx = Math.floor(vRow);
    const rv = vRow - rowIdx;
    for (let x = 0; x < fthSize; x++) {
      const stagger = (rowIdx % 2) * 0.5;
      const uCol = (x / fthSize) * cols + stagger;
      const uvx = (uCol - Math.floor(uCol)) - 0.5;
      // Scalloped overlapping teardrop feather tip profile
      const distTip = Math.hypot(uvx * 1.65, (rv - 0.25) * 0.95);
      const featherEdge = Math.max(0, Math.min(1, 1 - Math.abs(distTip - 0.72) / 0.14));
      const barb = Math.sin((Math.abs(uvx) * 28 + rv * 18) * 1.2) * 0.5 + 0.5;
      const rachis = Math.max(0, 1 - Math.abs(uvx) / 0.045);
      const n = fthNoise(x, y, 20, 71);
      const h = Math.max(
        0,
        Math.min(1, 0.42 + (1 - rv) * 0.24 + barb * 0.14 + rachis * 0.16 - featherEdge * 0.32 + (n - 0.5) * 0.08)
      );
      fthHeight[y * fthSize + x] = h;
      const shade = Math.round((0.72 + h * 0.3) * 255);
      const idx = (y * fthSize + x) * 4;
      fthImg.data[idx] = Math.min(255, Math.max(138, shade));
      fthImg.data[idx + 1] = Math.min(255, Math.max(136, shade));
      fthImg.data[idx + 2] = Math.min(255, Math.max(134, shade - 4));
      fthImg.data[idx + 3] = 255;
    }
  }
  fthCtx.putImageData(fthImg, 0, 0);
  const featherDetail = reg(finalizeTexture(fthC, 2.0, 2.0, true, maxAnisotropy));
  const featherNormalCanvas = computeNormalCanvasFromHeight(fthHeight, fthSize, 2.8);
  const featherNormal = reg(finalizeTexture(featherNormalCanvas, 2.0, 2.0, false, maxAnisotropy));

  // 9d. Longitudinal Antler & Horn Bone Ridge Normal Map
  const antSize = sz(256, 128);
  const antNoise = makeTileNoise(antSize);
  const antHeight = new Float32Array(antSize * antSize);
  for (let y = 0; y < antSize; y++) {
    for (let x = 0; x < antSize; x++) {
      const groove = antNoise(x * 3.8, y * 0.5, 18, 81);
      const pearl = antNoise(x * 2.2, y * 2.2, 26, 82);
      const fine = antNoise(x * 6.0, y * 3.0, 40, 83);
      antHeight[y * antSize + x] = Math.max(0, Math.min(1, groove * 0.52 + pearl * 0.32 + fine * 0.16));
    }
  }
  const antNormalCanvas = computeNormalCanvasFromHeight(antHeight, antSize, 2.5);
  const antlerNormal = reg(finalizeTexture(antNormalCanvas, 1.5, 2.2, false, maxAnisotropy));

  return {
    bark,
    barkNormal,
    barkBirch,
    foliagePine,
    foliageLeaf,
    terrainGrass,
    terrainNormal,
    terrainRock,
    terrainRockNormal,
    waterNormal,
    lilypad,
    woodPlank,
    walnutStock,
    engravedMetal,
    brushedSteel,
    stoneWall,
    spottedFur,
    furDetail,
    furNormal,
    furRoughness,
    featherDetail,
    featherNormal,
    antlerNormal,
    radialShadow,
    footprintHoof,
    footprintPaw,
    bloodSplatter,
    dispose: () => textures.forEach((t) => t.dispose()),
  };
}
