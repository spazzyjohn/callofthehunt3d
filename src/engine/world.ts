import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OUTPOST_LOCATIONS } from '../data/missions';
import { GraphicsSettings, WeatherState } from '../types/game';
import { LodgeBoxCollider, LodgeInteractTarget } from './lodge';
import {
  distanceToRiver,
  distanceToTrail,
  groundHeightAt,
  groundNormalAt,
  HALF_WORLD,
  isTrainingRangeArea,
  LODGE_GROUND_Y,
  WATER_LEVEL,
  WORLD_SIZE,
} from './terrain';
import { ProceduralTexturePack } from './textures';

import { setAnimalMaterialsQuality } from './animals';

export interface TreeObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface WorldHandles {
  scene: THREE.Scene;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  moonLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  waterMesh: THREE.Mesh;
  rainPoints: THREE.Points;
  starsPoints: THREE.Points;
  windUniform: { value: number };
  timeUniform: { value: number };
  treeObstacles: TreeObstacle[];
  outpostColliders: LodgeBoxCollider[];
  outpostInteractTargets: LodgeInteractTarget[];
  outpostFloors: { minX: number; maxX: number; minZ: number; maxZ: number; y: number }[];
  updateEnvironment: (
    timeOfDayMinutes: number,
    weather: WeatherState,
    dt: number,
    playerPos: THREE.Vector3,
    lightningFlash: number
  ) => void;
  applyGraphicsSettings: (
    settings: GraphicsSettings,
    renderer: THREE.WebGLRenderer,
    isSoftwareGl: boolean,
    camera?: THREE.PerspectiveCamera
  ) => void;
  dispose: () => void;
}

function safeMerge(parts: THREE.BufferGeometry[], keepUv = false): THREE.BufferGeometry {
  const normalized = parts.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g.clone();
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
    if (!keepUv && nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
    return nonIdx;
  });
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  return merged || parts[0];
}

