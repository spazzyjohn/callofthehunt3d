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
  maxAniso = 8
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTexturePack {
  bark: THREE.CanvasTexture;
  barkBirch: THREE.CanvasTexture;
  foliagePine: THREE.CanvasTexture;
  foliageLeaf: THREE.CanvasTexture;
  terrainGrass: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  terrainRock: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  lilypad: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  walnutStock: THREE.CanvasTexture;
  engravedMetal: THREE.CanvasTexture;
  brushedSteel: THREE.CanvasTexture;
  stoneWall: THREE.CanvasTexture;
  spottedFur: THREE.CanvasTexture;
  radialShadow: THREE.CanvasTexture;
  footprintHoof: THREE.CanvasTexture;
  footprintPaw: THREE.CanvasTexture;
  bloodSplatter: THREE.CanvasTexture;
  dispose: () => void;
}

export function buildTexturePack(maxAnisotropy = 8): ProceduralTexturePack {
  const textures: THREE.Texture[] = [];
  const reg = (t: THREE.CanvasTexture) => {
    textures.push(t);
    return t;
  };

  // 1. Pine Bark (smooth, natural vertical furrowed conifer bark)
  const [barkC, barkCtx] = createCanvas(256);
  barkCtx.fillStyle = '#4a3728';
  barkCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 140; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const w = 5 + Math.random() * 11;
    const h = 38 + Math.random() * 88;
    const g = barkCtx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, 'rgba(38, 26, 18, 0)');
    g.addColorStop(0.5, i % 3 === 0 ? 'rgba(42, 28, 19, 0.55)' : i % 3 === 1 ? 'rgba(96, 70, 50, 0.45)' : 'rgba(64, 46, 33, 0.5)');
    g.addColorStop(1, 'rgba(38, 26, 18, 0)');
    barkCtx.fillStyle = g;
    barkCtx.fillRect(x, y, w, h);
  }
  const bark = reg(finalizeTexture(barkC, 2, 3, true, maxAnisotropy));

  // 1b. Birch Bark (warm natural ivory with soft charcoal lenticels)
  const [birchC, birchCtx] = createCanvas(256);
  birchCtx.fillStyle = '#dfd8ca';
  birchCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 95; i++) {
    birchCtx.fillStyle = i % 4 === 0 ? 'rgba(46,43,39,0.72)' : 'rgba(92,86,78,0.48)';
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const w = 14 + Math.random() * 42;
    const h = 2 + Math.random() * 3.5;
    birchCtx.fillRect(x, y, w, h);
  }
  const barkBirch = reg(finalizeTexture(birchC, 1, 3, true, maxAnisotropy));

  // 2. Natural Pine Needle Bough Texture & Broadleaf Foliage Texture (calm tonal cohesion, zero glitter)
  const [pineC, pineCtx] = createCanvas(512);
  pineCtx.fillStyle = '#9aa894';
  pineCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const ang = (Math.random() - 0.5) * 1.25;
    const len = 9 + Math.random() * 14;
    pineCtx.strokeStyle =
      i % 4 === 0
        ? 'rgba(38,60,34,0.34)'
        : i % 4 === 1
        ? 'rgba(68,94,58,0.3)'
        : i % 4 === 2
        ? 'rgba(132,154,120,0.24)'
        : 'rgba(50,74,44,0.28)';
    pineCtx.lineWidth = 1.6 + Math.random() * 1.2;
    pineCtx.beginPath();
    pineCtx.moveTo(x, y);
    pineCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    pineCtx.stroke();
  }
  const foliagePine = reg(finalizeTexture(pineC, 3, 2, true, maxAnisotropy));

  const [leafC, leafCtx] = createCanvas(512);
  leafCtx.fillStyle = '#b4bea9';
  leafCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 950; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rx = 6 + Math.random() * 9;
    const ry = 3.5 + Math.random() * 5;
    leafCtx.fillStyle =
      i % 4 === 0
        ? 'rgba(62,80,48,0.28)'
        : i % 4 === 1
        ? 'rgba(176,186,156,0.22)'
        : i % 4 === 2
        ? 'rgba(116,138,94,0.24)'
        : 'rgba(84,104,66,0.25)';
    leafCtx.beginPath();
    leafCtx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
    leafCtx.fill();
  }
  const foliageLeaf = reg(finalizeTexture(leafC, 2, 2, true, maxAnisotropy));

  // 3. Natural Seamless Ground Turf, Forest Humus & Earth Texture + Smooth Relief Normal Map (zero pixel-crawl noise)
  const groundSize = 512;
  const hash2d = (ix: number, iy: number, seed: number) => {
    const n = Math.sin(((ix & 511) * 127.1 + (iy & 511) * 311.7 + seed * 74.7)) * 43758.5453123;
    return n - Math.floor(n);
  };
  const tileNoise = (px: number, py: number, period: number, seed: number) => {
    const gx = (px / groundSize) * period;
    const gy = (py / groundSize) * period;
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

  const heightBuf = new Float32Array(groundSize * groundSize);
  const [grassC, grassCtx] = createCanvas(groundSize);
  const grassImg = grassCtx.createImageData(groundSize, groundSize);

  for (let y = 0; y < groundSize; y++) {
    for (let x = 0; x < groundSize; x++) {
      const f1 = tileNoise(x, y, 6, 1);
      const f2 = tileNoise(x, y, 16, 2);
      const f3 = tileNoise(x, y, 36, 3);
      const h = f1 * 0.48 + f2 * 0.34 + f3 * 0.18;
      heightBuf[y * groundSize + x] = h;

      // Balanced organic earth/turf variation that preserves vertex biome color without speckled grain
      const base = 186 + (h - 0.5) * 46;
      const r = Math.max(125, Math.min(228, base + (f2 - 0.5) * 10));
      const g = Math.max(130, Math.min(232, base + 4 + (f3 - 0.5) * 10));
      const b = Math.max(116, Math.min(216, base - 7 + (f1 - 0.5) * 8));
      const idx = (y * groundSize + x) * 4;
      grassImg.data[idx] = r;
      grassImg.data[idx + 1] = g;
      grassImg.data[idx + 2] = b;
      grassImg.data[idx + 3] = 255;
    }
  }
  grassCtx.putImageData(grassImg, 0, 0);

  // Soft blended turf fibers & subtle fallen humus needles (no high-contrast white/black lines)
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * groundSize;
    const y = Math.random() * groundSize;
    const ang = Math.random() * Math.PI * 2;
    const len = 3.5 + Math.random() * 6.5;
    grassCtx.strokeStyle =
      i % 4 === 0
        ? 'rgba(72,88,58,0.18)'
        : i % 4 === 1
        ? 'rgba(116,96,68,0.16)'
        : i % 4 === 2
        ? 'rgba(156,166,132,0.14)'
        : 'rgba(88,104,70,0.16)';
    grassCtx.lineWidth = 1.4 + Math.random() * 1.1;
    grassCtx.beginPath();
    grassCtx.moveTo(x, y);
    grassCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    grassCtx.stroke();
  }
  const terrainGrass = reg(finalizeTexture(grassC, 96, 96, true, maxAnisotropy));

  // 3b. Gentle Smooth-Filtered Normal Map (subtle organic relief without pixelated sun-glare)
  const [tnC, tnCtx] = createCanvas(groundSize);
  const tnImg = tnCtx.createImageData(groundSize, groundSize);
  const strength = 1.75;
  const sampleH = (sx: number, sy: number) => {
    const wx = ((sx % groundSize) + groundSize) % groundSize;
    const wy = ((sy % groundSize) + groundSize) % groundSize;
    return heightBuf[wy * groundSize + wx];
  };
  for (let y = 0; y < groundSize; y++) {
    for (let x = 0; x < groundSize; x++) {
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

      const idx = (y * groundSize + x) * 4;
      tnImg.data[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
      tnImg.data[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      tnImg.data[idx + 2] = Math.floor((nz * 0.5 + 0.5) * 255);
      tnImg.data[idx + 3] = 255;
    }
  }
  tnCtx.putImageData(tnImg, 0, 0);
  const terrainNormal = reg(finalizeTexture(tnC, 96, 96, false, maxAnisotropy));

  // 4. Weathered Natural Granite/Slate Rock Texture (smooth layered shading, no harsh stepped lines)
  const [rockC, rockCtx] = createCanvas(512);
  const rockImg = rockCtx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const n1 = tileNoise(x, y, 5, 11);
      const n2 = tileNoise(x, y, 14, 12);
      const n3 = tileNoise(x, y, 32, 13);
      const crackT = Math.max(0, 1 - Math.abs(n2 - 0.5) / 0.14);
      const crackSmooth = crackT * crackT * (3 - 2 * crackT);
      const shade = 128 + n1 * 38 + n3 * 24 - crackSmooth * 22;
      const idx = (y * 512 + x) * 4;
      rockImg.data[idx] = Math.max(70, Math.min(206, shade));
      rockImg.data[idx + 1] = Math.max(72, Math.min(208, shade + 2));
      rockImg.data[idx + 2] = Math.max(74, Math.min(212, shade + 4));
      rockImg.data[idx + 3] = 255;
    }
  }
  rockCtx.putImageData(rockImg, 0, 0);
  const terrainRock = reg(finalizeTexture(rockC, 2.5, 2.5, true, maxAnisotropy));

  // 5. Water Ripple Normal Map (smooth directional ripples)
  const [waterC, waterCtx] = createCanvas(256);
  const imgData = waterCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const dx =
        Math.cos(u * 3 + v * 2) * 0.25 +
        Math.cos(u * 6 - v * 4) * 0.16 +
        Math.sin(u * 9 + v * 7) * 0.08;
      const dy =
        Math.sin(v * 3 - u * 2) * 0.25 +
        Math.cos(v * 6 + u * 3) * 0.16 +
        Math.cos(v * 10 - u * 5) * 0.08;
      const idx = (y * 256 + x) * 4;
      imgData.data[idx] = Math.floor((dx * 0.5 + 0.5) * 255);
      imgData.data[idx + 1] = Math.floor((dy * 0.5 + 0.5) * 255);
      imgData.data[idx + 2] = 242;
      imgData.data[idx + 3] = 255;
    }
  }
  waterCtx.putImageData(imgData, 0, 0);
  const waterNormal = reg(finalizeTexture(waterC, 18, 18, false, maxAnisotropy));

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
  const [plankC, plankCtx] = createCanvas(512);
  plankCtx.fillStyle = '#6c482c';
  plankCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    const tone = (row % 3) * 8 - 8;
    plankCtx.fillStyle = `rgb(${112 + tone}, ${74 + tone}, ${45 + tone})`;
    plankCtx.fillRect(0, y + 2, 512, 60);
    for (let g = 0; g < 40; g++) {
      plankCtx.fillStyle = 'rgba(42,24,12,0.18)';
      plankCtx.fillRect(0, y + 4 + Math.random() * 54, 512, 1 + Math.random() * 2);
    }
    plankCtx.fillStyle = '#2b1a0e';
    plankCtx.fillRect(0, y, 512, 2);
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

  // 7b. Fine Diamond Checkering + Brushed Color-Case-Hardened Gunmetal Textures (no ugly stamped arcs!)
  const [engC, engCtx] = createCanvas(256);
  engCtx.fillStyle = '#8e949b';
  engCtx.fillRect(0, 0, 256, 256);
  // Subtle organic case-hardened steel mottling + fine diamond checkering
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
  // Fine horizontal brushed grain
  for (let y = 0; y < 256; y += 2) {
    engCtx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(18,22,26,0.08)';
    engCtx.fillRect(0, y, 256, 1);
  }
  const engravedMetal = reg(finalizeTexture(engC, 1, 1, true, maxAnisotropy));

  // Fine Brushed Blued Steel Grain for Barrels & Action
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

  return {
    bark,
    barkBirch,
    foliagePine,
    foliageLeaf,
    terrainGrass,
    terrainNormal,
    terrainRock,
    waterNormal,
    lilypad,
    woodPlank,
    walnutStock,
    engravedMetal,
    brushedSteel,
    stoneWall,
    spottedFur,
    radialShadow,
    footprintHoof,
    footprintPaw,
    bloodSplatter,
    dispose: () => textures.forEach((t) => t.dispose()),
  };
}