function buildCrossedGrassTuftGeometry(): THREE.BufferGeometry {
  // 5 arched, multi-segment grass blades with root-to-tip vertex color gradient for lush realism
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const bladeCount = 5;

  for (let b = 0; b < bladeCount; b++) {
    const a = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.28;
    const ox = Math.cos(a) * 0.055;
    const oz = Math.sin(a) * 0.055;
    const h = 0.54 + (b % 3) * 0.11;
    const w0 = 0.055;
    const w1 = 0.032;
    const cos = Math.cos(a + Math.PI * 0.5);
    const sin = Math.sin(a + Math.PI * 0.5);
    const leanX = Math.cos(a) * (0.12 + (b % 2) * 0.05);
    const leanZ = Math.sin(a) * (0.12 + (b % 2) * 0.05);

    const p0L = [ox - cos * w0, 0, oz - sin * w0];
    const p0R = [ox + cos * w0, 0, oz + sin * w0];
    const p1L = [ox + leanX * 0.35 - cos * w1, h * 0.52, oz + leanZ * 0.35 - sin * w1];
    const p1R = [ox + leanX * 0.35 + cos * w1, h * 0.52, oz + leanZ * 0.35 + sin * w1];
    const pTip = [ox + leanX, h, oz + leanZ];

    // Lower quad (2 triangles)
    positions.push(...p0L, ...p0R, ...p1R, ...p0L, ...p1R, ...p1L);
    // Upper tip triangle
    positions.push(...p1L, ...p1R, ...pTip);

    const nx = Math.cos(a) * 0.25;
    const nz = Math.sin(a) * 0.25;
    for (let k = 0; k < 9; k++) normals.push(nx, 0.94, nz);

    // Root-to-tip AO darkening (0.48 at root -> 0.84 mid -> 1.08 tip)
    const c0 = [0.46, 0.52, 0.44];
    const c1 = [0.84, 0.88, 0.78];
    const c2 = [1.06, 1.08, 0.92];
    colors.push(...c0, ...c0, ...c1, ...c0, ...c1, ...c1, ...c1, ...c1, ...c2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function buildFernClumpGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const fronds = 7;

  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + (f % 2) * 0.22;
    const len = 0.72 + (f % 3) * 0.14;
    const lift = 0.42 + (f % 2) * 0.12;
    const dirX = Math.cos(a);
    const dirZ = Math.sin(a);
    const sideX = -dirZ;
    const sideZ = dirX;

    const p0L = [-sideX * 0.04, 0.02, -sideZ * 0.04];
    const p0R = [sideX * 0.04, 0.02, sideZ * 0.04];
    const p1L = [dirX * len * 0.45 - sideX * 0.13, lift * 0.85, dirZ * len * 0.45 - sideZ * 0.13];
    const p1R = [dirX * len * 0.45 + sideX * 0.13, lift * 0.85, dirZ * len * 0.45 + sideZ * 0.13];
    const p2L = [dirX * len * 0.82 - sideX * 0.07, lift * 0.72, dirZ * len * 0.82 - sideZ * 0.07];
    const p2R = [dirX * len * 0.82 + sideX * 0.07, lift * 0.72, dirZ * len * 0.82 + sideZ * 0.07];
    const pTip = [dirX * len, lift * 0.34, dirZ * len];

    positions.push(
      ...p0L, ...p0R, ...p1R, ...p0L, ...p1R, ...p1L,
      ...p1L, ...p1R, ...p2R, ...p1L, ...p2R, ...p2L,
      ...p2L, ...p2R, ...pTip
    );
    for (let k = 0; k < 15; k++) normals.push(dirX * 0.2, 0.96, dirZ * 0.2);

    const c0 = [0.36, 0.48, 0.28];
    const c1 = [0.68, 0.82, 0.46];
    const c2 = [0.88, 0.96, 0.58];
    const c3 = [1.0, 1.05, 0.68];
    colors.push(
      ...c0, ...c0, ...c1, ...c0, ...c1, ...c1,
      ...c1, ...c1, ...c2, ...c1, ...c2, ...c2,
      ...c2, ...c2, ...c3
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function sculptBoughTier(radius: number, height: number, radialSegs: number, heightSegs: number, twist: number, ty: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, height, radialSegs, heightSegs);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const r = Math.hypot(vx, vz);
    if (r > 0.02) {
      const ang = Math.atan2(vz, vx);
      const branchLobe = 1 + Math.sin(ang * 7 + twist) * 0.16 + Math.cos(ang * 13 - twist) * 0.07;
      const droop = -Math.pow(r / Math.max(0.1, radius), 1.6) * 0.24 * (0.5 + 0.5 * Math.cos(ang * 7 + twist));
      pos.setXYZ(i, vx * branchLobe, vy + droop, vz * branchLobe);
    }
  }
  g.computeVertexNormals();
  g.rotateY(twist);
  g.translate(0, ty, 0);
  return g;
}

function buildLowPolyBirdGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0, 0, 0.24, -0.58, 0.08, -0.05, 0, 0, -0.18,
    0, 0, 0.24, 0, 0, -0.18, 0.58, 0.08, -0.05,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export function buildWildernessWorld(
  renderer: THREE.WebGLRenderer,
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean
): WorldHandles {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x88b0c7);
  scene.fog = new THREE.FogExp2(0x95b8cc, 0.0021);

  // Subtle environment reflections (calm natural daylight, zero metallic/plastic glare)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.18;
  pmrem.dispose();

  const windUniform = { value: 3.5 };
  const timeUniform = { value: 0 };
  const qualityUniform = { value: 2.0 };
  const camPosUniform = { value: new THREE.Vector3() };
  const foliageCullUniform = { value: 92.0 };
  const waterWaveUniform = { value: 1.0 };
  const atmosUniform = { value: 1.0 };
  let activeQuality: GraphicsSettings['quality'] = 'high';
  let activeAtmos: GraphicsSettings['atmosphericLighting'] = 'enhanced';
  let activeWater: GraphicsSettings['waterQuality'] = 'reflective';
  let activeDrawDistance = 190;

  // 1. Balanced Natural Outdoor Lighting Rig (Warm Sun + Soft Sky/Earth Fill + Subtle Rim)
  const hemiLight = new THREE.HemisphereLight(0x88b0d4, 0x2b251c, 0.38);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffdfb4, 1.24);
  sunLight.position.set(125, 145, 90);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(1280, 1280);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 360;
  const d = 76;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.radius = 2.1;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Subtle atmospheric sky fill (castShadow=false, gentle rim without over-bright highlights)
  const rimLight = new THREE.DirectionalLight(0x88afd4, 0.18);
  rimLight.position.set(-110, 75, -80);
  rimLight.castShadow = false;
  scene.add(rimLight);
  scene.add(rimLight.target);

  const moonLight = new THREE.DirectionalLight(0x7d9ed4, 0.0);
  moonLight.position.set(-95, 115, -75);
  scene.add(moonLight);

  // 2. Procedural Atmospheric Sky Dome (calm Rayleigh sky gradient + gentle sun halo)
  const skyUniforms = {
    uHorizonColor: { value: new THREE.Color(0x9eb9c9) },
    uZenithColor: { value: new THREE.Color(0x416c94) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xffe1b5) },
    uDaylight: { value: 1.0 },
    uAtmosTier: atmosUniform,
  };
  const skyGeo = new THREE.SphereGeometry(185, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uHorizonColor;
      uniform vec3 uZenithColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uDaylight;
      uniform float uAtmosTier;
      varying vec3 vLocalPos;
      void main() {
        vec3 dir = normalize(vLocalPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.56));
        float horizonBand = pow(1.0 - h, 4.0) * (0.09 + uAtmosTier * 0.04) * uDaylight;
        col = mix(col, uHorizonColor * 1.08, horizonBand);
        float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
        float mieHalo = pow(sunDot, 5.0) * (0.08 + uAtmosTier * 0.04) * uDaylight;
        float glow = pow(sunDot, 22.0) * (0.18 + uAtmosTier * 0.08) * uDaylight;
        float disc = smoothstep(0.997, 0.9993, sunDot) * uDaylight;
        col += uSunColor * (mieHalo + glow + disc * 0.68);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -10;
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // 2b. Stars Dome for night sky
  const starCount = 720;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.15 + Math.random() * 0.85);
    const r = 175;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xeef5ff,
    size: 0.72,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const starsPoints = new THREE.Points(starGeo, starMat);
  starsPoints.renderOrder = -9;
  starsPoints.frustumCulled = false;
  scene.add(starsPoints);

  // 2c. Drifting Cloud Fleet (kept inside compact horizon span so visible with lower drawDistance)
  const p1 = new THREE.IcosahedronGeometry(7.2, 1);
  p1.scale(1.45, 0.62, 0.95);
  const p2 = new THREE.IcosahedronGeometry(5.2, 1);
  p2.translate(-5.6, -0.6, 0.6);
  p2.scale(1.15, 0.62, 0.95);
  const p3 = new THREE.IcosahedronGeometry(4.8, 1);
  p3.translate(5.8, -0.7, -0.4);
  p3.scale(1.15, 0.6, 0.9);
  const cloudGeo = safeMerge([p1, p2, p3]);
  p1.dispose();
  p2.dispose();
  p3.dispose();

  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xebeef2,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.84,
    fog: false,
  });
  const cloudCount = 36;
  const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
  cloudInst.frustumCulled = false;
  const cloudData: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; speed: number }[] = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < cloudCount; i++) {
    const cx = (Math.random() - 0.5) * 680;
    const cz = (Math.random() - 0.5) * 680;
    const cy = 88 + Math.random() * 38;
    const sx = 1.2 + Math.random() * 1.65;
    const sy = 0.65 + Math.random() * 0.4;
    const sz = 0.95 + Math.random() * 1.1;
    const ry = Math.random() * Math.PI * 2;
    cloudData.push({ x: cx, y: cy, z: cz, sx, sy, sz, ry, speed: 0.75 + Math.random() * 0.6 });
    dummy.position.set(cx, cy, cz);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    cloudInst.setMatrixAt(i, dummy.matrix);
  }
  cloudInst.instanceMatrix.needsUpdate = true;
  scene.add(cloudInst);

  // 3. High-Resolution Smooth-Shaded Terrain with Analytic Normals & World-Space Micro-Detail Shader
  const segs = 300;
  const terrainGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const normals = new Float32Array(posAttr.count * 3);

  const cForestFloor = new THREE.Color(0x234424);
  const cDeepPine = new THREE.Color(0x1b361d);
  const cSunMeadow = new THREE.Color(0x476a2c);
  const cGoldenMeadow = new THREE.Color(0x656f32);
  const cTrailEarth = new THREE.Color(0x695036);
  const cShoreSand = new THREE.Color(0x8a7858);
  const cMarshMoss = new THREE.Color(0x2f482b);
  const cSlateRock = new THREE.Color(0x52585c);
  const cAlpineSnow = new THREE.Color(0xd2dce3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = groundHeightAt(vx, vz);
    posAttr.setY(i, vy);

    const [nx, ny, nz] = groundNormalAt(vx, vz);
    normals[i * 3] = nx;
    normals[i * 3 + 1] = ny;
    normals[i * 3 + 2] = nz;

    const trailD = distanceToTrail(vx, vz);
    const dLake = Math.hypot(vx - 175, vz + 145);
    const dMarsh = Math.hypot(vx - 25, vz + 315);
    const patch = Math.sin(vx * 0.026) * Math.cos(vz * 0.024) * 0.5 + 0.5;

    if (vy < WATER_LEVEL + 0.68) {
      cTmp.copy(cShoreSand).lerp(cTrailEarth, dMarsh < 95 ? 0.58 : 0.25);
    } else if (vy > 28 && ny > 0.72) {
      cTmp.copy(cSlateRock).lerp(cAlpineSnow, Math.min(0.92, (vy - 28) / 14));
    } else if (ny < 0.84 || vy > 19) {
      cTmp.copy(cSlateRock);
    } else if (trailD < 3.1) {
      const t = Math.max(0, 1 - trailD / 3.1);
      cTmp.copy(cSunMeadow).lerp(cTrailEarth, t * 0.92);
    } else if (dMarsh < 96) {
      cTmp.copy(cMarshMoss).lerp(cDeepPine, patch * 0.45);
    } else if (vx < -24 && vz < 55) {
      cTmp.copy(cDeepPine).lerp(cForestFloor, patch * 0.65);
    } else if (dLake > 102) {
      cTmp.copy(cSunMeadow).lerp(cGoldenMeadow, patch * 0.55);
    } else {
      cTmp.copy(cSunMeadow).lerp(cForestFloor, 0.28);
    }

    const jitter = Math.sin(vx * 0.14) * Math.cos(vz * 0.16) * 0.026;
    colors[i * 3] = Math.min(1, Math.max(0, cTmp.r + jitter));
    colors[i * 3 + 1] = Math.min(1, Math.max(0, cTmp.g + jitter));
    colors[i * 3 + 2] = Math.min(1, Math.max(0, cTmp.b + jitter));
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  terrainGeo.computeTangents();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrainGrass,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    vertexColors: true,
    flatShading: false,
    roughness: 0.95,
    metalness: 0.0,
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uQualityTier = qualityUniform;
    shader.vertexShader =
      `varying vec3 vTerrainWorld;\nvarying vec3 vTerrainNorm;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainWorld = position;
        vTerrainNorm = normal;`
      );
    shader.fragmentShader =
      `uniform float uQualityTier;\nvarying vec3 vTerrainWorld;\nvarying vec3 vTerrainNorm;\n` +
      `float tHash21(vec2 p) {\n` +
      `  p = fract(p * vec2(123.34, 456.21));\n` +
      `  p += dot(p, p + 45.32);\n` +
      `  return fract(p.x * p.y);\n` +
      `}\n` +
      `float tNoise(vec2 p) {\n` +
      `  vec2 i = floor(p);\n` +
      `  vec2 f = fract(p);\n` +
      `  f = f * f * (3.0 - 2.0 * f);\n` +
      `  float a = tHash21(i);\n` +
      `  float b = tHash21(i + vec2(1.0, 0.0));\n` +
      `  float c = tHash21(i + vec2(0.0, 1.0));\n` +
      `  float d = tHash21(i + vec2(1.0, 1.0));\n` +
      `  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);\n` +
      `}\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          if (uQualityTier > 0.5) {
            float camDist = length(vViewPosition);
            float nearFade = smoothstep(74.0, 8.0, camDist);

            // Smooth natural woodland loam, meadow moss, and weathered soil modulation (zero pixel crawl)
            float nMacro = tNoise(vTerrainWorld.xz * 0.22);
            float nMid = tNoise(vTerrainWorld.xz * 0.92);
            float nFine = uQualityTier > 1.5 ? tNoise(vTerrainWorld.xz * 2.8) : 0.5;

            float organicContrast = (nMacro - 0.5) * 0.14 + (nMid - 0.5) * 0.11 * (0.45 + 0.55 * nearFade);
            float gritDetail = (nFine - 0.5) * 0.08 * nearFade;
            vec3 turfShade = diffuseColor.rgb * (1.0 + organicContrast + gritDetail);

            // Soft organic fallen pine-needle / dry earth patches under canopy
            float drySpeck = smoothstep(0.62, 0.88, nMid) * nearFade * 0.12;
            turfShade = mix(turfShade, vec3(0.32, 0.26, 0.19), drySpeck * (1.0 - smoothstep(0.24, 0.52, diffuseColor.g)));

            // Smooth weathered granite/slate strata on steep slopes
            float slopeAmt = smoothstep(0.86, 0.65, vTerrainNorm.y);
            float rockFbm = tNoise(vec2(vTerrainWorld.x + vTerrainWorld.z, vTerrainWorld.y * 2.0) * 0.65) * 0.62
                          + tNoise(vec2(vTerrainWorld.x - vTerrainWorld.z, vTerrainWorld.y * 3.8) * 1.45) * 0.38;
            float crack = smoothstep(0.28, 0.12, abs(rockFbm - 0.5));
            vec3 rockCol = vec3(0.33, 0.35, 0.36) * (0.84 + rockFbm * 0.28 - crack * 0.14);

            diffuseColor.rgb = mix(turfShade, rockCol, slopeAmt * 0.78);
            if (uQualityTier > 2.5) {
              float shoreWet = 1.0 - smoothstep(${WATER_LEVEL.toFixed(1)}, ${(WATER_LEVEL + 0.85).toFixed(2)}, vTerrainWorld.y);
              diffuseColor.rgb *= (1.0 - shoreWet * 0.24);
            }
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (uQualityTier > 1.5) {
            float shoreWetR = 1.0 - smoothstep(${WATER_LEVEL.toFixed(1)}, ${(WATER_LEVEL + 0.85).toFixed(2)}, vTerrainWorld.y);
            roughnessFactor = mix(roughnessFactor, 0.52, shoreWetR * 0.8);
          }`
        );
  };
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 4. Reflective Animated Water (Heron Lake, Duckponds & Mossbrook River)
  const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 84, 84);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e5c6b,
    roughness: 0.1,
    metalness: 0.12,
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    reflectivity: 0.92,
    transparent: true,
    opacity: 0.86,
  });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uWaterWaves = waterWaveUniform;
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWaterWaves;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (uWaterWaves > 0.5) {
          transformed.y += sin(position.x * 0.16 + uTime * 1.4) * 0.045 + cos(position.z * 0.18 + uTime * 1.1) * 0.045;
        }`
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = true;
  scene.add(waterMesh);

  // 5. Wooden Bridge over Mossbrook River (connecting South Trail)
  const bridgeX = -25;
  const bridgeZ = 128 + Math.sin(bridgeX * 0.014) * 38 + Math.cos(bridgeX * 0.007) * 22;
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(bridgeX, WATER_LEVEL + 1.15, bridgeZ);
  const bridgeDeckMat = new THREE.MeshStandardMaterial({ map: textures.woodPlank, roughness: 0.82 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.3, 26), bridgeDeckMat);
  deck.castShadow = !isSoftwareGl;
  deck.receiveShadow = true;
  bridgeGroup.add(deck);
  for (const side of [-2.35, 2.35]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 26), bridgeDeckMat);
    rail.position.set(side, 0.95, 0);
    bridgeGroup.add(rail);
    for (let pz = -11; pz <= 11; pz += 4.4) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.3, 0.22), bridgeDeckMat);
      post.position.set(side, 0.45, pz);
      bridgeGroup.add(post);
    }
  }
  scene.add(bridgeGroup);

  // Wind sway + GPU instance distance culling + High/Ultra leaf sun-backlighting shader helper
  const applyWindSway = (
    mat: THREE.MeshStandardMaterial,
    amplitude: number,
    backlightStrength = 0,
    cullByDist = false
  ) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.uniforms.uWind = windUniform;
      shader.uniforms.uQualityTier = qualityUniform;
      shader.uniforms.uSunDir = skyUniforms.uSunDir;
      shader.uniforms.uCamPos = camPosUniform;
      shader.uniforms.uFoliageDist = foliageCullUniform;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nuniform vec3 uCamPos;\nuniform float uFoliageDist;\nvarying vec3 vLeafWorldDir;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float swayAmt = max(0.0, position.y) * ${amplitude.toFixed(4)};
          vec4 worldInstPos = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            worldInstPos = instanceMatrix * worldInstPos;
          #endif
          ${
            cullByDist
              ? `float instDist = length(worldInstPos.xyz - uCamPos);
                 float distScale = 1.0 - smoothstep(uFoliageDist * 0.72, uFoliageDist, instDist);
                 transformed *= distScale;`
              : ''
          }
          float phase = worldInstPos.x * 0.25 + worldInstPos.z * 0.21 + uTime * (1.25 + uWind * 0.18);
          transformed.x += sin(phase) * swayAmt * (0.22 + uWind * 0.08);
          transformed.z += cos(phase * 0.8) * swayAmt * (0.16 + uWind * 0.06);
          vLeafWorldDir = worldInstPos.xyz - cameraPosition;`
        );
      if (backlightStrength > 0) {
        shader.fragmentShader =
          `uniform float uQualityTier;\nuniform vec3 uSunDir;\nvarying vec3 vLeafWorldDir;\n` +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            if (uQualityTier > 1.5 && uSunDir.y > 0.02) {
              vec3 viewRay = normalize(vLeafWorldDir);
              float sss = pow(max(0.0, dot(viewRay, normalize(uSunDir))), 3.0);
              float tierScale = uQualityTier > 2.5 ? 1.0 : 0.62;
              diffuseColor.rgb += vec3(0.18, 0.24, 0.07) * sss * ${backlightStrength.toFixed(2)} * tierScale;
            }`
          );
      }
    };
  };

  // 6. More Realistic Pines, Spruces & Birches/Aspens (higher segment counts, textured boughs, smooth crowns)
  const treeObstacles: TreeObstacle[] = [];
  const pinePositions: { x: number; y: number; z: number; s: number; ry: number }[] = [];
  const birchPositions: { x: number; y: number; z: number; s: number; ry: number }[] = [];

  for (let i = 0; i < 3100; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 38 + Math.sqrt(Math.random()) * 515;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    if (Math.abs(tx) > HALF_WORLD - 30 || Math.abs(tz) > HALF_WORLD - 30) continue;

    if (Math.hypot(tx, tz) < 35) continue;
    if (isTrainingRangeArea(tx, tz)) continue;
    // Keep clear of all outpost clearings
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(tx - op.x, tz - op.z) < 14)) continue;
    if (distanceToTrail(tx, tz) < 4.8) continue;
    if (distanceToRiver(tx, tz) < 13) continue;

    const ty = groundHeightAt(tx, tz);
    if (ty < WATER_LEVEL + 0.55 || ty > 26.5) continue;
    const [, ny] = groundNormalAt(tx, tz);
    if (ny < 0.81) continue;

    const inMeadow = Math.hypot(tx + 185, tz - 185) < 92 && Math.random() < 0.85;
    if (inMeadow) continue;

    const scale = 0.84 + Math.random() * 0.72;
    const ry = Math.random() * Math.PI * 2;

    if (Math.random() < 0.72) {
      pinePositions.push({ x: tx, y: ty, z: tz, s: scale, ry });
    } else {
      birchPositions.push({ x: tx, y: ty, z: tz, s: scale, ry });
    }
    treeObstacles.push({ x: tx, z: tz, radius: 0.56 * scale });
  }

  // Sculpted Pines: crisp low/med cone tiers vs organic bough-lobed High/Ultra spruce geometry
  const pineTrunkGeo = new THREE.CylinderGeometry(0.13, 0.38, 5.4, 12);
  pineTrunkGeo.translate(0, 2.7, 0);
  const pineTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0x5c4230,
    roughness: 0.92,
  });

  const c1 = new THREE.ConeGeometry(2.45, 3.1, 9, 1);
  c1.translate(0.06, 3.6, 0.04);
  const c2 = new THREE.ConeGeometry(2.05, 2.8, 9, 1);
  c2.rotateY(0.32);
  c2.translate(-0.05, 5.1, -0.04);
  const c3 = new THREE.ConeGeometry(1.65, 2.5, 8, 1);
  c3.rotateY(0.75);
  c3.translate(0.04, 6.5, 0.05);
  const c4 = new THREE.ConeGeometry(1.2, 2.2, 8, 1);
  c4.rotateY(1.1);
  c4.translate(-0.03, 7.8, -0.02);
  const c5 = new THREE.ConeGeometry(0.72, 1.9, 8, 1);
  c5.rotateY(1.6);
  c5.translate(0, 9.0, 0);
  const pineCanopyLowGeo = safeMerge([c1, c2, c3, c4, c5], true);
  [c1, c2, c3, c4, c5].forEach((g) => g.dispose());

  // High & Ultra: 6 dense drooping scalloped bough tiers (16 radial segments x 3 height rings)
  const h1 = sculptBoughTier(2.65, 2.8, 16, 3, 0.1, 3.5);
  const h2 = sculptBoughTier(2.3, 2.6, 16, 3, 0.65, 4.75);
  const h3 = sculptBoughTier(1.92, 2.4, 16, 3, 1.25, 5.95);
  const h4 = sculptBoughTier(1.52, 2.2, 14, 3, 1.9, 7.1);
  const h5 = sculptBoughTier(1.1, 1.95, 14, 2, 2.5, 8.2);
  const h6 = sculptBoughTier(0.65, 1.75, 12, 2, 3.1, 9.25);
  const pineCanopyHighGeo = safeMerge([h1, h2, h3, h4, h5, h6], true);
  [h1, h2, h3, h4, h5, h6].forEach((g) => g.dispose());

  const pineLeafMat = new THREE.MeshStandardMaterial({
    map: textures.foliagePine,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    color: 0x2f5a31,
    roughness: 0.85,
  });
  applyWindSway(pineLeafMat, 0.036, 0.75);

  let mTrunk: THREE.InstancedMesh | null = null;
  let mCanopy: THREE.InstancedMesh | null = null;
  if (pinePositions.length > 0) {
    mTrunk = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, pinePositions.length);
    mCanopy = new THREE.InstancedMesh(pineCanopyHighGeo, pineLeafMat, pinePositions.length);
    mTrunk.castShadow = !isSoftwareGl;
    mCanopy.castShadow = !isSoftwareGl;
    mCanopy.receiveShadow = true;

    const tint = new THREE.Color();
    pinePositions.forEach((p, idx) => {
      dummy.position.set(p.x, p.y - 0.15, p.z);
      dummy.rotation.set(0, p.ry, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      mTrunk!.setMatrixAt(idx, dummy.matrix);
      mCanopy!.setMatrixAt(idx, dummy.matrix);

      if (idx % 5 === 0) {
        tint.setHSL(0.4 + (idx % 3) * 0.02, 0.3, 0.25 + (idx % 4) * 0.03);
      } else {
        tint.setHSL(0.32 + (idx % 6) * 0.012, 0.35, 0.24 + (idx % 5) * 0.03);
      }
      mCanopy!.setColorAt(idx, tint);
    });
    [mTrunk, mCanopy].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
      scene.add(m);
    });
  }

  // Birches & Aspens (12-segment forked trunks + low-poly vs High/Ultra organic ruffled leaf crowns)
  const btMain = new THREE.CylinderGeometry(0.11, 0.23, 5.0, 12);
  btMain.translate(0, 2.5, 0);
  const btFork = new THREE.CylinderGeometry(0.06, 0.1, 2.3, 9);
  btFork.rotateZ(-0.46);
  btFork.translate(0.52, 4.0, 0.16);
  const btFork2 = new THREE.CylinderGeometry(0.05, 0.09, 1.8, 8);
  btFork2.rotateZ(0.42);
  btFork2.rotateX(0.2);
  btFork2.translate(-0.42, 4.2, -0.18);
  const birchTrunkGeo = safeMerge([btMain, btFork, btFork2], true);
  btMain.dispose();
  btFork.dispose();
  btFork2.dispose();

  const birchTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.barkBirch,
    color: 0xe3dfd2,
    roughness: 0.85,
  });

  const buildBirchCrown = (detail: number, ruff: boolean) => {
    const specs: [number, number, number, number, number, number, number][] = [
      [1.55, -0.2, 5.4, 0, 1.12, 1.15, 1.0],
      [1.22, 0.82, 4.9, 0.35, 1, 1, 1],
      [1.12, -0.55, 6.25, -0.45, 1, 1, 1],
      [0.92, 0.2, 6.5, 0.45, 1, 1, 1],
    ];
    if (ruff) {
      specs.push([0.98, 0.52, 5.8, -0.55, 1.05, 0.9, 1.05]);
      specs.push([0.85, -0.78, 5.0, 0.45, 1.0, 0.95, 1.0]);
    }
    const parts = specs.map(([r, tx, ty, tz, sx, sy, sz], idx) => {
      const g = new THREE.IcosahedronGeometry(r, detail);
      if (ruff) {
        const p = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const d = 1 + Math.sin(x * 3.8 + idx) * 0.14 + Math.cos(z * 4.2 - y * 3.1) * 0.12;
          p.setXYZ(i, x * d, y * d, z * d);
        }
        g.computeVertexNormals();
      }
      g.scale(sx, sy, sz);
      g.translate(tx, ty, tz);
      return g;
    });
    const merged = safeMerge(parts, true);
    parts.forEach((g) => g.dispose());
    return merged;
  };
  const birchCrownLowGeo = buildBirchCrown(0, false);
  const birchCrownHighGeo = buildBirchCrown(2, true);

  const birchLeafMat = new THREE.MeshStandardMaterial({
    map: textures.foliageLeaf,
    color: 0xffffff,
    roughness: 0.8,
  });
  applyWindSway(birchLeafMat, 0.048, 0.95);

  let bTrunk: THREE.InstancedMesh | null = null;
  let bCrown: THREE.InstancedMesh | null = null;
  if (birchPositions.length > 0) {
    bTrunk = new THREE.InstancedMesh(birchTrunkGeo, birchTrunkMat, birchPositions.length);
    bCrown = new THREE.InstancedMesh(birchCrownHighGeo, birchLeafMat, birchPositions.length);
    bTrunk.castShadow = !isSoftwareGl;
    bCrown.castShadow = !isSoftwareGl;
    bCrown.receiveShadow = true;

    const tint = new THREE.Color();
    birchPositions.forEach((p, idx) => {
      dummy.position.set(p.x, p.y - 0.15, p.z);
      dummy.rotation.set(0, p.ry, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      bTrunk!.setMatrixAt(idx, dummy.matrix);
      bCrown!.setMatrixAt(idx, dummy.matrix);

      if (idx % 5 < 2) {
        tint.setHSL(0.1 + (idx % 4) * 0.015, 0.65, 0.41 + (idx % 3) * 0.04);
      } else {
        tint.setHSL(0.25 + (idx % 5) * 0.018, 0.44, 0.33 + (idx % 3) * 0.04);
      }
      bCrown!.setColorAt(idx, tint);
    });
    [bTrunk, bCrown].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
      scene.add(m);
    });
  }

  // 7. Detailed Sculpted Boulders, Bushes & Fallen Logs
  const rockGeo = new THREE.IcosahedronGeometry(1, 2);
  const rockPosAttr = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rockPosAttr.count; i++) {
    const vx = rockPosAttr.getX(i);
    const vy = rockPosAttr.getY(i);
    const vz = rockPosAttr.getZ(i);
    const disp = 1 + Math.sin(vx * 3.4 + vy * 2.1) * 0.14 + Math.cos(vz * 2.9 - vx * 1.7) * 0.11;
    rockPosAttr.setXYZ(i, vx * disp, vy * disp * 0.85, vz * disp);
  }
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.terrainRock,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: 0xd0d4d2,
    roughness: 0.88,
  });
  const rockCount = 380;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.castShadow = !isSoftwareGl;
  rockInst.receiveShadow = true;
  let rPlaced = 0;
  const rTint = new THREE.Color();
  for (let i = 0; i < rockCount * 2 && rPlaced < rockCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 24 + Math.random() * 510;
    const rx = Math.cos(a) * dist;
    const rz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(rx - op.x, rz - op.z) < 12)) continue;
    if (isTrainingRangeArea(rx, rz)) continue;
    const ry = groundHeightAt(rx, rz);
    if (ry < WATER_LEVEL - 0.25) continue;
    const s = 0.65 + Math.random() * 2.2;
    dummy.position.set(rx, ry - s * 0.28, rz);
    dummy.rotation.set(Math.random() * 2, Math.random() * 6, Math.random() * 2);
    dummy.scale.set(s * (0.9 + Math.random() * 0.5), s * 0.68, s * (0.9 + Math.random() * 0.5));
    dummy.updateMatrix();
    rockInst.setMatrixAt(rPlaced, dummy.matrix);
    const shade = 0.42 + Math.random() * 0.14;
    rTint.setRGB(shade, shade * 1.02, shade * 1.05);
    rockInst.setColorAt(rPlaced, rTint);
    rPlaced++;
  }
  rockInst.count = rPlaced;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  scene.add(rockInst);

  // Fallen Logs
  const logGeo = new THREE.CylinderGeometry(0.22, 0.28, 4.4, 12);
  logGeo.rotateZ(Math.PI / 2);
  const logInst = new THREE.InstancedMesh(logGeo, pineTrunkMat, 140);
  let logPlaced = 0;
  for (let i = 0; i < 240 && logPlaced < 140; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 36 + Math.random() * 460;
    const lx = Math.cos(a) * dist;
    const lz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(lx - op.x, lz - op.z) < 12)) continue;
    if (isTrainingRangeArea(lx, lz)) continue;
    const ly = groundHeightAt(lx, lz);
    if (ly < WATER_LEVEL + 0.5 || ly > 19) continue;
    dummy.position.set(lx, ly + 0.14, lz);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    dummy.scale.setScalar(0.8 + Math.random() * 0.5);
    dummy.updateMatrix();
    logInst.setMatrixAt(logPlaced++, dummy.matrix);
  }
  logInst.count = logPlaced;
  logInst.instanceMatrix.needsUpdate = true;
  logInst.computeBoundingSphere();
  scene.add(logInst);

  // Multi-Lobe Shrubs & Berry Bushes (low-poly vs High/Ultra organic ruffled leaf thickets)
  const buildBushGeo = (detail: number, ruff: boolean) => {
    const specs: [number, number, number, number][] = [
      [0.68, 0, 0.42, 0],
      [0.52, 0.45, 0.32, 0.22],
      [0.48, -0.42, 0.3, -0.2],
    ];
    if (ruff) {
      specs.push([0.44, 0.2, 0.48, -0.35]);
      specs.push([0.4, -0.25, 0.28, 0.38]);
    }
    const parts = specs.map(([r, tx, ty, tz], idx) => {
      const g = new THREE.IcosahedronGeometry(r, detail);
      if (ruff) {
        const p = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const d = 1 + Math.sin(x * 5.2 + idx) * 0.16 + Math.cos(z * 4.8 + y * 4.0) * 0.14;
          p.setXYZ(i, x * d, y * d, z * d);
        }
        g.computeVertexNormals();
      }
      g.translate(tx, ty, tz);
      return g;
    });
    const merged = safeMerge(parts, true);
    parts.forEach((g) => g.dispose());
    return merged;
  };
  const bushLowGeo = buildBushGeo(0, false);
  const bushHighGeo = buildBushGeo(2, true);

  const bushMat = new THREE.MeshStandardMaterial({
    map: textures.foliageLeaf,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.3, 0.3),
    color: 0xffffff,
    roughness: 0.85,
  });
  applyWindSway(bushMat, 0.065, 0.85);
  const bushCount = 920;
  const bushInst = new THREE.InstancedMesh(bushHighGeo, bushMat, bushCount);
  bushInst.castShadow = !isSoftwareGl;
  bushInst.receiveShadow = true;
  let bushPlaced = 0;
  const bTint = new THREE.Color();
  for (let i = 0; i < bushCount * 2 && bushPlaced < bushCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 22 + Math.random() * 485;
    const bx = Math.cos(a) * dist;
    const bz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(bx - op.x, bz - op.z) < 11)) continue;
    if (isTrainingRangeArea(bx, bz)) continue;
    if (distanceToTrail(bx, bz) < 3.4) continue;
    const by = groundHeightAt(bx, bz);
    if (by < WATER_LEVEL + 0.25 || by > 21) continue;
    const s = 0.65 + Math.random() * 0.92;
    dummy.position.set(bx, by - 0.08, bz);
    dummy.rotation.set(0, Math.random() * 6.28, 0);
    dummy.scale.set(s * 1.15, s * 0.85, s * 1.15);
    dummy.updateMatrix();
    bushInst.setMatrixAt(bushPlaced, dummy.matrix);
    bTint.setHSL(0.24 + Math.random() * 0.07, 0.38, 0.26 + Math.random() * 0.1);
    bushInst.setColorAt(bushPlaced, bTint);
    bushPlaced++;
  }
  bushInst.count = bushPlaced;
  bushInst.instanceMatrix.needsUpdate = true;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  bushInst.computeBoundingSphere();
  scene.add(bushInst);

  // 7b. Lush Forest Ferns (scales strongly in High & Ultra for realistic forest floor depth)
  const fernGeo = buildFernClumpGeometry();
  const fernMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  applyWindSway(fernMat, 0.14, 0.95, true);
  const fernCount = 1550;
  const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
  let fernPlaced = 0;
  const fernTint = new THREE.Color();
  for (let i = 0; i < fernCount * 2 && fernPlaced < fernCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 20 + Math.sqrt(Math.random()) * 430;
    const fx = Math.cos(a) * dist;
    const fz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(fx - op.x, fz - op.z) < 9)) continue;
    if (isTrainingRangeArea(fx, fz)) continue;
    if (distanceToTrail(fx, fz) < 2.8) continue;
    const fy = groundHeightAt(fx, fz);
    if (fy < WATER_LEVEL + 0.3 || fy > 19) continue;
    const s = 0.75 + Math.random() * 0.85;
    dummy.position.set(fx, fy - 0.04, fz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    fernInst.setMatrixAt(fernPlaced, dummy.matrix);
    fernTint.setHSL(0.25 + Math.random() * 0.05, 0.44, 0.31 + Math.random() * 0.1);
    fernInst.setColorAt(fernPlaced, fernTint);
    fernPlaced++;
  }
  fernInst.count = fernPlaced;
  fernInst.instanceMatrix.needsUpdate = true;
  if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
  fernInst.computeBoundingSphere();
  scene.add(fernInst);

  // 8. Curved 5-Blade Grass Tufts with Root-to-Tip Shading + Wildflowers
  const grassTuftGeo = buildCrossedGrassTuftGeometry();
  const grassTuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.84,
    side: THREE.DoubleSide,
  });
  applyWindSway(grassTuftMat, 0.24, 0.65, true);

  const grassCount = 14000;
  const grassInst = new THREE.InstancedMesh(grassTuftGeo, grassTuftMat, grassCount);

  const wildGeo = new THREE.DodecahedronGeometry(0.095, 0);
  wildGeo.translate(0, 0.44, 0);
  const wildMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 });
  applyWindSway(wildMat, 0.24, 0.5, true);
  const wildCount = 1150;
  const wildInst = new THREE.InstancedMesh(wildGeo, wildMat, wildCount);

  let gPlaced = 0;
  let wPlaced = 0;
  const gColor = new THREE.Color();
  const fColor = new THREE.Color();
  const flowerPalette = [0xe8d98a, 0xe8e4da, 0xc392db, 0xe3a14f];

  for (let i = 0; i < grassCount * 2 && gPlaced < grassCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 16 + Math.sqrt(Math.random()) * 420;
    const gx = Math.cos(a) * dist;
    const gz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(gx - op.x, gz - op.z) < 7.5)) continue;
    if (isTrainingRangeArea(gx, gz)) continue;
    if (distanceToTrail(gx, gz) < 2.2) continue;
    const gy = groundHeightAt(gx, gz);
    if (gy < WATER_LEVEL + 0.18 || gy > 18) continue;

    const s = 0.72 + Math.random() * 0.95;
    dummy.position.set(gx, gy - 0.04, gz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    grassInst.setMatrixAt(gPlaced, dummy.matrix);
    gColor.setHSL(0.24 + Math.random() * 0.06, 0.4, 0.28 + Math.random() * 0.12);
    grassInst.setColorAt(gPlaced, gColor);
    gPlaced++;

    if (gPlaced % 12 === 0 && wPlaced < wildCount) {
      wildInst.setMatrixAt(wPlaced, dummy.matrix);
      fColor.setHex(flowerPalette[wPlaced % flowerPalette.length]);
      wildInst.setColorAt(wPlaced, fColor);
      wPlaced++;
    }
  }
  grassInst.count = gPlaced;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();

  wildInst.count = wPlaced;
  wildInst.instanceMatrix.needsUpdate = true;
  if (wildInst.instanceColor) wildInst.instanceColor.needsUpdate = true;
  wildInst.computeBoundingSphere();
  scene.add(grassInst, wildInst);

  // 8b. Aquatic Life: Lilypads, Blooming Water Lilies & Shoreline Cattail Reeds
  const waterZones = [
    { cx: -58, cz: -58, r: 23 },  // Woodland Duckpond
    { cx: 58, cz: 52, r: 21 },    // Meadow Duckpond
    { cx: 175, cz: -145, r: 80 }, // Heron Lake
    { cx: 25, cz: -315, r: 36 },  // Ashwood Marsh Pond
  ];

  const padGeo = new THREE.PlaneGeometry(0.68, 0.68);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({
    map: textures.lilypad,
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.62,
  });
  const padInst = new THREE.InstancedMesh(padGeo, padMat, 260);
  const flowerGeo = new THREE.OctahedronGeometry(0.11, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xfad7e4, roughness: 0.45, flatShading: true });
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, 90);
  let padPlaced = 0;
  let flPlaced = 0;

  for (let i = 0; i < 900 && padPlaced < 260; i++) {
    const wz = waterZones[i % waterZones.length];
    const ang = Math.random() * Math.PI * 2;
    const rad = (0.25 + Math.random() * 0.72) * wz.r;
    const lx = wz.cx + Math.cos(ang) * rad;
    const lz = wz.cz + Math.sin(ang) * rad;
    const ly = groundHeightAt(lx, lz);
    if (ly >= WATER_LEVEL - 0.18) continue;
    const sc = 0.65 + Math.random() * 0.85;
    dummy.position.set(lx, WATER_LEVEL + 0.03, lz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    padInst.setMatrixAt(padPlaced++, dummy.matrix);
    if (padPlaced % 3 === 0 && flPlaced < 90) {
      dummy.position.set(lx + 0.06, WATER_LEVEL + 0.08, lz);
      dummy.scale.set(1, 0.65, 1);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(flPlaced++, dummy.matrix);
    }
  }
  padInst.count = padPlaced;
  padInst.instanceMatrix.needsUpdate = true;
  padInst.computeBoundingSphere();
  flowerInst.count = flPlaced;
  flowerInst.instanceMatrix.needsUpdate = true;
  flowerInst.computeBoundingSphere();
  scene.add(padInst, flowerInst);

  // Cattail Reeds ringing pond & lake shorelines
  const reedStalkGeo = new THREE.CylinderGeometry(0.022, 0.032, 1.55, 5);
  reedStalkGeo.translate(0, 0.77, 0);
  const reedStalkMat = new THREE.MeshStandardMaterial({ color: 0x4b702f, roughness: 0.85, flatShading: true });
  applyWindSway(reedStalkMat, 0.16);
  const cattailHeadGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.24, 5);
  cattailHeadGeo.translate(0, 1.32, 0);
  const cattailHeadMat = new THREE.MeshStandardMaterial({ color: 0x56321d, roughness: 0.9, flatShading: true });
  applyWindSway(cattailHeadMat, 0.16);

  const reedCount = 420;
  const reedInst = new THREE.InstancedMesh(reedStalkGeo, reedStalkMat, reedCount);
  const catInst = new THREE.InstancedMesh(cattailHeadGeo, cattailHeadMat, reedCount);
  let reedPlaced = 0;

  for (let i = 0; i < 2000 && reedPlaced < reedCount; i++) {
    const wz = waterZones[i % waterZones.length];
    const ang = Math.random() * Math.PI * 2;
    const rad = (0.72 + Math.random() * 0.42) * wz.r;
    const rx = wz.cx + Math.cos(ang) * rad;
    const rz = wz.cz + Math.sin(ang) * rad;
    const ry = groundHeightAt(rx, rz);
    if (ry < WATER_LEVEL - 0.55 || ry > WATER_LEVEL + 0.55) continue;
    const sc = 0.75 + Math.random() * 0.55;
    dummy.position.set(rx, Math.min(ry, WATER_LEVEL - 0.05), rz);
    dummy.rotation.set((Math.random() - 0.5) * 0.15, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.15);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    reedInst.setMatrixAt(reedPlaced, dummy.matrix);
    catInst.setMatrixAt(reedPlaced, dummy.matrix);
    reedPlaced++;
  }
  reedInst.count = reedPlaced;
  catInst.count = reedPlaced;
  reedInst.instanceMatrix.needsUpdate = true;
  catInst.instanceMatrix.needsUpdate = true;
  reedInst.computeBoundingSphere();
  catInst.computeBoundingSphere();
  scene.add(reedInst, catInst);

  // 8c. Rustic Wilderness Landmarks (Heron Lake Pier & Rowboat, Hunting Watchtower, Trail Cairns, Yard Campfire)
  const landmarks = new THREE.Group();
  const weatheredWoodMat = new THREE.MeshStandardMaterial({ map: textures.woodPlank, color: 0x7d5d3f, roughness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2e30, roughness: 0.5, metalness: 0.65 });
  const lanternGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc66b });

  // Heron Lake Pier (extending from shore near x=106, z=-94 toward lake center)
  const pier = new THREE.Group();
  pier.position.set(106, WATER_LEVEL + 0.65, -94);
  pier.rotation.y = -Math.PI * 0.72;
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 9.2), weatheredWoodMat);
  pierDeck.castShadow = !isSoftwareGl;
  pierDeck.receiveShadow = true;
  pier.add(pierDeck);
  for (const px of [-1.1, 1.1]) {
    for (const pz of [-3.6, 0, 3.6]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.4, 8), pineTrunkMat);
      piling.position.set(px, -0.55, pz);
      pier.add(piling);
    }
  }
  const lanternPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.7, 8), weatheredWoodMat);
  lanternPost.position.set(1.1, 0.85, 4.1);
  const lanternBulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), lanternGlowMat);
  lanternBulb.position.set(1.1, 1.72, 4.1);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 8), ironMat);
  lanternCap.position.set(1.1, 1.9, 4.1);
  pier.add(lanternPost, lanternBulb, lanternCap);
  landmarks.add(pier);

  // Bobbing Wooden Rowboat tethered beside the pier
  const boat = new THREE.Group();
  boat.position.set(112, WATER_LEVEL + 0.08, -98);
  boat.rotation.y = 0.5;
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.45, 2.8, 8), weatheredWoodMat);
  hull.rotation.z = Math.PI / 2;
  hull.scale.set(0.55, 1, 1.25);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 1.1), pineTrunkMat);
  bench.position.y = 0.22;
  boat.add(hull, bench);
  landmarks.add(boat);

  // Meadow Elevated Hunting Blind / Watchtower (x=-96, z=88)
  const towerY = groundHeightAt(-96, 88);
  const tower = new THREE.Group();
  tower.position.set(-96, towerY, 88);
  for (const tx of [-1.1, 1.1]) {
    for (const tz of [-1.1, 1.1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 4.4, 8), pineTrunkMat);
      leg.position.set(tx, 2.1, tz);
      leg.castShadow = !isSoftwareGl;
      tower.add(leg);
    }
  }
  const platform = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 2.8), weatheredWoodMat);
  platform.position.y = 4.2;
  platform.castShadow = !isSoftwareGl;
  const blindWall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 2.6), weatheredWoodMat);
  blindWall.position.y = 4.8;
  const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1.3, 4), pineTrunkMat);
  towerRoof.rotation.y = Math.PI / 4;
  towerRoof.position.y = 6.45;
  towerRoof.castShadow = !isSoftwareGl;
  tower.add(platform, blindWall, towerRoof);
  landmarks.add(tower);

  // Trail Signposts & Stone Cairns
  const signSpots = [
    { x: 14, z: 18, ry: -0.6 },
    { x: -38, z: -36, ry: 0.7 },
    { x: 54, z: -44, ry: -0.9 },
  ];
  signSpots.forEach((sp) => {
    const sy = groundHeightAt(sp.x, sp.z);
    const sign = new THREE.Group();
    sign.position.set(sp.x, sy, sp.z);
    sign.rotation.y = sp.ry;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.1, 8), pineTrunkMat);
    post.position.y = 1.0;
    const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 0.07), weatheredWoodMat);
    arm1.position.set(0.32, 1.78, 0);
    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.18, 0.07), weatheredWoodMat);
    arm2.position.set(-0.28, 1.48, 0);
    arm2.rotation.y = 0.45;
    sign.add(post, arm1, arm2);
    landmarks.add(sign);
  });

  // Outdoor Yard Campfire outside the Lodge Porch (x=13, z=15)
  const firePit = new THREE.Group();
  firePit.position.set(13, LODGE_GROUND_Y, 15);
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), rockMat);
    st.position.set(Math.cos(ang) * 0.85, 0.12, Math.sin(ang) * 0.85);
    firePit.add(st);
  }
  const ember = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.32, 0),
    new THREE.MeshBasicMaterial({ color: 0xff6e24 })
  );
  ember.position.y = 0.16;
  const campLight = new THREE.PointLight(0xff8e3c, 1.4, 18, 1.8);
  campLight.position.y = 0.65;
  firePit.add(ember, campLight);
  landmarks.add(firePit);

  const pierLight = new THREE.PointLight(0xffb454, 1.2, 16, 1.8);
  pierLight.position.set(1.1, 1.7, 4.1);
  pier.add(pierLight);

  // Regional Quick-Travel Outpost Cabins & Field Outfitter Shops
  const outpostColliders: LodgeBoxCollider[] = [];
  const outpostInteractTargets: LodgeInteractTarget[] = [];
  const outpostFloors: { minX: number; maxX: number; minZ: number; maxZ: number; y: number }[] = [];
  const roofDarkMat = new THREE.MeshStandardMaterial({ color: 0x2b231c, roughness: 0.9 });
  const fabricMat = new THREE.MeshStandardMaterial({ color: 0x2a4530, roughness: 0.9 });

  OUTPOST_LOCATIONS.forEach((op) => {
    if (op.id === 'outpost_lodge') return;
    const gy = groundHeightAt(op.x, op.z);
    const cabin = new THREE.Group();
    cabin.position.set(op.x, gy, op.z);

    // Timber Deck (width 7m x depth 5.5m)
    const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.28, 5.6), weatheredWoodMat);
    deckMesh.position.set(0, 0.14, 0);
    deckMesh.receiveShadow = true;
    cabin.add(deckMesh);
    outpostFloors.push({
      minX: op.x - 3.6,
      maxX: op.x + 3.6,
      minZ: op.z - 2.8,
      maxZ: op.z + 2.8,
      y: gy + 0.28,
    });

    // Support Posts
    for (const px of [-3.3, 3.3]) {
      for (const pz of [-2.5, 2.5]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.2, 8), pineTrunkMat);
        post.position.set(px, 1.7, pz);
        post.castShadow = !isSoftwareGl;
        cabin.add(post);
        outpostColliders.push({
          minX: op.x + px - 0.22,
          maxX: op.x + px + 0.22,
          minZ: op.z + pz - 0.22,
          maxZ: op.z + pz + 0.22,
        });
      }
    }

    // Back & Side Shelter Walls (open South front facing spawnX, spawnZ)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.0, 0.28), pineTrunkMat);
    backWall.position.set(0, 1.75, -2.55);
    backWall.castShadow = !isSoftwareGl;
    backWall.receiveShadow = true;
    cabin.add(backWall);
    outpostColliders.push({
      minX: op.x - 3.45,
      maxX: op.x + 3.45,
      minZ: op.z - 2.75,
      maxZ: op.z - 2.35,
    });

    for (const sx of [-3.35, 3.35]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.0, 5.0), pineTrunkMat);
      sideWall.position.set(sx, 1.75, 0);
      sideWall.castShadow = !isSoftwareGl;
      cabin.add(sideWall);
      outpostColliders.push({
        minX: op.x + sx - 0.2,
        maxX: op.x + sx + 0.2,
        minZ: op.z - 2.55,
        maxZ: op.z + 2.55,
      });
    }

    // Sloped Timber Roof
    const roof = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.24, 6.4), roofDarkMat);
    roof.position.set(0, 3.4, 0);
    roof.rotation.x = 0.16;
    roof.castShadow = !isSoftwareGl;
    cabin.add(roof);

    // Outfitter Shop Counter (West side of shelter)
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.0, 0.9), weatheredWoodMat);
    counter.position.set(-1.6, 0.78, -0.8);
    counter.castShadow = !isSoftwareGl;
    const counterL = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), lanternGlowMat);
    counterL.position.set(-2.4, 1.42, -0.8);
    const lanternPt = new THREE.PointLight(0xffb85c, 1.15, 14, 1.6);
    lanternPt.position.set(-2.4, 1.65, -0.8);
    cabin.add(counter, counterL, lanternPt);
    outpostColliders.push({
      minX: op.x - 2.85,
      maxX: op.x - 0.35,
      minZ: op.z - 1.3,
      maxZ: op.z - 0.3,
    });

    // Camp Rest Cot / Bunk (East side of shelter)
    const cot = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 1.1), pineTrunkMat);
    cot.position.set(1.7, 0.49, -1.2);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.16, 0.98), fabricMat);
    pad.position.set(1.7, 0.78, -1.2);
    cabin.add(cot, pad);
    outpostColliders.push({
      minX: op.x + 0.6,
      maxX: op.x + 2.8,
      minZ: op.z - 1.8,
      maxZ: op.z - 0.6,
    });

    // Register Interact Targets
    outpostInteractTargets.push({
      type: 'shop',
      label: `Open ${op.name} Outfitter Shop`,
      position: new THREE.Vector3(op.x - 1.6, gy + 1.2, op.z - 0.2),
    });
    outpostInteractTargets.push({
      type: 'sleep',
      label: `Rest at ${op.name} (+6 hrs)`,
      position: new THREE.Vector3(op.x + 1.7, gy + 0.9, op.z - 0.5),
    });

    landmarks.add(cabin);
  });

  scene.add(landmarks);

  // 8d. High-Altitude Ambient Hawks / Swallows & Meadow Butterflies (Shootable flocks spawn in simulation.ts!)
  const birdGeo = buildLowPolyBirdGeometry();
  const birdMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const birdCount = 12;
  const birdInst = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
  birdInst.frustumCulled = false;
  const birdFlocks = [
    { cx: 175, cz: -145, y: 74, r: 65 },
    { cx: -195, cz: -125, y: 80, r: 70 },
    { cx: 25, cz: 25, y: 82, r: 78 },
  ];
  const birdStates = Array.from({ length: birdCount }, (_, i) => {
    const fl = birdFlocks[i % birdFlocks.length];
    return {
      cx: fl.cx + (Math.random() - 0.5) * 16,
      cz: fl.cz + (Math.random() - 0.5) * 16,
      y: fl.y + (Math.random() - 0.5) * 10,
      r: fl.r * (0.75 + Math.random() * 0.45),
      angle: Math.random() * Math.PI * 2,
      speed: 0.18 + Math.random() * 0.1,
      scale: 0.75 + Math.random() * 0.45,
    };
  });
  scene.add(birdInst);

  // Meadow Butterflies / Dusk Fireflies (100% GPU-animated via onBeforeCompile, zero CPU buffer updates)
  const moteCount = 220;
  const motePos = new Float32Array(moteCount * 3);
  const motePhase = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 14 + Math.random() * 220;
    const mx = Math.cos(ang) * rad;
    const mz = Math.sin(ang) * rad;
    const my = Math.max(WATER_LEVEL + 0.5, groundHeightAt(mx, mz)) + 0.6 + Math.random() * 2.2;
    motePos[i * 3] = mx;
    motePos[i * 3 + 1] = my;
    motePos[i * 3 + 2] = mz;
    motePhase[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
  const moteMat = new THREE.PointsMaterial({
    color: 0xf7df7c,
    size: 0.22,
    transparent: true,
    opacity: 0.72,
  });
  moteMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader =
      `uniform float uTime;\nattribute float aPhase;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float tM = uTime * 1.3 + aPhase;
        transformed.x += sin(tM) * 1.4;
        transformed.y += cos(tM * 1.7) * 0.45;
        transformed.z += cos(tM * 0.9) * 1.4;`
      );
  };
  const motePoints = new THREE.Points(moteGeo, moteMat);
  scene.add(motePoints);

  // 9. Rain Particle Field (follows player)
  const rainCount = 1100;
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 65;
    rainPos[i * 3 + 1] = Math.random() * 26;
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 65;
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.PointsMaterial({
    color: 0xb6cadb,
    size: 0.16,
    transparent: true,
    opacity: 0,
  });
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  scene.add(rainPoints);

  // Pre-allocated colors for updateEnvironment (rich outdoor contrast, zero per-frame allocations)
  const cDayHorizon = new THREE.Color(0x9cb8c9);
  const cDayZenith = new THREE.Color(0x416c94);
  const cDawnHorizon = new THREE.Color(0xc9855a);
  const cDawnZenith = new THREE.Color(0x36426b);
  const cNightHorizon = new THREE.Color(0x101c2d);
  const cNightZenith = new THREE.Color(0x060b14);
  const cStormHorizon = new THREE.Color(0x45505a);
  const cStormZenith = new THREE.Color(0x232c35);
  const cFogHorizon = new THREE.Color(0xa6b2b8);
  const cFogZenith = new THREE.Color(0x83939c);
  const cLightning = new THREE.Color(0xcde0ff);
  const cCloudWhite = new THREE.Color(0xe6ebf0);
  const cRimDay = new THREE.Color(0x88afd4);
  const cRimDawn = new THREE.Color(0xf0935b);
  const cHorizon = new THREE.Color();
  const cZenith = new THREE.Color();
  const cSunWarm = new THREE.Color(0xffdfb4);
  const cSunDawn = new THREE.Color(0xf78c52);
  let cloudUpdateAccum = 1;

  const updateEnvironment = (
    timeOfDayMinutes: number,
    weather: WeatherState,
    dt: number,
    playerPos: THREE.Vector3,
    lightningFlash: number
  ) => {
    timeUniform.value += dt;
    windUniform.value = weather.windSpeedMs;
    camPosUniform.value.copy(playerPos);

    skyDome.position.copy(playerPos);
    starsPoints.position.copy(playerPos);

    if (activeWater === 'reflective') {
      textures.waterNormal.offset.x += dt * (0.012 + weather.windSpeedMs * 0.002);
      textures.waterNormal.offset.y += dt * (0.009 + weather.windSpeedMs * 0.0015);
    }
    boat.position.y = WATER_LEVEL + 0.08 + Math.sin(timeUniform.value * 1.5) * 0.05;
    boat.rotation.z = Math.sin(timeUniform.value * 1.1) * 0.04;

    const hour = timeOfDayMinutes / 60;
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);

    sunLight.position.set(
      playerPos.x + sunX * 155,
      Math.max(14, sunY * 155),
      playerPos.z + 85
    );
    sunLight.target.position.set(playerPos.x, 0, playerPos.z);
    sunLight.target.updateMatrixWorld();

    rimLight.position.set(
      playerPos.x - sunX * 130,
      Math.max(24, sunY * 80 + 35),
      playerPos.z - 85
    );
    rimLight.target.position.set(playerPos.x, 0, playerPos.z);
    rimLight.target.updateMatrixWorld();

    skyUniforms.uSunDir.value.set(sunX * 165, Math.max(-25, sunY * 165), 85).normalize();

    const daylight = THREE.MathUtils.clamp((sunY + 0.15) / 0.55, 0, 1);
    const dawnFactor = THREE.MathUtils.clamp(1 - Math.abs(sunY) * 3.4, 0, 1) * (daylight > 0.02 ? 1 : 0);

    cHorizon.copy(cNightHorizon).lerp(cDayHorizon, daylight);
    cZenith.copy(cNightZenith).lerp(cDayZenith, daylight);
    cHorizon.lerp(cDawnHorizon, dawnFactor * 0.68);
    cZenith.lerp(cDawnZenith, dawnFactor * 0.52);

    if (weather.condition === 'storm' || weather.condition === 'rain') {
      cHorizon.lerp(cStormHorizon, 0.6);
      cZenith.lerp(cStormZenith, 0.6);
    } else if (weather.condition === 'fog') {
      cHorizon.lerp(cFogHorizon, 0.65);
      cZenith.lerp(cFogZenith, 0.45);
    }
    if (lightningFlash > 0) {
      cHorizon.lerp(cLightning, lightningFlash * 0.55);
      cZenith.lerp(cLightning, lightningFlash * 0.4);
    }

    skyUniforms.uHorizonColor.value.copy(cHorizon);
    skyUniforms.uZenithColor.value.copy(cZenith);
    skyUniforms.uDaylight.value = daylight;
    skyUniforms.uSunColor.value.copy(cSunWarm).lerp(cSunDawn, dawnFactor);

    (scene.background as THREE.Color).copy(cHorizon);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(cHorizon);
      const drawFogFloor = 2.05 / Math.max(90, activeDrawDistance);
      scene.fog.density = Math.max(drawFogFloor, Math.min(weather.fogDensity, 0.02));
    }

    const weatherSunDamp =
      weather.condition === 'storm' ? 0.35 : weather.condition === 'rain' ? 0.55 : weather.condition === 'cloudy' ? 0.75 : 1.0;

    const atmosMult = activeAtmos === 'cinematic' ? 1.06 : activeAtmos === 'enhanced' ? 1.0 : 0.9;
    const qualitySunBoost =
      (activeQuality === 'ultra' ? 1.28 : activeQuality === 'high' ? 1.22 : activeQuality === 'medium' ? 1.16 : 1.08) * atmosMult;
    const qualityRimMult =
      activeAtmos === 'standard'
        ? 0.0
        : activeAtmos === 'cinematic'
        ? activeQuality === 'ultra' ? 0.24 : 0.2
        : activeQuality === 'ultra' ? 0.18 : 0.14;

    sunLight.intensity = daylight * qualitySunBoost * weatherSunDamp + lightningFlash * 1.8;
    sunLight.color.copy(cSunWarm).lerp(cSunDawn, dawnFactor);
    hemiLight.intensity = (activeQuality === 'low' ? 0.28 : 0.18) + daylight * (activeAtmos === 'cinematic' ? 0.38 : 0.34);
    rimLight.intensity = daylight * qualityRimMult * (0.4 + 0.6 * weatherSunDamp);
    rimLight.color.copy(cRimDay).lerp(cRimDawn, dawnFactor * 0.72);
    moonLight.intensity = (1 - daylight) * 0.4;

    cloudMat.color.copy(cHorizon).lerp(cCloudWhite, 0.58 * daylight + 0.08);
    cloudMat.opacity = weather.condition === 'storm' ? 0.9 : 0.8;
    cloudUpdateAccum += dt;
    if (cloudUpdateAccum >= 0.09) {
      const cDt = cloudUpdateAccum;
      cloudUpdateAccum = 0;
      const windDriftX = Math.sin((weather.windDirectionDeg * Math.PI) / 180) * (1.2 + weather.windSpeedMs * 0.35);
      const windDriftZ = -Math.cos((weather.windDirectionDeg * Math.PI) / 180) * (1.2 + weather.windSpeedMs * 0.35);
      const activeClouds = cloudInst.count;
      for (let i = 0; i < activeClouds; i++) {
        const cd = cloudData[i];
        cd.x += windDriftX * cd.speed * cDt;
        cd.z += windDriftZ * cd.speed * cDt;
        if (cd.x > 340) cd.x = -340;
        if (cd.x < -340) cd.x = 340;
        if (cd.z > 340) cd.z = -340;
        if (cd.z < -340) cd.z = 340;
        dummy.position.set(cd.x, cd.y, cd.z);
        dummy.rotation.set(0, cd.ry, 0);
        dummy.scale.set(cd.sx, cd.sy, cd.sz);
        dummy.updateMatrix();
        cloudInst.setMatrixAt(i, dummy.matrix);
      }
      cloudInst.instanceMatrix.needsUpdate = true;
    }

    // High-altitude background birds
    for (let i = 0; i < birdCount; i++) {
      const b = birdStates[i];
      b.angle += b.speed * dt;
      const bx = b.cx + Math.cos(b.angle) * b.r;
      const bz = b.cz + Math.sin(b.angle) * b.r;
      const by = b.y + Math.sin(timeUniform.value * 1.4 + i) * 1.1;
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(
        Math.sin(timeUniform.value * 6.5 + i) * 0.12,
        -b.angle,
        Math.sin(b.angle) * 0.18
      );
      dummy.scale.set(b.scale, b.scale * (0.7 + Math.sin(timeUniform.value * 7 + i * 2) * 0.4), b.scale);
      dummy.updateMatrix();
      birdInst.setMatrixAt(i, dummy.matrix);
    }
    birdInst.instanceMatrix.needsUpdate = true;

    // Dusk fireflies / meadow butterflies color & opacity (positions animated on GPU)
    const nightGlow = 1 - daylight;
    if (motePoints.visible) {
      moteMat.color.setHex(nightGlow > 0.45 ? 0xffe066 : 0xfbf4c8);
      moteMat.size = nightGlow > 0.45 ? 0.32 : 0.2;
      moteMat.opacity = weather.rainIntensity > 0.3 ? 0.15 : 0.55 + nightGlow * 0.35;
    }

    // Campfire & pier lantern glow intensity at dusk/night
    campLight.intensity = 1.1 + nightGlow * 2.2 + Math.sin(timeUniform.value * 9) * 0.25;
    pierLight.intensity = 0.6 + nightGlow * 1.8;

    starMat.opacity = Math.max(0, (1 - daylight * 1.4) * (1 - weather.cloudCover));

    // Rain update
    rainMat.opacity = weather.rainIntensity * 0.55;
    if (weather.rainIntensity > 0.05) {
      rainPoints.visible = true;
      rainPoints.position.set(playerPos.x, 0, playerPos.z);
      const rp = rainGeo.attributes.position as THREE.BufferAttribute;
      const windPushX = Math.sin((weather.windDirectionDeg * Math.PI) / 180) * weather.windSpeedMs * 0.45;
      const windPushZ = -Math.cos((weather.windDirectionDeg * Math.PI) / 180) * weather.windSpeedMs * 0.45;
      for (let i = 0; i < rainCount; i++) {
        let y = rp.getY(i) - dt * (22 + weather.rainIntensity * 10);
        let x = rp.getX(i) + windPushX * dt;
        let z = rp.getZ(i) + windPushZ * dt;
        if (y < 0) {
          y = 26;
          x = (Math.random() - 0.5) * 65;
          z = (Math.random() - 0.5) * 65;
        }
        rp.setXYZ(i, x, y, z);
      }
      rp.needsUpdate = true;
    } else {
      rainPoints.visible = false;
    }
  };

  let prevLowPolyMode: boolean | null = null;
  let prevHighFoliageMode: boolean | null = null;
  let prevWaterSimple: boolean | null = null;
  let prevAnisotropy: number | null = null;
  const applyGraphicsSettings = (
    settings: GraphicsSettings,
    r: THREE.WebGLRenderer,
    softGl: boolean,
    cam?: THREE.PerspectiveCamera
  ) => {
    activeQuality = settings.quality;
    activeDrawDistance = settings.drawDistance;
    activeAtmos = settings.atmosphericLighting || (settings.quality === 'ultra' ? 'cinematic' : settings.quality === 'low' ? 'standard' : 'enhanced');
    activeWater = settings.waterQuality || (settings.quality === 'low' ? 'simple' : 'reflective');

    qualityUniform.value =
      settings.quality === 'ultra' ? 3.0 : settings.quality === 'high' ? 2.0 : settings.quality === 'medium' ? 1.0 : 0.0;
    atmosUniform.value = activeAtmos === 'cinematic' ? 2.0 : activeAtmos === 'enhanced' ? 1.0 : 0.0;
    waterWaveUniform.value = activeWater === 'reflective' ? 1.0 : 0.0;

    const foliageTier = settings.foliageDensity || settings.quality;
    foliageCullUniform.value = Math.min(
      settings.drawDistance * 0.62,
      foliageTier === 'ultra' ? 112 : foliageTier === 'high' ? 92 : foliageTier === 'medium' ? 74 : 54
    );

    const baseRatio = softGl ? 1 : Math.min(window.devicePixelRatio, 1.5);
    r.setPixelRatio(Math.min(1.75, Math.max(0.65, baseRatio * settings.resolutionScale)));
    r.toneMappingExposure =
      settings.quality === 'ultra' ? 0.85 : settings.quality === 'high' ? 0.84 : settings.quality === 'medium' ? 0.82 : 0.8;
    scene.environmentIntensity =
      activeAtmos === 'cinematic' ? 0.22 : activeAtmos === 'enhanced' ? 0.17 : 0.12;

    if (cam) {
      const targetFar = Math.max(settings.drawDistance + 42, 185);
      if (Math.abs(cam.far - targetFar) > 1) {
        cam.far = targetFar;
        cam.updateProjectionMatrix();
      }
    }

    const isLow = settings.quality === 'low';
    const isHighOrUltra = settings.quality === 'high' || settings.quality === 'ultra';

    const tNormScale =
      settings.quality === 'ultra' ? 0.42 : settings.quality === 'high' ? 0.32 : settings.quality === 'medium' ? 0.2 : 0.0;
    terrainMat.normalScale.set(tNormScale, tNormScale);
    rockMat.normalScale.set(tNormScale * 0.68, tNormScale * 0.68);

    // Dynamic Texture Anisotropy Filtering
    const targetAniso = Math.max(1, Math.min(settings.anisotropy || 8, r.capabilities.getMaxAnisotropy()));
    if (prevAnisotropy !== targetAniso) {
      prevAnisotropy = targetAniso;
      [
        textures.terrainGrass,
        textures.terrainNormal,
        textures.terrainRock,
        textures.bark,
        textures.barkBirch,
        textures.woodPlank,
        textures.stoneWall,
      ].forEach((tex) => {
        tex.anisotropy = targetAniso;
        tex.needsUpdate = true;
      });
    }

    if (prevHighFoliageMode !== isHighOrUltra) {
      prevHighFoliageMode = isHighOrUltra;
      if (mCanopy) mCanopy.geometry = isHighOrUltra ? pineCanopyHighGeo : pineCanopyLowGeo;
      if (bCrown) bCrown.geometry = isHighOrUltra ? birchCrownHighGeo : birchCrownLowGeo;
      bushInst.geometry = isHighOrUltra ? bushHighGeo : bushLowGeo;

      birchLeafMat.map = isHighOrUltra ? textures.foliageLeaf : null;
      birchLeafMat.normalMap = null;
      birchLeafMat.needsUpdate = true;

      bushMat.map = isHighOrUltra ? textures.foliageLeaf : null;
      bushMat.normalMap = null;
      bushMat.needsUpdate = true;

      pineLeafMat.normalMap = null;
      pineLeafMat.needsUpdate = true;
    }

    const isSimpleWater = activeWater === 'simple' || isLow;
    if (prevLowPolyMode !== isLow || prevWaterSimple !== isSimpleWater) {
      prevLowPolyMode = isLow;
      prevWaterSimple = isSimpleWater;
      setAnimalMaterialsQuality(settings.quality);

      terrainMat.flatShading = isLow;
      terrainMat.normalMap = isLow ? null : textures.terrainNormal;
      terrainMat.needsUpdate = true;

      rockMat.flatShading = isLow;
      rockMat.normalMap = isLow ? null : textures.terrainNormal;
      rockMat.needsUpdate = true;

      waterMat.flatShading = isSimpleWater;
      waterMat.normalMap = isSimpleWater ? null : textures.waterNormal;
      waterMat.clearcoat = isSimpleWater ? 0.22 : 0.94;
      waterMat.needsUpdate = true;

      pineLeafMat.flatShading = isLow;
      pineLeafMat.needsUpdate = true;
      birchLeafMat.flatShading = isLow;
      birchLeafMat.needsUpdate = true;
      bushMat.flatShading = isLow;
      bushMat.needsUpdate = true;
    } else {
      setAnimalMaterialsQuality(settings.quality);
    }

    // Scale trees/bushes/ferns/grass/wildflowers independently via Foliage Density setting
    const grassRatio =
      foliageTier === 'ultra' ? 1.0 : foliageTier === 'high' ? 0.74 : foliageTier === 'medium' ? 0.46 : 0.18;
    const fernRatio =
      foliageTier === 'ultra' ? 1.0 : foliageTier === 'high' ? 0.68 : foliageTier === 'medium' ? 0.25 : 0.0;
    const bushRatio =
      foliageTier === 'ultra' ? 1.0 : foliageTier === 'high' ? 0.85 : foliageTier === 'medium' ? 0.65 : 0.4;
    const treeRatio =
      foliageTier === 'ultra' ? 1.0 : foliageTier === 'high' ? 0.9 : foliageTier === 'medium' ? 0.78 : 0.64;

    if (mTrunk && mCanopy) {
      const pCount = Math.floor(pinePositions.length * treeRatio);
      mTrunk.count = pCount;
      mCanopy.count = pCount;
    }
    if (bTrunk && bCrown) {
      const bCount = Math.floor(birchPositions.length * treeRatio);
      bTrunk.count = bCount;
      bCrown.count = bCount;
    }

    grassInst.count = Math.floor(gPlaced * grassRatio);
    fernInst.visible = fernRatio > 0;
    fernInst.count = Math.floor(fernPlaced * fernRatio);
    wildInst.count = Math.floor(
      wPlaced * (foliageTier === 'low' ? 0.2 : foliageTier === 'medium' ? 0.5 : foliageTier === 'high' ? 0.8 : 1.0)
    );
    bushInst.count = Math.floor(bushPlaced * bushRatio);
    // Keep shadow pass fast on Ultra by avoiding 900+ multi-lobe instanced bush shadow draws
    bushInst.castShadow = false;
    cloudInst.count = settings.quality === 'low' ? 16 : settings.quality === 'medium' ? 24 : cloudCount;
    motePoints.visible = activeAtmos !== 'standard' && settings.quality !== 'low';

    const sq = settings.shadows ? settings.shadowQuality || settings.quality : 'off';
    const shadowsActive = !softGl && sq !== 'off' && !isLow;
    r.shadowMap.enabled = shadowsActive;
    sunLight.castShadow = shadowsActive;
    const shadowRes = sq === 'ultra' ? 1536 : sq === 'high' ? 1280 : sq === 'medium' ? 1024 : 512;
    const shadowRange = sq === 'ultra' ? 86 : sq === 'high' ? 74 : 58;
    sunLight.shadow.radius = sq === 'ultra' ? 2.4 : sq === 'high' ? 2.0 : 1.6;
    if (sunLight.shadow.camera.right !== shadowRange) {
      sunLight.shadow.camera.left = -shadowRange;
      sunLight.shadow.camera.right = shadowRange;
      sunLight.shadow.camera.top = shadowRange;
      sunLight.shadow.camera.bottom = -shadowRange;
      sunLight.shadow.camera.updateProjectionMatrix();
    }
    if (sunLight.shadow.mapSize.width !== shadowRes) {
      sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }
    r.shadowMap.needsUpdate = true;
  };

  const dispose = () => {
    envTex.dispose();
    skyGeo.dispose();
    skyMat.dispose();
    cloudGeo.dispose();
    cloudMat.dispose();
    terrainGeo.dispose();
    terrainMat.dispose();
    waterGeo.dispose();
    waterMat.dispose();
    pineTrunkGeo.dispose();
    pineTrunkMat.dispose();
    pineCanopyLowGeo.dispose();
    pineCanopyHighGeo.dispose();
    pineLeafMat.dispose();
    birchTrunkGeo.dispose();
    birchTrunkMat.dispose();
    birchCrownLowGeo.dispose();
    birchCrownHighGeo.dispose();
    birchLeafMat.dispose();
    rockGeo.dispose();
    rockMat.dispose();
    logGeo.dispose();
    bushLowGeo.dispose();
    bushHighGeo.dispose();
    bushMat.dispose();
    fernGeo.dispose();
    fernMat.dispose();
    grassTuftGeo.dispose();
    grassTuftMat.dispose();
    wildGeo.dispose();
    wildMat.dispose();
    padGeo.dispose();
    padMat.dispose();
    flowerGeo.dispose();
    flowerMat.dispose();
    reedStalkGeo.dispose();
    reedStalkMat.dispose();
    cattailHeadGeo.dispose();
    cattailHeadMat.dispose();
    birdGeo.dispose();
    birdMat.dispose();
    moteGeo.dispose();
    moteMat.dispose();
    starGeo.dispose();
    starMat.dispose();
    rainGeo.dispose();
    rainMat.dispose();
  };

  return {
    scene,
    sunLight,
    hemiLight,
    moonLight,
    rimLight,
    waterMesh,
    rainPoints,
    starsPoints,
    windUniform,
    timeUniform,
    treeObstacles,
    outpostColliders,
    outpostInteractTargets,
    outpostFloors,
    updateEnvironment,
    applyGraphicsSettings,
    dispose,
  };
}
