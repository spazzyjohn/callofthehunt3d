import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OUTPOST_LOCATIONS } from '../data/missions';
import { GraphicsSettings, WeatherState } from '../types/game';
import { setAnimalMaterialsQuality } from './animals';
import { DeviceProfile } from './deviceProfile';
import { LodgeBoxCollider, LodgeInteractTarget } from './lodge';
import {
  ALPS_TARN_CENTER,
  BRIDGE_CENTER_X,
  BRIDGE_CENTER_Z,
  BRIDGE_HALF_LEN,
  BRIDGE_HALF_WIDTH,
  BRIDGE_YAW,
  distanceToRiver,
  distanceToTrail,
  getBridgeArchY,
  groundHeightAt,
  groundNormalAt,
  HALF_WORLD,
  HIGH_ALPS_CENTER,
  isDesignatedWaterBasin,
  isHarbourArea,
  isTrainingBayArea,
  isTrainingRangeArea,
  LODGE_GROUND_Y,
  riverHalfWidthAt,
  SAVANNA_CENTER,
  SAVANNA_OASIS_CENTER,
  SWAMP_CENTER,
  WATER_LEVEL,
  WORLD_SIZE,
} from './terrain';
import { ProceduralTexturePack } from './textures';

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
  sampleRenderedTerrainY: (x: number, z: number) => number;
  spookAmbientBirds: () => void;
  updateEnvironment: (
    timeOfDayMinutes: number,
    weather: WeatherState,
    dt: number,
    playerPos: THREE.Vector3,
    lightningFlash: number,
    lookX?: number,
    lookZ?: number
  ) => void;
  applyGraphicsSettings: (
    settings: GraphicsSettings,
    renderer: THREE.WebGLRenderer,
    isSoftwareGl: boolean,
    camera?: THREE.PerspectiveCamera
  ) => void;
  dispose: () => void;
}

interface PlacedInstance {
  matrix: THREE.Matrix4;
  color?: THREE.Color;
  x: number;
  z: number;
}

interface SpatialChunk {
  mesh: THREE.InstancedMesh;
  cx: number;
  cz: number;
  radius: number;
  fullCount: number;
}

function createSpatialChunks(
  scene: THREE.Scene,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  instances: PlacedInstance[],
  gridDivisions: number,
  options?: { castShadow?: boolean; receiveShadow?: boolean; hasColor?: boolean }
): SpatialChunk[] {
  if (instances.length === 0) return [];
  const cellSize = WORLD_SIZE / gridDivisions;
  const buckets = new Map<string, PlacedInstance[]>();

  for (const inst of instances) {
    const gx = Math.max(0, Math.min(gridDivisions - 1, Math.floor((inst.x + HALF_WORLD) / cellSize)));
    const gz = Math.max(0, Math.min(gridDivisions - 1, Math.floor((inst.z + HALF_WORLD) / cellSize)));
    const key = `${gx}_${gz}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(inst);
  }

  const chunks: SpatialChunk[] = [];
  const chunkRadius = cellSize * 0.75 + 8;

  buckets.forEach((list, key) => {
    const [gxStr, gzStr] = key.split('_');
    const gx = Number(gxStr);
    const gz = Number(gzStr);
    const cx = -HALF_WORLD + (gx + 0.5) * cellSize;
    const cz = -HALF_WORLD + (gz + 0.5) * cellSize;

    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.castShadow = Boolean(options?.castShadow);
    mesh.receiveShadow = Boolean(options?.receiveShadow);
    mesh.frustumCulled = true;

    for (let i = 0; i < list.length; i++) {
      mesh.setMatrixAt(i, list[i].matrix);
      if (options?.hasColor && list[i].color) {
        mesh.setColorAt(i, list[i].color!);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);

    chunks.push({
      mesh,
      cx,
      cz,
      radius: chunkRadius,
      fullCount: list.length,
    });
  });

  return chunks;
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
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const bladeCount = 5;

  for (let b = 0; b < bladeCount; b++) {
    const a = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.28;
    const ox = Math.cos(a) * 0.055;
    const oz = Math.sin(a) * 0.055;
    const h = 0.48 + (b % 3) * 0.1;
    const w0 = 0.052;
    const w1 = 0.03;
    const cos = Math.cos(a + Math.PI * 0.5);
    const sin = Math.sin(a + Math.PI * 0.5);
    const leanX = Math.cos(a) * (0.12 + (b % 2) * 0.05);
    const leanZ = Math.sin(a) * (0.12 + (b % 2) * 0.05);

    const p0L = [ox - cos * w0, 0, oz - sin * w0];
    const p0R = [ox + cos * w0, 0, oz + sin * w0];
    const p1L = [ox + leanX * 0.35 - cos * w1, h * 0.52, oz + leanZ * 0.35 - sin * w1];
    const p1R = [ox + leanX * 0.35 + cos * w1, h * 0.52, oz + leanZ * 0.35 + sin * w1];
    const pTip = [ox + leanX, h, oz + leanZ];

    positions.push(...p0L, ...p0R, ...p1R, ...p0L, ...p1R, ...p1L);
    positions.push(...p1L, ...p1R, ...pTip);

    const nx = Math.cos(a) * 0.25;
    const nz = Math.sin(a) * 0.25;
    for (let k = 0; k < 9; k++) normals.push(nx, 0.94, nz);

    const c0 = [0.42, 0.46, 0.38];
    const c1 = [0.78, 0.82, 0.68];
    const c2 = [0.98, 1.0, 0.82];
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

    const c0 = [0.34, 0.44, 0.26];
    const c1 = [0.62, 0.74, 0.44];
    const c2 = [0.80, 0.88, 0.54];
    const c3 = [0.92, 0.96, 0.62];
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

function sculptBoughTier(
  radius: number,
  height: number,
  radialSegs: number,
  heightSegs: number,
  twist: number,
  ty: number
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, height, radialSegs, heightSegs);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const r = Math.hypot(vx, vz);
    if (r > 0.02) {
      const ang = Math.atan2(vz, vx);
      const branchLobe = 1 + Math.sin(ang * 7 + twist) * 0.17 + Math.cos(ang * 13 - twist) * 0.08;
      const droop = -Math.pow(r / Math.max(0.1, radius), 1.55) * 0.28 * (0.5 + 0.5 * Math.cos(ang * 7 + twist));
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
  isSoftwareGl: boolean,
  profile: DeviceProfile
): WorldHandles {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3a5268);
  // Darker atmospheric linear fog placed strictly behind active draw distance
  scene.fog = new THREE.Fog(0x3a5268, 1200, 2600);

  // Calibrated outdoor IBL environment (disposing source RoomEnvironment immediately to save VRAM)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
  roomEnv.dispose();
  pmrem.dispose();
  scene.environment = envTex;
  scene.environmentIntensity = 0.26;

  const windUniform = { value: 3.5 };
  const timeUniform = { value: 0 };
  const qualityUniform = { value: 2.0 };
  const camPosUniform = { value: new THREE.Vector3() };
  const foliageCullUniform = { value: 120.0 };
  const waterWaveUniform = { value: 1.0 };
  const atmosUniform = { value: 1.0 };
  const rainWetUniform = { value: 0.0 };
  const cloudCoverUniform = { value: 0.25 };
  const horizonFogUniform = { value: 0.0 };
  const aerialBlurUniform = { value: 0.0 };
  const drawDistUniform = { value: 360.0 };
  let activeQuality: GraphicsSettings['quality'] = 'high';
  let activeAtmos: GraphicsSettings['atmosphericLighting'] = 'enhanced';
  let activeWater: GraphicsSettings['waterQuality'] = 'reflective';
  let activeDrawDistance = 360;

  // 1. Bright, Uplifting Global-Illumination Outdoor Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0xa2ccf2, 0x4f4736, 0.52);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe9c7, 1.44);
  sunLight.position.set(125, 145, 90);
  sunLight.castShadow = !isSoftwareGl;
  const initShadowRes = profile.isLowEnd ? 768 : profile.isMobile ? 1024 : 1280;
  sunLight.shadow.mapSize.set(initShadowRes, initShadowRes);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 360;
  const d = 76;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.00042;
  sunLight.shadow.normalBias = 0.022;
  sunLight.shadow.radius = 2.2;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Cool sky-bounce fill opposite the sun so shadowed valleys & boughs retain rich tonal depth
  const rimLight = new THREE.DirectionalLight(0x94bce8, 0.26);
  rimLight.position.set(-110, 75, -80);
  rimLight.castShadow = false;
  scene.add(rimLight);
  scene.add(rimLight.target);

  const moonLight = new THREE.DirectionalLight(0x88aad8, 0.0);
  moonLight.position.set(-95, 115, -75);
  scene.add(moonLight);

  // 2. Atmospheric Sky Dome + Minimalistic Far Mountain & Pine Skyline Shader
  const skyUniforms = {
    uHorizonColor: { value: new THREE.Color(0xb8dcf0) },
    uZenithColor: { value: new THREE.Color(0x3e7bc4) },
    uFarFogColor: { value: new THREE.Color(0x3a5268) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xffe9c7) },
    uDaylight: { value: 1.0 },
    uAtmosTier: atmosUniform,
    uTime: timeUniform,
    uCloudCover: cloudCoverUniform,
    uHorizonFog: horizonFogUniform,
  };
  const skyGeo = new THREE.SphereGeometry(360, 32, 20);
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
      uniform vec3 uFarFogColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uDaylight;
      uniform float uAtmosTier;
      uniform float uTime;
      uniform float uCloudCover;
      uniform float uHorizonFog;
      varying vec3 vLocalPos;

      float skyHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = skyHash(i);
        float b = skyHash(i + vec2(1.0, 0.0));
        float c = skyHash(i + vec2(0.0, 1.0));
        float d = skyHash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float skyFbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * skyNoise(p);
          p = p * 2.03 + vec2(17.1, 9.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalPos);
        vec3 sunD = normalize(uSunDir);
        float h = clamp(dir.y, 0.0, 1.0);
        float sunDot = max(0.0, dot(dir, sunD));

        // Rich multi-stop Rayleigh gradient with crisp high-altitude cobalt & warm sunlit horizon scatter
        vec3 midSky = mix(uHorizonColor, uZenithColor, 0.48);
        vec3 col = mix(uHorizonColor, midSky, smoothstep(0.0, 0.28, h));
        col = mix(col, uZenithColor * 0.94, smoothstep(0.22, 0.88, h));

        // Subtle sunlit horizon warmth (zero washed-out chalky white fog!)
        float horizonBand = pow(1.0 - h, 5.2) * (0.08 + uAtmosTier * 0.04) * uDaylight;
        vec3 sunHorizTint = mix(uHorizonColor, uSunColor * 0.96, 0.42 + 0.35 * sunDot);
        col = mix(col, sunHorizTint, horizonBand);

        // Mie forward-scattering golden aureole, crisp solar disc & subtle crepuscular shimmer
        float mieWide = pow(sunDot, 3.2) * (0.14 + uAtmosTier * 0.06) * uDaylight;
        float mieTight = pow(sunDot, 26.0) * (0.30 + uAtmosTier * 0.10) * uDaylight;
        float disc = smoothstep(0.9978, 0.9995, sunDot) * uDaylight * (1.0 - uCloudCover * 0.6);
        col += uSunColor * (mieWide + mieTight + disc * 0.95);

        // Dual-layer procedural high-altitude cirrus & sunlit cumulus-deck sky clouds
        if (dir.y > 0.01 && uAtmosTier > 0.25) {
          vec2 uvC = dir.xz / (dir.y + 0.16);
          vec2 drift = vec2(uTime * 0.0085, uTime * 0.0045);
          float c1 = skyFbm(uvC * 0.38 + drift);
          float c2 = skyFbm(uvC * 1.12 - drift * 1.35 + vec2(3.1, 7.4));
          float wisps = smoothstep(0.54, 0.86, skyNoise(uvC * 1.85 + drift * 1.9)) * 0.32;
          float cloudField = c1 * 0.68 + c2 * 0.32;
          float coverThresh = mix(0.56, 0.33, clamp(uCloudCover, 0.0, 1.0));
          float cloudMask = smoothstep(coverThresh, coverThresh + 0.25, cloudField);
          float horizonFade = smoothstep(0.01, 0.24, dir.y);
          float finalAlpha = clamp(cloudMask * 0.78 + wisps * (1.0 - cloudMask * 0.5) * 0.45, 0.0, 0.88) * horizonFade;

          vec3 cloudLit = mix(uHorizonColor * 0.94, vec3(0.99, 0.98, 0.96), 0.85 * uDaylight + 0.08);
          // Warm silver-lining edge scattering around sun
          float silverRim = pow(sunDot, 6.0) * (1.0 - smoothstep(coverThresh + 0.05, coverThresh + 0.28, cloudField));
          cloudLit += uSunColor * (pow(sunDot, 4.0) * 0.26 + silverRim * 0.38) * uDaylight;

          vec3 cloudShade = mix(uZenithColor * 0.72, uHorizonColor * 0.76, 0.55);
          float lightGradient = smoothstep(0.36, 0.84, c1) * (0.45 + 0.55 * sunDot);
          vec3 cloudCol = mix(cloudShade, cloudLit, lightGradient);
          col = mix(col, cloudCol, finalAlpha);
        }

        // Minimalistic Far Mountain Ridges & Distant Pine Treeline Silhouettes anchored in darker slate haze
        if (dir.y < 0.22) {
          float az = atan(dir.z, dir.x);
          float ridgeWave1 = abs(sin(az * 3.0 + 0.6)) * 0.048
                           + abs(sin(az * 7.0 - 1.3)) * 0.024
                           + abs(cos(az * 13.0 + 2.1)) * 0.010;
          float farMountainH = 0.026 + ridgeWave1;

          float ridgeWave2 = abs(sin(az * 4.0 + 2.1)) * 0.032
                           + abs(cos(az * 9.0 + 0.4)) * 0.015;
          float midMountainH = 0.008 + ridgeWave2;

          float pineTooth1 = abs(fract(az * 44.0 / 6.2831853) - 0.5) * 2.0;
          float pineTooth2 = abs(fract(az * 97.0 / 6.2831853 + 0.31) - 0.5) * 2.0;
          float treeLineH = 0.002 + (1.0 - pineTooth1 * 0.62 - pineTooth2 * 0.38) * 0.014
                          + sin(az * 6.0 + 1.0) * 0.004;

          float mistAtten = 1.0 - clamp(uHorizonFog, 0.0, 0.78);

          float m1Mask = 1.0 - smoothstep(farMountainH - 0.0035, farMountainH + 0.0025, dir.y);
          vec3 farPeakCol = mix(uFarFogColor * 1.08, uZenithColor * 0.52, 0.44);
          col = mix(col, mix(uFarFogColor, farPeakCol, mistAtten * 0.88), m1Mask * 0.94);

          float m2Mask = 1.0 - smoothstep(midMountainH - 0.003, midMountainH + 0.002, dir.y);
          vec3 midRidgeCol = mix(uFarFogColor * 0.82, vec3(0.14, 0.22, 0.20) * (0.28 + 0.72 * uDaylight), 0.60);
          col = mix(col, mix(uFarFogColor, midRidgeCol, mistAtten * 0.92), m2Mask * 0.95);

          float treeMask = 1.0 - smoothstep(treeLineH - 0.0022, treeLineH + 0.0014, dir.y);
          vec3 treeSilhouetteCol = mix(uFarFogColor * 0.66, vec3(0.09, 0.16, 0.11) * (0.24 + 0.76 * uDaylight), 0.80);
          col = mix(col, mix(uFarFogColor, treeSilhouetteCol, mistAtten), treeMask);

          // Blend lower horizon skirt into darker far-fog shade for cohesive distant mountain depth
          float lowerBlend = smoothstep(0.015, -0.045, dir.y);
          col = mix(col, uFarFogColor, lowerBlend * 0.92);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -10;
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // 2b. Stars Dome for night sky
  const starCount = profile.isLowEnd ? 360 : 720;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.15 + Math.random() * 0.85);
    const r = 325;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xeef5ff,
    size: 0.75,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const starsPoints = new THREE.Points(starGeo, starMat);
  starsPoints.renderOrder = -9;
  starsPoints.frustumCulled = false;
  scene.add(starsPoints);

  // 2c. Photorealistic PNG Billboard Cumulus Clouds & High-Altitude Cirrus Wisps
  const cloudTextures: THREE.CanvasTexture[] = [];
  const loadCloudCutoutTexture = (url: string, isCirrus = false): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    cloudTextures.push(tex);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxW = isCirrus ? 640 : 512;
      const scale = Math.min(1, maxW / Math.max(1, img.width));
      const w = Math.max(2, Math.round(img.width * scale));
      const h = Math.max(2, Math.round(img.height * scale));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      const low = isCirrus ? 0.025 : 0.032;
      const high = isCirrus ? 0.44 : 0.25;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255;
        const g = d[i + 1] / 255;
        const b = d[i + 2] / 255;
        const lum = Math.max(r, g, b);
        if (lum <= low) {
          d[i + 3] = 0;
          continue;
        }
        const t = Math.min(1, (lum - low) / (high - low));
        const smooth = t * t * (3 - 2 * t);
        const alpha = isCirrus ? smooth * Math.min(1, lum * 1.15) : smooth;
        // Remove dark background halo while preserving sunlit crests & cool undersides
        const inv = 1 / Math.max(0.18, Math.pow(alpha, 0.55));
        d[i] = Math.min(255, Math.round(r * inv * 255));
        d[i + 1] = Math.min(255, Math.round(g * inv * 255));
        d[i + 2] = Math.min(255, Math.round(b * inv * 255));
        d[i + 3] = Math.min(255, Math.round(alpha * 255));
      }
      ctx.putImageData(imgData, 0, 0);
      tex.needsUpdate = true;
    };
    img.src = url;
    return tex;
  };

  const cloudTexStratus = loadCloudCutoutTexture('/src/assets/images/cloud_thin_stratus_1798582026168.jpg', true);
  const cloudTexThinWisp = loadCloudCutoutTexture('/src/assets/images/cloud_thin_wisps_1798582026169.jpg', true);
  const cloudTexCirrus = loadCloudCutoutTexture('/src/assets/images/cloud_cirrus_wisp_1798581751909.jpg', true);

  const cloudSharedUniforms = {
    uSunColor: skyUniforms.uSunColor,
    uHorizonColor: skyUniforms.uHorizonColor,
    uZenithColor: skyUniforms.uZenithColor,
    uDaylight: skyUniforms.uDaylight,
    uOpacity: { value: 0.72 },
  };

  const makeCloudMat = (map: THREE.Texture, alphaScale: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: map },
        uAlphaScale: { value: alphaScale },
        ...cloudSharedUniforms,
      },
      vertexShader: `
        varying vec2 vUv;
        varying float vDist;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDist = length(wp.xz - cameraPosition.xz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uAlphaScale;
        uniform vec3 uSunColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uZenithColor;
        uniform float uDaylight;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vDist;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          if (tex.a < 0.015) discard;
          float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
          // Delicate thin cloud tinting matching sky & sun elevation
          vec3 shadowTint = mix(uZenithColor * 0.55, uHorizonColor * 0.90, 0.58);
          vec3 litTint = mix(vec3(0.97, 0.98, 1.0), uSunColor * 1.1, 0.30);
          vec3 dayCol = mix(shadowTint, litTint, smoothstep(0.18, 0.85, lum));
          vec3 nightCol = mix(uZenithColor * 0.45, vec3(0.30, 0.36, 0.48), lum * 0.68);
          vec3 finalCol = mix(nightCol, dayCol, smoothstep(0.0, 0.75, uDaylight));
          // Gentle fade only at very distant sky edge so horizons remain crystal sharp
          float hFade = 1.0 - smoothstep(460.0, 920.0, vDist);
          float outAlpha = tex.a * uOpacity * hFade * uAlphaScale;
          if (outAlpha < 0.01) discard;
          gl_FragColor = vec4(finalCol, outAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      fog: false,
    });

  const cloudMatWide = makeCloudMat(cloudTexStratus, 0.62);
  const cloudMatPuff = makeCloudMat(cloudTexThinWisp, 0.52);
  const cloudMatCirrus = makeCloudMat(cloudTexCirrus, 0.44);
  const cloudGeoWide = new THREE.PlaneGeometry(1, 0.5625);
  const cloudGeoPuff = new THREE.PlaneGeometry(1, 0.5625);
  const cloudGeoCirrus = new THREE.PlaneGeometry(1, 0.50);

  const cloudGroup = new THREE.Group();
  cloudGroup.renderOrder = -5;
  scene.add(cloudGroup);

  const cumulusCount = profile.isLowEnd ? 18 : 30;
  const cirrusCount = profile.isLowEnd ? 8 : 16;
  const cloudData: {
    mesh: THREE.Mesh;
    x: number;
    y: number;
    z: number;
    speed: number;
    isCirrus: boolean;
    rotZ: number;
  }[] = [];
  const dummy = new THREE.Object3D();

  // Thin horizontal cloud layers facing STRAIGHT DOWN — never clip or tilt from any look angle!
  for (let i = 0; i < cumulusCount; i++) {
    const useStratus = i % 2 === 0;
    const mesh = new THREE.Mesh(
      useStratus ? cloudGeoWide : cloudGeoPuff,
      useStratus ? cloudMatWide : cloudMatPuff
    );
    const angle = (i / cumulusCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
    const radius = 55 + Math.random() * 340;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const cy = 116 + Math.random() * 36;
    const scale = useStratus ? 86 + Math.random() * 58 : 74 + Math.random() * 48;
    const rotZ = Math.random() * Math.PI * 2;
    mesh.position.set(cx, cy, cz);
    mesh.rotation.set(Math.PI / 2, 0, rotZ);
    mesh.scale.set(scale, scale, 1);
    mesh.renderOrder = -5;
    mesh.frustumCulled = false;
    cloudGroup.add(mesh);
    cloudData.push({
      mesh,
      x: cx,
      y: cy,
      z: cz,
      speed: 0.65 + Math.random() * 0.45,
      isCirrus: false,
      rotZ,
    });
  }

  // Higher delicate feathery cirrus streaks facing down
  for (let i = 0; i < cirrusCount; i++) {
    const mesh = new THREE.Mesh(cloudGeoCirrus, cloudMatCirrus);
    const cx = (Math.random() - 0.5) * 760;
    const cz = (Math.random() - 0.5) * 760;
    const cy = 158 + Math.random() * 34;
    const scale = 96 + Math.random() * 68;
    const rotZ = Math.random() * Math.PI * 2;
    mesh.position.set(cx, cy, cz);
    mesh.rotation.set(Math.PI / 2, 0, rotZ);
    mesh.scale.set(scale, scale, 1);
    mesh.renderOrder = -6;
    mesh.frustumCulled = false;
    cloudGroup.add(mesh);
    cloudData.push({
      mesh,
      x: cx,
      y: cy,
      z: cz,
      speed: 0.38 + Math.random() * 0.25,
      isCirrus: true,
      rotZ,
    });
  }

  // 3. Warped High-Resolution Terrain (1.78x finer ground vertex resolution across central reserve!)
  const segs = profile.terrainSegs;
  const terrainGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const uvAttr = terrainGeo.attributes.uv as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const normals = new Float32Array(posAttr.count * 3);
  const terrainAo = new Float32Array(posAttr.count);

  // Realistic desaturated natural boreal & alpine color palette (no cartoon neon greens)
  const cForestFloor = new THREE.Color(0x283e24);
  const cDeepPine = new THREE.Color(0x1f331d);
  const cSunMeadow = new THREE.Color(0x495f2e);
  const cGoldenMeadow = new THREE.Color(0x696b38);
  const cTrailEarth = new THREE.Color(0x634d36);
  const cShoreSand = new THREE.Color(0x7f7054);
  const cMarshMoss = new THREE.Color(0x31442a);
  const cSwampMud = new THREE.Color(0x283623);
  const cSwampHammock = new THREE.Color(0x3f532c);
  const cSavannaSand = new THREE.Color(0xc79e63);
  const cSavannaDune = new THREE.Color(0xb6864c);
  const cSavannaGrass = new THREE.Color(0x9b8e48);
  const cSlateRock = new THREE.Color(0x4e5458);
  const cAlpineGranite = new THREE.Color(0x5b6166);
  const cAlpineSnow = new THREE.Color(0xdce5ec);
  const cTmp = new THREE.Color();

  // Uniform-balanced warp gives outer mountain biomes (Glacier Crest Refuge / High Alps) crisp solid triangles
  const warpAxis = (t: number) => t * (0.84 + 0.16 * t * t);
  const gridStride = segs + 1;
  const terrainXs = new Float32Array(gridStride);
  const terrainZs = new Float32Array(gridStride);
  const terrainYs = new Float32Array(gridStride * gridStride);

  for (let i = 0; i < posAttr.count; i++) {
    const rawX = posAttr.getX(i);
    const rawZ = posAttr.getZ(i);
    const vx = warpAxis(rawX / HALF_WORLD) * HALF_WORLD;
    const vz = warpAxis(rawZ / HALF_WORLD) * HALF_WORLD;
    const vy = groundHeightAt(vx, vz);
    posAttr.setXYZ(i, vx, vy, vz);
    const ix = i % gridStride;
    const iz = (i - ix) / gridStride;
    if (iz === 0) terrainXs[ix] = vx;
    if (ix === 0) terrainZs[iz] = vz;
    terrainYs[i] = vy;
    // Keep world-space UVs uniform so ground texture never stretches near edges
    uvAttr.setXY(i, vx / WORLD_SIZE + 0.5, vz / WORLD_SIZE + 0.5);

    const [nx, ny, nz] = groundNormalAt(vx, vz);
    normals[i * 3] = nx;
    normals[i * 3 + 1] = ny;
    normals[i * 3 + 2] = nz;

    // Fast 4-sample terrain concavity AO for shadowed gullies, banks, and rock crevices
    const hAvg =
      (groundHeightAt(vx - 3.6, vz) +
        groundHeightAt(vx + 3.6, vz) +
        groundHeightAt(vx, vz - 3.6) +
        groundHeightAt(vx, vz + 3.6)) *
      0.25;
    const cavity = Math.max(0, hAvg - vy);
    let ao = THREE.MathUtils.clamp(1.0 - cavity * 0.24, 0.58, 1.0);

    const trailD = distanceToTrail(vx, vz);
    const dLake = Math.hypot(vx - 175, vz + 145);
    const dMarsh = Math.hypot(vx - 25, vz + 315);
    const dPrairie = Math.hypot(vx - 580, vz - 40);
    const dCanyon = Math.hypot(vx + 540, vz - 520);
    const dSavanna = Math.hypot((vx - SAVANNA_CENTER.x) * 0.88, (vz - SAVANNA_CENTER.z) * 0.94);
    const dOasis = Math.hypot(vx - SAVANNA_OASIS_CENTER.x, vz - SAVANNA_OASIS_CENTER.z);
    const dAlps = Math.hypot((vx - HIGH_ALPS_CENTER.x) * 0.9, (vz - HIGH_ALPS_CENTER.z) * 0.95);
    const dSwamp = Math.hypot((vx - SWAMP_CENTER.x) * 0.88, (vz - SWAMP_CENTER.z) * 0.92);
    const patch = Math.sin(vx * 0.026) * Math.cos(vz * 0.024) * 0.5 + 0.5;
    const macroVar = Math.sin(vx * 0.011 + 1.2) * Math.cos(vz * 0.013 - 0.7) * 0.5 + 0.5;

    if (vy < WATER_LEVEL + 0.72) {
      if (dSwamp < 360) {
        cTmp.copy(cSwampMud).lerp(cMarshMoss, 0.35 + patch * 0.3);
      } else if (dSavanna < 350) {
        cTmp.copy(cSavannaSand).lerp(cShoreSand, 0.35);
      } else {
        cTmp.copy(cShoreSand).lerp(cTrailEarth, dMarsh < 105 ? 0.62 : 0.32);
      }
      if (vy < WATER_LEVEL) ao *= 0.84;
    } else if (dAlps < 380 && vy > 22) {
      // Crisp glaciated High Alps granite faces + dazzling snowcaps on flatter slopes
      const snowLine = Math.min(1, Math.max(0, (vy - 28) / 18));
      const slopeSnow = Math.min(1, Math.max(0, (ny - 0.60) * 3.0));
      cTmp.copy(cAlpineGranite).lerp(cAlpineSnow, snowLine * (0.28 + 0.72 * slopeSnow));
    } else if (vy > 28 && ny > 0.70) {
      cTmp.copy(cSlateRock).lerp(cAlpineSnow, Math.min(0.94, (vy - 28) / 14));
    } else if (dSwamp < 350) {
      // Lush Everglades bayou hammocks & mossy sawgrass flats
      cTmp.copy(cSwampMud).lerp(cSwampHammock, Math.min(1, (vy - WATER_LEVEL) * 0.85));
      if (patch > 0.58) cTmp.lerp(cGoldenMeadow, 0.16);
    } else if (dSavanna < 365) {
      // Golden sandy African savanna dunes blending softly into dry scrub grass & oasis rim
      const edgeBlend = Math.max(0, Math.min(1, 1 - (dSavanna - 220) / 145));
      const baseSav = cTmp.copy(cSavannaSand).lerp(cSavannaDune, patch * 0.65);
      if (macroVar > 0.55) baseSav.lerp(cSavannaGrass, 0.42);
      if (dOasis < 92) baseSav.lerp(cSunMeadow, Math.max(0, 1 - dOasis / 92) * 0.55);
      if (ny < 0.83) baseSav.lerp(cTrailEarth, 0.6);
      cTmp.copy(cGoldenMeadow).lerp(baseSav, edgeBlend);
    } else if (dCanyon < 230 && (ny < 0.88 || vy > 13.5)) {
      cTmp.setHex(0x8b5742).lerp(cSlateRock, 0.32);
    } else if (ny < 0.84 || vy > 19) {
      cTmp.copy(cSlateRock);
    } else if (trailD < 3.1) {
      const t = Math.max(0, 1 - trailD / 3.1);
      cTmp.copy(cSunMeadow).lerp(cTrailEarth, t * 0.92);
      ao *= 1.0 - t * 0.08;
    } else if (dMarsh < 105) {
      cTmp.copy(cMarshMoss).lerp(cDeepPine, patch * 0.45);
    } else if (dPrairie < 260) {
      cTmp.copy(cGoldenMeadow).lerp(cSunMeadow, 0.25 + patch * 0.38);
    } else if (vx < -24 && vz < 55) {
      cTmp.copy(cDeepPine).lerp(cForestFloor, patch * 0.65);
      ao *= 0.92;
    } else if (dLake > 102) {
      cTmp.copy(cSunMeadow).lerp(cGoldenMeadow, patch * 0.58);
    } else {
      cTmp.copy(cSunMeadow).lerp(cForestFloor, 0.32);
    }

    const jitter = Math.sin(vx * 0.14) * Math.cos(vz * 0.16) * 0.022;
    colors[i * 3] = Math.min(1, Math.max(0, cTmp.r + jitter));
    colors[i * 3 + 1] = Math.min(1, Math.max(0, cTmp.g + jitter));
    colors[i * 3 + 2] = Math.min(1, Math.max(0, cTmp.b + jitter));
    terrainAo[i] = ao;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  terrainGeo.setAttribute('aTerrainAo', new THREE.BufferAttribute(terrainAo, 1));
  terrainGeo.computeTangents();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrainGrass,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    vertexColors: true,
    flatShading: false,
    roughness: 0.93,
    metalness: 0.0,
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uQualityTier = qualityUniform;
    shader.uniforms.uRainWet = rainWetUniform;
    shader.uniforms.uFarFogColor = skyUniforms.uFarFogColor;
    shader.uniforms.uDrawDistance = drawDistUniform;
    shader.uniforms.uAerialBlur = aerialBlurUniform;
    shader.vertexShader =
      `attribute float aTerrainAo;\nvarying vec3 vTerrainWorld;\nvarying vec3 vTerrainNorm;\nvarying float vTerrainAo;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainWorld = position;
        vTerrainNorm = normal;
        vTerrainAo = aTerrainAo;`
      );
    shader.fragmentShader =
      `uniform float uQualityTier;\nuniform float uRainWet;\nuniform vec3 uFarFogColor;\nuniform float uDrawDistance;\nuniform float uAerialBlur;\nvarying vec3 vTerrainWorld;\nvarying vec3 vTerrainNorm;\nvarying float vTerrainAo;\n` +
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
          float camDistT = length(vViewPosition);
          if (uQualityTier > 0.5 && camDistT < 56.0) {
            float detailFade = smoothstep(56.0, 38.0, camDistT);
            float nearFade = smoothstep(46.0, 5.0, camDistT);

            // Multi-scale soil loam, grass variation & pine-needle forest floor (avoid high-frequency shimmering grain)
            float nMacro = tNoise(vTerrainWorld.xz * 0.21);
            float nMid = tNoise(vTerrainWorld.xz * 0.96);

            float organicContrast = (nMacro - 0.5) * 0.16 + (nMid - 0.5) * 0.11 * (0.45 + 0.55 * nearFade);
            vec3 turfShade = diffuseColor.rgb * (1.0 + organicContrast);

            // Forest soil & fallen needle humus patches
            float dryHumus = smoothstep(0.58, 0.88, nMid) * (0.35 + 0.65 * nearFade) * 0.18;
            turfShade = mix(turfShade, vec3(0.28, 0.22, 0.16), dryHumus * (1.0 - smoothstep(0.26, 0.52, diffuseColor.g)));

            // Shoreline mud, wet sand & river pebbles
            float shoreBand = 1.0 - smoothstep(${(WATER_LEVEL - 0.8).toFixed(2)}, ${(WATER_LEVEL + 0.72).toFixed(2)}, vTerrainWorld.y);
            float pebbleNoise = camDistT < 30.0 ? tNoise(vTerrainWorld.xz * 1.65) : 0.5;
            vec3 shoreCol = mix(vec3(0.32, 0.28, 0.22), vec3(0.44, 0.41, 0.36), pebbleNoise);
            turfShade = mix(turfShade, shoreCol, shoreBand * 0.45);

            // Stratified weathered granite/slate rock on steep slopes
            float slopeAmt = smoothstep(0.86, 0.64, vTerrainNorm.y);
            float rockFbm = tNoise(vec2(vTerrainWorld.x + vTerrainWorld.z, vTerrainWorld.y * 2.2) * 0.62) * 0.62
                          + tNoise(vec2(vTerrainWorld.x - vTerrainWorld.z, vTerrainWorld.y * 4.0) * 1.48) * 0.38;
            float crack = smoothstep(0.26, 0.10, abs(rockFbm - 0.5));
            vec3 rockCol = vec3(0.31, 0.33, 0.35) * (0.82 + rockFbm * 0.30 - crack * 0.18);

            vec3 detailedRgb = mix(turfShade, rockCol, slopeAmt * 0.82);

            // Darken wet shorelines & rain-soaked earth
            float wetAmt = clamp(shoreBand + uRainWet * 0.42, 0.0, 1.0);
            detailedRgb *= (1.0 - wetAmt * 0.22);
            diffuseColor.rgb = mix(diffuseColor.rgb, detailedRgb, detailFade);
          }
          // Apply terrain valley & gully cavity AO
          diffuseColor.rgb *= mix(0.66, 1.0, vTerrainAo);

          // Gentle far-distance atmospheric depth haze (subtle on clear days, richer in fog/rain/storm)
          if (uAerialBlur > 0.001) {
            float aerial = smoothstep(uDrawDistance * 0.85, uDrawDistance + 380.0, camDistT) * uAerialBlur;
            diffuseColor.rgb = mix(diffuseColor.rgb, uFarFogColor, clamp(aerial, 0.0, 0.68));
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (uQualityTier > 1.5) {
            float shoreWetR = 1.0 - smoothstep(${WATER_LEVEL.toFixed(1)}, ${(WATER_LEVEL + 0.85).toFixed(2)}, vTerrainWorld.y);
            float wetSurface = max(shoreWetR * 0.85, uRainWet * 0.68);
            roughnessFactor = mix(roughnessFactor, 0.36, wetSurface);
          }`
        );
  };
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 4. Remodeled High-Fidelity Physical Water: Multi-Octave Gerstner Waves, Analytical Slope Normals,
  //    Biome-Aware Depth Absorption (Alpine Teal / Oasis Amber / Everglades Tannin Bayou), Caustics & Shoreline Foam
  const waterSegs = Math.min(112, Math.max(48, profile.waterSegs));
  const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, waterSegs, waterSegs);
  waterGeo.rotateX(-Math.PI / 2);
  const wPos = waterGeo.attributes.position as THREE.BufferAttribute;
  const wUv = waterGeo.attributes.uv as THREE.BufferAttribute;
  const waterDepth = new Float32Array(wPos.count);
  for (let i = 0; i < wPos.count; i++) {
    const rawX = wPos.getX(i);
    const rawZ = wPos.getZ(i);
    const wx = warpAxis(rawX / HALF_WORLD) * HALF_WORLD;
    const wz = warpAxis(rawZ / HALF_WORLD) * HALF_WORLD;
    wPos.setXYZ(i, wx, 0, wz);
    wUv.setXY(i, wx / WORLD_SIZE + 0.5, wz / WORLD_SIZE + 0.5);
    const inBasin =
      isDesignatedWaterBasin(wx, wz) ||
      isDesignatedWaterBasin(wx + 5, wz) ||
      isDesignatedWaterBasin(wx - 5, wz) ||
      isDesignatedWaterBasin(wx, wz + 5) ||
      isDesignatedWaterBasin(wx, wz - 5);
    if (!inBasin) {
      waterDepth[i] = -1.0;
    } else {
      const d0 = WATER_LEVEL - groundHeightAt(wx, wz);
      const d1 = WATER_LEVEL - groundHeightAt(wx + 4.0, wz);
      const d2 = WATER_LEVEL - groundHeightAt(wx - 4.0, wz);
      const d3 = WATER_LEVEL - groundHeightAt(wx, wz + 4.0);
      const d4 = WATER_LEVEL - groundHeightAt(wx, wz - 4.0);
      waterDepth[i] = Math.max(d0, Math.min(0.45, Math.max(d1, d2, d3, d4)));
    }
  }
  waterGeo.setAttribute('aWaterDepth', new THREE.BufferAttribute(waterDepth, 1));

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.04,
    metalness: 0.14,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uWaterWaves = waterWaveUniform;
    shader.uniforms.uHorizonColor = skyUniforms.uHorizonColor;
    shader.uniforms.uZenithColor = skyUniforms.uZenithColor;
    shader.uniforms.uSunDir = skyUniforms.uSunDir;
    shader.uniforms.uSunColor = skyUniforms.uSunColor;
    shader.uniforms.uDaylight = skyUniforms.uDaylight;
    shader.uniforms.uWind = windUniform;

    shader.vertexShader =
      `uniform float uTime;\nuniform float uWaterWaves;\nuniform float uWind;\nattribute float aWaterDepth;\nvarying float vWaterDepth;\nvarying vec3 vWaterWorldPos;\nvarying float vWaveCrest;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWaterDepth = aWaterDepth;
        float wCrest = 0.0;
        if (uWaterWaves > 0.5 && aWaterDepth > 0.0) {
          float waveScale = smoothstep(0.0, 0.9, aWaterDepth) * (0.7 + clamp(uWind, 0.0, 12.0) * 0.08);
          vec2 wp = position.xz;
          float w1 = sin(dot(wp, vec2(0.14, 0.09)) + uTime * 1.45);
          float w2 = sin(dot(wp, vec2(-0.11, 0.17)) + uTime * 1.18);
          float w3 = sin(dot(wp, vec2(0.29, -0.21)) + uTime * 2.15);
          float dy = (w1 * 0.055 + w2 * 0.042 + w3 * 0.018) * waveScale;
          transformed.y += dy;
          wCrest = clamp((w1 + w2 * 0.8 + w3 * 0.4) * 0.45 + 0.25, 0.0, 1.0) * waveScale;
        }
        vWaveCrest = wCrest;
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader =
      `uniform float uTime;\nuniform float uWaterWaves;\nuniform vec3 uHorizonColor;\nuniform vec3 uZenithColor;\nuniform vec3 uSunDir;\nuniform vec3 uSunColor;\nuniform float uDaylight;\nvarying float vWaterDepth;\nvarying vec3 vWaterWorldPos;\nvarying float vWaveCrest;\n` +
      `float wHash(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }\n` +
      `float wNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y); }\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vWaterDepth < -0.35) discard;
        float depth = max(0.0, vWaterDepth);
        float shallowMask = 1.0 - exp(-depth * 0.92);
        float deepMask = smoothstep(0.65, 3.9, depth);

        // Multi-octave rotated capillary wave slopes for crisp glassy sky/sun reflections
        vec2 wp = vWaterWorldPos.xz;
        float t = uTime;
        float dHx = cos(dot(wp, vec2(0.14, 0.09)) + t * 1.45) * 0.048
                  + cos(dot(wp, vec2(-0.11, 0.17)) + t * 1.18) * (-0.032)
                  + cos(dot(wp, vec2(0.68, 0.42)) + t * 2.25) * 0.038
                  + cos(dot(wp, vec2(-0.54, 0.88)) - t * 1.92) * (-0.028)
                  + sin(dot(wp, vec2(1.92, -1.35)) + t * 3.1) * 0.022;
        float dHz = cos(dot(wp, vec2(0.14, 0.09)) + t * 1.45) * 0.030
                  + cos(dot(wp, vec2(-0.11, 0.17)) + t * 1.18) * 0.048
                  + cos(dot(wp, vec2(0.68, 0.42)) + t * 2.25) * 0.024
                  + cos(dot(wp, vec2(-0.54, 0.88)) - t * 1.92) * 0.042
                  + cos(dot(wp, vec2(1.64, 1.88)) - t * 2.75) * 0.020;
        vec3 waterN = normalize(vec3(-dHx * (0.45 + 0.85 * uWaterWaves), 1.0, -dHz * (0.45 + 0.85 * uWaterWaves)));
        vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
        vec3 sunD = normalize(uSunDir);

        // Biome-aware optical absorption tint
        float distSwamp = length((wp - vec2(${SWAMP_CENTER.x.toFixed(1)}, ${SWAMP_CENTER.z.toFixed(1)})) * vec2(0.88, 0.92));
        float swampBlend = 1.0 - smoothstep(260.0, 380.0, distSwamp);
        float distOasis = length(wp - vec2(${SAVANNA_OASIS_CENTER.x.toFixed(1)}, ${SAVANNA_OASIS_CENTER.z.toFixed(1)}));
        float oasisBlend = 1.0 - smoothstep(42.0, 74.0, distOasis);

        vec3 shallowTint = mix(vec3(0.14, 0.50, 0.48), vec3(0.24, 0.31, 0.16), swampBlend);
        shallowTint = mix(shallowTint, vec3(0.32, 0.49, 0.36), oasisBlend * 0.65);
        vec3 midTint = mix(vec3(0.04, 0.25, 0.34), vec3(0.10, 0.18, 0.11), swampBlend);
        vec3 abyssTint = mix(vec3(0.015, 0.095, 0.175), vec3(0.035, 0.075, 0.045), swampBlend);

        // Animated dual-layer interference caustics gleaming across clear shallows (skip deep/low-water pixels)
        float caust = 0.0;
        float causticVis = 0.0;
        if (uWaterWaves > 0.5 && depth < 2.8 && uDaylight > 0.05) {
          vec2 cUv1 = wp * 0.52 + vec2(t * 0.24, -t * 0.17) + waterN.xz * 0.45;
          vec2 cUv2 = wp * 0.71 + vec2(-t * 0.19, t * 0.28) - waterN.xz * 0.38;
          caust = pow(abs(sin(wNoise(cUv1) * 6.283 + t * 0.6) * sin(wNoise(cUv2) * 6.283 - t * 0.5)), 0.75);
          causticVis = caust * (1.0 - smoothstep(0.25, 2.75, depth)) * (1.0 - swampBlend * 0.68) * uDaylight;
        }

        vec3 bodyCol = mix(mix(shallowTint, midTint, shallowMask), abyssTint, deepMask)
                     + vec3(0.24, 0.54, 0.52) * causticVis * 0.42;

        // Crisp physical Fresnel sky + sunlit cloud reflection
        float nDotV = max(0.001, dot(waterN, viewDirW));
        float fresnel = clamp(0.04 + 0.96 * pow(1.0 - nDotV, 4.0), 0.04, 0.95);
        vec3 reflDir = reflect(-viewDirW, waterN);
        float skyPitch = clamp(reflDir.y, 0.0, 1.0);
        vec3 skyRefl = mix(uHorizonColor * 1.04, uZenithColor * 1.06, pow(skyPitch, 0.65));
        float reflCloud = smoothstep(0.46, 0.78, wNoise(reflDir.xz / max(0.15, reflDir.y + 0.12) * 0.8 + t * 0.015));
        skyRefl = mix(skyRefl, vec3(0.95, 0.96, 0.98) * (0.28 + 0.72 * uDaylight), reflCloud * 0.28 * skyPitch);

        // Dual specular sun glitter path: tight blinding diamond glint + broad warm sheen
        vec3 sunHalf = normalize(sunD + viewDirW);
        float hDot = max(0.0, dot(waterN, sunHalf));
        float specTight = pow(hDot, 360.0) * 1.9 * uDaylight;
        float specBroad = pow(hDot, 42.0) * 0.24 * uDaylight;

        // Crisp multi-band shoreline lapping foam + subtle open-water crest sheen
        float foamNoise = wNoise(wp * 1.45 + vec2(t * 0.18, -t * 0.14));
        float shoreWave1 = sin(depth * 22.0 - t * 2.6 + foamNoise * 2.2) * 0.5 + 0.5;
        float shoreWave2 = sin(depth * 13.0 - t * 1.7 - foamNoise * 1.8) * 0.5 + 0.5;
        float edgeZone = (1.0 - smoothstep(0.01, 0.44, depth)) * smoothstep(0.0, 0.035, depth);
        float shoreFoam = edgeZone * smoothstep(0.46, 0.86, shoreWave1 * 0.65 + shoreWave2 * 0.35 + foamNoise * 0.24);
        float crestFoam = smoothstep(0.76, 1.0, vWaveCrest) * foamNoise * 0.16 * uWaterWaves;

        if (cameraPosition.y < ${(WATER_LEVEL - 0.04).toFixed(2)}) {
          float upDot = clamp(-viewDirW.y, 0.0, 1.0);
          float snell = smoothstep(0.28, 0.85, upDot);
          vec3 underCol = mix(vec3(0.04, 0.20, 0.27), mix(uHorizonColor, vec3(0.42, 0.82, 0.84), 0.45), snell * 0.82);
          diffuseColor.rgb = underCol + vec3(0.18, 0.48, 0.48) * caust * 0.42 * uDaylight;
          diffuseColor.a = mix(0.92, 0.40, snell);
        } else {
          vec3 foamCol = mix(vec3(0.84, 0.90, 0.92), vec3(0.68, 0.72, 0.60), swampBlend * 0.55) * (0.35 + 0.65 * uDaylight);
          vec3 waterSurface = mix(bodyCol, skyRefl, fresnel * 0.78) + uSunColor * (specTight + specBroad);
          diffuseColor.rgb = mix(waterSurface, foamCol, clamp(shoreFoam * 0.85 + crestFoam, 0.0, 0.88));

          float edgeFeather = smoothstep(-0.14, 0.10, vWaterDepth);
          float baseAlpha = mix(0.26, mix(0.86, 0.94, swampBlend), max(shallowMask, deepMask));
          diffuseColor.a = edgeFeather * clamp(mix(baseAlpha, 0.97, fresnel * 0.62) + shoreFoam * 0.35, 0.18, 0.97);
        }`
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = false;
  waterMesh.renderOrder = 2;
  scene.add(waterMesh);

  // 5. High-Clearance Arched Timber Truss Bridge over Mossbrook River (merged into 5 draw calls!)
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(BRIDGE_CENTER_X, 0, BRIDGE_CENTER_Z);
  bridgeGroup.rotation.y = BRIDGE_YAW;

  const bridgeDeckMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0xa47a52,
    roughness: 0.84,
  });
  const bridgeBeamMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x62442a,
    roughness: 0.88,
  });
  const bridgeStoneMat = new THREE.MeshStandardMaterial({
    map: textures.terrainRock,
    color: 0x7b7871,
    roughness: 0.94,
  });
  const bridgeIronMat = new THREE.MeshStandardMaterial({
    color: 0x2f3438,
    roughness: 0.48,
    metalness: 0.72,
  });
  const bridgeLanternMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  const bridgeDisposables: (THREE.BufferGeometry | THREE.Material)[] = [
    bridgeDeckMat,
    bridgeBeamMat,
    bridgeStoneMat,
    bridgeIronMat,
    bridgeLanternMat,
  ];

  const deckParts: THREE.BufferGeometry[] = [];
  const beamParts: THREE.BufferGeometry[] = [];
  const stoneParts: THREE.BufferGeometry[] = [];
  const ironParts: THREE.BufferGeometry[] = [];
  const lanternParts: THREE.BufferGeometry[] = [];
  const _bDummy = new THREE.Object3D();

  const pushBridgePart = (
    bucket: THREE.BufferGeometry[],
    src: THREE.BufferGeometry,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1
  ) => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    _bDummy.position.set(px, py, pz);
    _bDummy.rotation.set(rx, ry, rz);
    _bDummy.scale.set(sx, sy, sz);
    _bDummy.updateMatrix();
    g.applyMatrix4(_bDummy.matrix);
    bucket.push(g);
  };

  const bridgeSegs = 22;
  const deckSegLen = (BRIDGE_HALF_LEN * 2) / bridgeSegs;
  const deckWidth = BRIDGE_HALF_WIDTH * 2;
  const postHeights = new Map<number, number>();

  for (let i = 0; i < bridgeSegs; i++) {
    const z0 = -BRIDGE_HALF_LEN + i * deckSegLen;
    const z1 = z0 + deckSegLen;
    const zm = (z0 + z1) * 0.5;
    const y0 = getBridgeArchY(z0);
    const y1 = getBridgeArchY(z1);
    const ym = (y0 + y1) * 0.5;
    const dy = y1 - y0;
    const slopeLen = Math.hypot(deckSegLen, dy);
    const pitch = -Math.atan2(dy, deckSegLen);

    const dGeo = new THREE.BoxGeometry(deckWidth, 0.24, slopeLen + 0.14);
    pushBridgePart(deckParts, dGeo, 0, ym - 0.12, zm, pitch);
    dGeo.dispose();

    for (const side of [-1, 1]) {
      const curbX = side * (BRIDGE_HALF_WIDTH - 0.16);
      const curbGeo = new THREE.BoxGeometry(0.28, 0.22, slopeLen + 0.14);
      pushBridgePart(beamParts, curbGeo, curbX, ym + 0.09, zm, pitch);
      curbGeo.dispose();

      const girderGeo = new THREE.BoxGeometry(0.32, 0.42, slopeLen + 0.18);
      pushBridgePart(beamParts, girderGeo, side * (BRIDGE_HALF_WIDTH - 0.35), ym - 0.38, zm, pitch);
      girderGeo.dispose();

      const railGeo = new THREE.BoxGeometry(0.18, 0.14, slopeLen + 0.12);
      pushBridgePart(beamParts, railGeo, side * (BRIDGE_HALF_WIDTH - 0.14), ym + 1.18, zm, pitch);
      railGeo.dispose();

      const midRailGeo = new THREE.BoxGeometry(0.11, 0.10, slopeLen + 0.10);
      pushBridgePart(beamParts, midRailGeo, side * (BRIDGE_HALF_WIDTH - 0.14), ym + 0.64, zm, pitch);
      midRailGeo.dispose();
    }

    if (i % 2 === 0) {
      const tieGeo = new THREE.BoxGeometry(deckWidth - 0.4, 0.22, 0.26);
      pushBridgePart(beamParts, tieGeo, 0, ym - 0.56, zm);
      tieGeo.dispose();
    }

    postHeights.set(i, y0);
    if (i === bridgeSegs - 1) postHeights.set(bridgeSegs, y1);
  }

  const postGeo = new THREE.BoxGeometry(0.24, 1.38, 0.24);
  const strutGeo = new THREE.BoxGeometry(0.14, 0.14, deckSegLen * 2.25);
  const strapGeo = new THREE.BoxGeometry(0.28, 0.14, 0.28);
  const capGeo = new THREE.ConeGeometry(0.22, 0.16, 4);
  const globeGeo = new THREE.BoxGeometry(0.20, 0.24, 0.20);

  for (let i = 0; i <= bridgeSegs; i += 2) {
    const pz = -BRIDGE_HALF_LEN + i * deckSegLen;
    const py = postHeights.get(i) ?? getBridgeArchY(pz);
    const isEnd = i === 0 || i === bridgeSegs;
    const isTrussBay = i < bridgeSegs;
    const nextY = isTrussBay ? postHeights.get(i + 2) ?? getBridgeArchY(pz + deckSegLen * 2) : py;

    for (const side of [-1, 1]) {
      const px = side * (BRIDGE_HALF_WIDTH - 0.14);
      pushBridgePart(beamParts, postGeo, px, py + (isEnd ? 0.92 : 0.62), pz, 0, 0, 0, 1, isEnd ? 1.55 : 1.0, 1);
      pushBridgePart(ironParts, strapGeo, px, py + 0.08, pz);

      if (isEnd) {
        pushBridgePart(ironParts, capGeo, px, py + 2.28, pz, 0, Math.PI / 4, 0);
        pushBridgePart(lanternParts, globeGeo, px, py + 2.08, pz);
      }

      if (isTrussBay && i >= 2 && i <= bridgeSegs - 4) {
        const midZ = pz + deckSegLen;
        const midY = (py + nextY) * 0.5 + 0.62;
        const tilt = i % 4 === 0 ? 0.34 : -0.34;
        pushBridgePart(beamParts, strutGeo, px, midY, midZ, tilt);
      }
    }
  }
  postGeo.dispose();
  strutGeo.dispose();
  strapGeo.dispose();
  capGeo.dispose();
  globeGeo.dispose();

  for (const endSign of [-1, 1]) {
    const az = endSign * (BRIDGE_HALF_LEN - 2.6);
    const ay = getBridgeArchY(az);
    const pierH = Math.max(4.8, ay - (WATER_LEVEL - 2.2));
    const abutGeo = new THREE.BoxGeometry(deckWidth + 1.4, pierH, 4.4);
    pushBridgePart(stoneParts, abutGeo, 0, ay - pierH * 0.5 - 0.15, az + endSign * 1.1);
    abutGeo.dispose();

    for (const side of [-1, 1]) {
      const wingGeo = new THREE.BoxGeometry(0.85, 2.2, 4.2);
      pushBridgePart(stoneParts, wingGeo, side * (BRIDGE_HALF_WIDTH + 0.55), ay - 0.4, az + endSign * 3.1, 0, side * endSign * 0.28, 0);
      wingGeo.dispose();
    }

    const apronGeo = new THREE.BoxGeometry(deckWidth + 0.4, 0.35, 3.2);
    const edgeY = getBridgeArchY(endSign * BRIDGE_HALF_LEN);
    pushBridgePart(stoneParts, apronGeo, 0, edgeY - 0.16, endSign * (BRIDGE_HALF_LEN + 1.2), endSign * 0.09);
    apronGeo.dispose();
  }

  const finalizeBridgeBucket = (
    parts: THREE.BufferGeometry[],
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean
  ) => {
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    if (!merged) return;
    bridgeDisposables.push(merged);
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    bridgeGroup.add(m);
  };

  finalizeBridgeBucket(deckParts, bridgeDeckMat, !isSoftwareGl, true);
  finalizeBridgeBucket(beamParts, bridgeBeamMat, !isSoftwareGl, false);
  finalizeBridgeBucket(stoneParts, bridgeStoneMat, !isSoftwareGl, true);
  finalizeBridgeBucket(ironParts, bridgeIronMat, false, false);
  finalizeBridgeBucket(lanternParts, bridgeLanternMat, false, false);

  scene.add(bridgeGroup);

  // Wind sway + Canopy AO + Sun Subsurface Backlighting shader helper
  const applyWindSway = (
    mat: THREE.MeshStandardMaterial,
    amplitude: number,
    backlightStrength = 0,
    canopyAoHeight = 0
  ) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.uniforms.uWind = windUniform;
      shader.uniforms.uQualityTier = qualityUniform;
      shader.uniforms.uSunDir = skyUniforms.uSunDir;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\nvarying vec3 vLeafWorldDir;\nvarying float vFoliageLocalY;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vFoliageLocalY = position.y;
          float swayAmt = max(0.0, position.y) * ${amplitude.toFixed(4)};
          vec4 worldInstPos = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            worldInstPos = instanceMatrix * worldInstPos;
          #endif
          float phase = worldInstPos.x * 0.23 + worldInstPos.z * 0.19 + uTime * (1.15 + uWind * 0.16);
          float gust = 0.72 + 0.28 * sin(worldInstPos.x * 0.045 - uTime * 0.65);
          transformed.x += sin(phase) * swayAmt * (0.20 + uWind * 0.08) * gust;
          transformed.z += cos(phase * 0.82) * swayAmt * (0.14 + uWind * 0.06) * gust;
          vLeafWorldDir = worldInstPos.xyz - cameraPosition;`
        );
      if (backlightStrength > 0 || canopyAoHeight > 0) {
        shader.fragmentShader =
          `uniform float uQualityTier;\nuniform vec3 uSunDir;\nvarying vec3 vLeafWorldDir;\nvarying float vFoliageLocalY;\n` +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            ${
              canopyAoHeight > 0
                ? `float canopyAo = mix(0.68, 1.06, clamp(vFoliageLocalY / ${canopyAoHeight.toFixed(2)}, 0.0, 1.0));
                   diffuseColor.rgb *= canopyAo;`
                : ''
            }
            if (uQualityTier > 1.5 && uSunDir.y > 0.02) {
              vec3 viewRay = normalize(vLeafWorldDir);
              float sss = pow(max(0.0, dot(viewRay, normalize(uSunDir))), 3.0);
              float tierScale = uQualityTier > 2.5 ? 1.0 : 0.64;
              diffuseColor.rgb += vec3(0.16, 0.22, 0.06) * sss * ${backlightStrength.toFixed(2)} * tierScale;
            }`
          );
      }
    };
  };

  // 6. Upgraded Pines, Spruces & Birches/Aspens (Spatial Grid Chunked!)
  const treeObstacles: TreeObstacle[] = [];
  const pineTrunkInstances: PlacedInstance[] = [];
  const pineCanopyInstances: PlacedInstance[] = [];
  const birchTrunkInstances: PlacedInstance[] = [];
  const birchCrownInstances: PlacedInstance[] = [];

  for (let i = 0; i < 8200; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 38 + Math.sqrt(Math.random()) * 1450;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    if (Math.abs(tx) > HALF_WORLD - 60 || Math.abs(tz) > HALF_WORLD - 60) continue;

    if (Math.hypot(tx, tz) < 35) continue;
    if (isTrainingBayArea(tx, tz) || isTrainingRangeArea(tx, tz) || isHarbourArea(tx, tz)) continue;
    // Keep Golden Savanna & Everglades Bayou open for their signature Acacia & Bald Cypress trees!
    if (Math.hypot((tx - SAVANNA_CENTER.x) * 0.88, (tz - SAVANNA_CENTER.z) * 0.94) < 320) continue;
    if (Math.hypot((tx - SWAMP_CENTER.x) * 0.88, (tz - SWAMP_CENTER.z) * 0.92) < 310) continue;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(tx - op.x, tz - op.z) < 14)) continue;
    if (distanceToTrail(tx, tz) < 4.8) continue;
    if (distanceToRiver(tx, tz) < riverHalfWidthAt(tx) + 2.2) continue;

    const ty = groundHeightAt(tx, tz);
    if (ty < WATER_LEVEL + 0.55 || ty > 28.5) continue;
    const [, ny] = groundNormalAt(tx, tz);
    if (ny < 0.81) continue;

    const inMeadow = Math.hypot(tx + 185, tz - 185) < 92 && Math.random() < 0.85;
    const inPrairie = Math.hypot(tx - 580, tz - 40) < 210 && Math.random() < 0.88;
    const inCanyon = Math.hypot(tx + 540, tz - 520) < 190 && Math.random() < 0.72;
    if (inMeadow || inPrairie || inCanyon) continue;

    const scale = 0.84 + Math.random() * 0.72;
    const ry = Math.random() * Math.PI * 2;

    dummy.position.set(tx, ty - 0.16, tz);
    dummy.rotation.set((Math.random() - 0.5) * 0.04, ry, (Math.random() - 0.5) * 0.04);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    const mat4 = dummy.matrix.clone();

    if (Math.random() < 0.72) {
      const tint = new THREE.Color();
      if (pineCanopyInstances.length % 5 === 0) {
        tint.setHSL(0.39 + (pineCanopyInstances.length % 3) * 0.015, 0.28, 0.24 + (pineCanopyInstances.length % 4) * 0.025);
      } else {
        tint.setHSL(0.31 + (pineCanopyInstances.length % 6) * 0.012, 0.32, 0.23 + (pineCanopyInstances.length % 5) * 0.025);
      }
      pineTrunkInstances.push({ matrix: mat4, x: tx, z: tz });
      pineCanopyInstances.push({ matrix: mat4, color: tint, x: tx, z: tz });
    } else {
      const tint = new THREE.Color();
      if (birchCrownInstances.length % 5 < 2) {
        tint.setHSL(0.11 + (birchCrownInstances.length % 4) * 0.014, 0.56, 0.40 + (birchCrownInstances.length % 3) * 0.035);
      } else {
        tint.setHSL(0.25 + (birchCrownInstances.length % 5) * 0.016, 0.38, 0.33 + (birchCrownInstances.length % 3) * 0.035);
      }
      birchTrunkInstances.push({ matrix: mat4, x: tx, z: tz });
      birchCrownInstances.push({ matrix: mat4, color: tint, x: tx, z: tz });
    }
    treeObstacles.push({ x: tx, z: tz, radius: 0.56 * scale });
  }

  // Scenic coastal pine framing strictly outside Training Island shooting lanes & skeet flight arcs
  const trainingFringeCoords: [number, number][] = [
    [531, 825], [534, 795], [530, 760], [532, 720], [531, 675], [533, 630], [535, 588],
    [649, 822], [651, 785], [650, 745], [648, 700], [650, 650], [648, 600],
    [562, 549], [590, 548], [620, 549],
  ];
  for (const [tx, tz] of trainingFringeCoords) {
    const ty = groundHeightAt(tx, tz);
    if (ty < WATER_LEVEL + 0.5) continue;
    const scale = 0.85 + Math.random() * 0.45;
    dummy.position.set(tx, ty - 0.16, tz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    const mat4 = dummy.matrix.clone();
    const tint = new THREE.Color().setHSL(0.32 + Math.random() * 0.04, 0.31, 0.24 + Math.random() * 0.04);
    pineTrunkInstances.push({ matrix: mat4, x: tx, z: tz });
    pineCanopyInstances.push({ matrix: mat4, color: tint, x: tx, z: tz });
    treeObstacles.push({ x: tx, z: tz, radius: 0.56 * scale });
  }

  // Sculpted Pine Trunk with flared root buttresses + detailed bark normal map
  const ptShaft = new THREE.CylinderGeometry(0.11, 0.34, 5.8, 12);
  ptShaft.translate(0, 2.9, 0);
  const ptRoot = new THREE.CylinderGeometry(0.32, 0.56, 0.85, 12);
  ptRoot.translate(0, 0.38, 0);
  const ptParts: THREE.BufferGeometry[] = [ptShaft, ptRoot];
  for (let b = 0; b < 4; b++) {
    const ba = (b / 4) * Math.PI * 2 + 0.35;
    const spur = new THREE.CylinderGeometry(0.06, 0.16, 0.95, 7);
    spur.rotateZ(0.58);
    spur.rotateY(ba);
    spur.translate(Math.cos(ba) * 0.28, 0.22, Math.sin(ba) * 0.28);
    ptParts.push(spur);
  }
  const pineTrunkGeo = safeMerge(ptParts, true);
  ptParts.forEach((g) => g.dispose());

  const pineTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0x624836,
    roughness: 0.92,
  });
  applyWindSway(pineTrunkMat, 0.014, 0, 0);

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

  // High & Ultra: 6 dense drooping scalloped bough tiers with feathery needle skirts
  const h1 = sculptBoughTier(2.68, 2.9, 16, 3, 0.1, 3.45);
  const h2 = sculptBoughTier(2.34, 2.7, 16, 3, 0.65, 4.7);
  const h3 = sculptBoughTier(1.94, 2.45, 16, 3, 1.25, 5.95);
  const h4 = sculptBoughTier(1.54, 2.25, 14, 3, 1.9, 7.1);
  const h5 = sculptBoughTier(1.12, 1.95, 14, 2, 2.5, 8.2);
  const h6 = sculptBoughTier(0.68, 1.78, 12, 2, 3.1, 9.25);
  const pineCanopyHighGeo = safeMerge([h1, h2, h3, h4, h5, h6], true);
  [h1, h2, h3, h4, h5, h6].forEach((g) => g.dispose());

  const pineLeafMat = new THREE.MeshStandardMaterial({
    map: textures.foliagePine,
    color: 0xffffff,
    roughness: 0.84,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
  });
  applyWindSway(pineLeafMat, 0.034, 0.72, 9.5);

  const pineTrunkChunks = createSpatialChunks(scene, pineTrunkGeo, pineTrunkMat, pineTrunkInstances, 14, {
    castShadow: !isSoftwareGl,
    receiveShadow: true,
  });
  const pineCanopyChunks = createSpatialChunks(scene, pineCanopyHighGeo, pineLeafMat, pineCanopyInstances, 14, {
    castShadow: false,
    receiveShadow: true,
    hasColor: true,
  });

  // Birches & Aspens (forked trunks with root flare + airy ruffled leaf crowns)
  const btMain = new THREE.CylinderGeometry(0.11, 0.24, 5.0, 12);
  btMain.translate(0, 2.5, 0);
  const btRoot = new THREE.CylinderGeometry(0.22, 0.34, 0.65, 10);
  btRoot.translate(0, 0.32, 0);
  const btFork = new THREE.CylinderGeometry(0.06, 0.1, 2.3, 9);
  btFork.rotateZ(-0.46);
  btFork.translate(0.52, 4.0, 0.16);
  const btFork2 = new THREE.CylinderGeometry(0.05, 0.09, 1.8, 8);
  btFork2.rotateZ(0.42);
  btFork2.rotateX(0.2);
  btFork2.translate(-0.42, 4.2, -0.18);
  const birchTrunkGeo = safeMerge([btMain, btRoot, btFork, btFork2], true);
  btMain.dispose();
  btRoot.dispose();
  btFork.dispose();
  btFork2.dispose();

  const birchTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.barkBirch,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    color: 0xe6e1d4,
    roughness: 0.84,
  });
  applyWindSway(birchTrunkMat, 0.015, 0, 0);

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
    roughness: 0.78,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
  });
  applyWindSway(birchLeafMat, 0.048, 0.92, 7.2);

  const birchTrunkChunks = createSpatialChunks(scene, birchTrunkGeo, birchTrunkMat, birchTrunkInstances, 14, {
    castShadow: !isSoftwareGl,
    receiveShadow: true,
  });
  const birchCrownChunks = createSpatialChunks(scene, birchCrownHighGeo, birchLeafMat, birchCrownInstances, 14, {
    castShadow: false,
    receiveShadow: true,
    hasColor: true,
  });

  // 6b. Golden Savanna Flat-Top Acacia Trees & Everglades Flared Bald Cypress Trees
  const acaciaTrunkParts: THREE.BufferGeometry[] = [];
  const aBase = new THREE.CylinderGeometry(0.18, 0.34, 2.8, 10);
  aBase.rotateZ(0.08);
  aBase.translate(0.1, 1.4, 0);
  acaciaTrunkParts.push(aBase);
  const aBranches: [number, number, number, number, number, number, number][] = [
    [0.08, 0.14, 2.8, -0.78, 0.25, 0.92, 3.6],
    [0.08, 0.14, 2.9, 0.72, -0.35, -0.88, 3.65],
    [0.07, 0.13, 2.6, 0.12, 1.12, 0.15, 3.7],
    [0.07, 0.12, 2.5, -0.18, -1.16, -0.25, 3.55],
  ];
  for (const [rt, rb, len, rz, rx, tx, ty] of aBranches) {
    const br = new THREE.CylinderGeometry(rt, rb, len, 8);
    br.rotateZ(rz);
    br.rotateX(rx);
    br.translate(tx, ty, rx * 0.8);
    acaciaTrunkParts.push(br);
  }
  const acaciaTrunkGeo = safeMerge(acaciaTrunkParts, true);
  acaciaTrunkParts.forEach((g) => g.dispose());

  const acaciaCrownParts: THREE.BufferGeometry[] = [];
  const aDiscs: [number, number, number, number, number][] = [
    [0, 4.95, 0, 3.8, 0.72],
    [2.1, 4.65, 0.5, 2.4, 0.58],
    [-2.0, 4.7, -0.45, 2.5, 0.56],
    [0.3, 4.85, 1.9, 2.1, 0.54],
    [-0.4, 4.75, -1.85, 2.15, 0.54],
  ];
  for (const [dx, dy, dz, r, sy] of aDiscs) {
    const disc = new THREE.IcosahedronGeometry(r, 1);
    disc.scale(1, sy / r, 1);
    disc.translate(dx, dy, dz);
    acaciaCrownParts.push(disc);
  }
  const acaciaCrownGeo = safeMerge(acaciaCrownParts, true);
  acaciaCrownParts.forEach((g) => g.dispose());

  const acaciaTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: 0x5c4734,
    roughness: 0.94,
  });
  const acaciaLeafMat = new THREE.MeshStandardMaterial({
    map: textures.foliageLeaf,
    color: 0x6f7c3c,
    roughness: 0.82,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
  });
  applyWindSway(acaciaLeafMat, 0.032, 0.75, 5.2);

  const acaciaTrunkInstances: PlacedInstance[] = [];
  const acaciaCrownInstances: PlacedInstance[] = [];
  for (let i = 0; i < 420 && acaciaTrunkInstances.length < 135; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 28 + Math.sqrt(Math.random()) * 290;
    const ax = SAVANNA_CENTER.x + Math.cos(ang) * rad;
    const az = SAVANNA_CENTER.z + Math.sin(ang) * rad;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(ax - op.x, az - op.z) < 16)) continue;
    const ay = groundHeightAt(ax, az);
    if (ay < WATER_LEVEL + 0.45) continue;
    const sc = 0.88 + Math.random() * 0.65;
    dummy.position.set(ax, ay - 0.14, az);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    const mat4 = dummy.matrix.clone();
    const tint = new THREE.Color().setHSL(0.18 + Math.random() * 0.07, 0.36, 0.33 + Math.random() * 0.08);
    acaciaTrunkInstances.push({ matrix: mat4, x: ax, z: az });
    acaciaCrownInstances.push({ matrix: mat4, color: tint, x: ax, z: az });
    treeObstacles.push({ x: ax, z: az, radius: 0.5 * sc });
  }
  const acaciaTrunkChunks = createSpatialChunks(scene, acaciaTrunkGeo, acaciaTrunkMat, acaciaTrunkInstances, 10, {
    castShadow: !isSoftwareGl,
    receiveShadow: true,
  });
  const acaciaCrownChunks = createSpatialChunks(scene, acaciaCrownGeo, acaciaLeafMat, acaciaCrownInstances, 10, {
    castShadow: false,
    receiveShadow: true,
    hasColor: true,
  });

  // Everglades Bald Cypress Trees (dramatically flared fluted buttresses rising out of water & hammocks!)
  const cypParts: THREE.BufferGeometry[] = [];
  const cypShaft = new THREE.CylinderGeometry(0.16, 0.38, 7.6, 12);
  cypShaft.translate(0, 3.8, 0);
  const cypButtress = new THREE.CylinderGeometry(0.36, 0.92, 2.5, 12);
  cypButtress.translate(0, 0.85, 0);
  cypParts.push(cypShaft, cypButtress);
  for (let k = 0; k < 5; k++) {
    const ka = (k / 5) * Math.PI * 2;
    const knee = new THREE.ConeGeometry(0.13, 0.82, 7);
    knee.translate(Math.cos(ka) * 1.18, 0.32, Math.sin(ka) * 1.18);
    cypParts.push(knee);
  }
  const cypressTrunkGeo = safeMerge(cypParts, true);
  cypParts.forEach((g) => g.dispose());

  const cypCrownParts: THREE.BufferGeometry[] = [];
  const cypLayers: [number, number, number, number, number][] = [
    [0, 6.2, 0, 2.55, 1.35],
    [1.1, 6.8, 0.7, 1.75, 1.05],
    [-1.2, 6.9, -0.6, 1.85, 1.1],
    [0.2, 7.8, -0.3, 1.65, 1.15],
  ];
  for (const [cx, cy, cz, r, sy] of cypLayers) {
    const lobe = new THREE.IcosahedronGeometry(r, 1);
    lobe.scale(1, sy / r, 1);
    lobe.translate(cx, cy, cz);
    cypCrownParts.push(lobe);
  }
  const cypressCrownGeo = safeMerge(cypCrownParts, true);
  cypCrownParts.forEach((g) => g.dispose());

  const cypressTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(0.82, 0.82),
    color: 0x574c42,
    roughness: 0.94,
  });
  const cypressLeafMat = new THREE.MeshStandardMaterial({
    map: textures.foliageLeaf,
    color: 0xffffff,
    roughness: 0.82,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
  });
  applyWindSway(cypressLeafMat, 0.045, 0.85, 8.2);

  const cypressTrunkInstances: PlacedInstance[] = [];
  const cypressCrownInstances: PlacedInstance[] = [];
  for (let i = 0; i < 680 && cypressTrunkInstances.length < 220; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 18 + Math.sqrt(Math.random()) * 310;
    const cx = SWAMP_CENTER.x + Math.cos(ang) * rad;
    const cz = SWAMP_CENTER.z + Math.sin(ang) * rad;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(cx - op.x, cz - op.z) < 16)) continue;
    const cy = groundHeightAt(cx, cz);
    // Bald cypresses thrive both on hammocks and standing right inside shallow bayou water!
    if (cy < WATER_LEVEL - 1.15 || cy > WATER_LEVEL + 2.8) continue;
    const sc = 0.86 + Math.random() * 0.72;
    dummy.position.set(cx, Math.max(cy - 0.35, WATER_LEVEL - 1.1), cz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    const mat4 = dummy.matrix.clone();
    const tint = new THREE.Color().setHSL(0.28 + Math.random() * 0.06, 0.28, 0.27 + Math.random() * 0.08);
    cypressTrunkInstances.push({ matrix: mat4, x: cx, z: cz });
    cypressCrownInstances.push({ matrix: mat4, color: tint, x: cx, z: cz });
    treeObstacles.push({ x: cx, z: cz, radius: 0.72 * sc });
  }
  const cypressTrunkChunks = createSpatialChunks(scene, cypressTrunkGeo, cypressTrunkMat, cypressTrunkInstances, 10, {
    castShadow: !isSoftwareGl,
    receiveShadow: true,
  });
  const cypressCrownChunks = createSpatialChunks(scene, cypressCrownGeo, cypressLeafMat, cypressCrownInstances, 10, {
    castShadow: false,
    receiveShadow: true,
    hasColor: true,
  });

  // 7. Sculpted Boulders & Fallen Logs (Chunked!)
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
    normalMap: textures.terrainRockNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: 0xcfd3d1,
    roughness: 0.88,
  });
  const rockInstances: PlacedInstance[] = [];
  const rockCount = 1120;
  for (let i = 0; i < rockCount * 2 && rockInstances.length < rockCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 24 + Math.sqrt(Math.random()) * 1440;
    const rx = Math.cos(a) * dist;
    const rz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(rx - op.x, rz - op.z) < 12)) continue;
    if (isTrainingBayArea(rx, rz) || isTrainingRangeArea(rx, rz) || isHarbourArea(rx, rz)) continue;
    const ry = groundHeightAt(rx, rz);
    if (ry < WATER_LEVEL - 0.25) continue;
    const s = 0.65 + Math.random() * 2.2;
    dummy.position.set(rx, ry - s * 0.28, rz);
    dummy.rotation.set(Math.random() * 2, Math.random() * 6, Math.random() * 2);
    dummy.scale.set(s * (0.9 + Math.random() * 0.5), s * 0.68, s * (0.9 + Math.random() * 0.5));
    dummy.updateMatrix();
    const shade = 0.43 + Math.random() * 0.14;
    rockInstances.push({
      matrix: dummy.matrix.clone(),
      color: new THREE.Color(shade, shade * 1.01, shade * 1.03),
      x: rx,
      z: rz,
    });
  }
  const rockChunks = createSpatialChunks(scene, rockGeo, rockMat, rockInstances, 14, {
    castShadow: !isSoftwareGl,
    receiveShadow: true,
    hasColor: true,
  });

  // Sculpted Organic Fallen Logs with slight bend, root flare & broken branch stubs
  const logMain = new THREE.CylinderGeometry(0.19, 0.31, 4.6, 12, 6);
  const logPos = logMain.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < logPos.count; i++) {
    const vx = logPos.getX(i);
    const vy = logPos.getY(i);
    const vz = logPos.getZ(i);
    const bend = Math.sin((vy / 2.3) * 1.15) * 0.14;
    const bump = 1 + Math.sin(vy * 3.4 + Math.atan2(vz, vx) * 2.0) * 0.09;
    logPos.setXYZ(i, vx * bump + bend, vy, vz * bump);
  }
  logMain.computeVertexNormals();
  logMain.rotateZ(Math.PI / 2);
  const logStub1 = new THREE.CylinderGeometry(0.055, 0.095, 0.78, 8);
  logStub1.rotateZ(0.82);
  logStub1.rotateY(0.55);
  logStub1.translate(0.7, 0.24, 0.16);
  const logStub2 = new THREE.CylinderGeometry(0.045, 0.08, 0.62, 8);
  logStub2.rotateZ(-0.95);
  logStub2.rotateY(-0.65);
  logStub2.translate(-0.85, 0.2, -0.14);
  const logGeo = safeMerge([logMain, logStub1, logStub2], true);
  [logMain, logStub1, logStub2].forEach((g) => g.dispose());

  const logInstances: PlacedInstance[] = [];
  for (let i = 0; i < 560 && logInstances.length < 340; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 32 + Math.sqrt(Math.random()) * 880;
    const lx = Math.cos(a) * dist;
    const lz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(lx - op.x, lz - op.z) < 12)) continue;
    if (isTrainingBayArea(lx, lz) || isTrainingRangeArea(lx, lz) || isHarbourArea(lx, lz)) continue;
    const ly = groundHeightAt(lx, lz);
    if (ly < WATER_LEVEL + 0.5 || ly > 19) continue;
    dummy.position.set(lx, ly + 0.14, lz);
    dummy.rotation.set((Math.random() - 0.5) * 0.08, Math.random() * Math.PI, (Math.random() - 0.5) * 0.06);
    dummy.scale.setScalar(0.78 + Math.random() * 0.55);
    dummy.updateMatrix();
    logInstances.push({ matrix: dummy.matrix.clone(), x: lx, z: lz });
  }
  const logChunks = createSpatialChunks(scene, logGeo, pineTrunkMat, logInstances, 14, {
    receiveShadow: true,
  });

  // Flared Forest Tree Stumps with radiating roots
  const stumpCore = new THREE.CylinderGeometry(0.32, 0.48, 0.62, 12);
  stumpCore.translate(0, 0.26, 0);
  const stumpParts: THREE.BufferGeometry[] = [stumpCore];
  for (let r = 0; r < 5; r++) {
    const ra = (r / 5) * Math.PI * 2 + r * 0.15;
    const root = new THREE.CylinderGeometry(0.06, 0.14, 0.72, 7);
    root.rotateZ(0.88);
    root.rotateY(ra);
    root.translate(Math.cos(ra) * 0.36, 0.1, Math.sin(ra) * 0.36);
    stumpParts.push(root);
  }
  const stumpGeo = safeMerge(stumpParts, true);
  stumpParts.forEach((g) => g.dispose());
  const stumpInstances: PlacedInstance[] = [];
  for (let i = 0; i < 420 && stumpInstances.length < 240; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 28 + Math.sqrt(Math.random()) * 860;
    const sx = Math.cos(a) * dist;
    const sz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(sx - op.x, sz - op.z) < 11)) continue;
    if (isTrainingBayArea(sx, sz) || isTrainingRangeArea(sx, sz) || isHarbourArea(sx, sz)) continue;
    if (distanceToTrail(sx, sz) < 3.0) continue;
    const sy = groundHeightAt(sx, sz);
    if (sy < WATER_LEVEL + 0.45 || sy > 20) continue;
    dummy.position.set(sx, sy - 0.06, sz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.75 + Math.random() * 0.65);
    dummy.updateMatrix();
    stumpInstances.push({ matrix: dummy.matrix.clone(), x: sx, z: sz });
  }
  const stumpChunks = createSpatialChunks(scene, stumpGeo, pineTrunkMat, stumpInstances, 14, {
    receiveShadow: true,
  });

  // Multi-Lobe Shrubs & Berry Bushes (Chunked!)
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
    color: 0xffffff,
    roughness: 0.84,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
  });
  applyWindSway(bushMat, 0.068, 0.82, 0.9);
  const bushInstances: PlacedInstance[] = [];
  const bushCount = 2000;
  for (let i = 0; i < bushCount * 2 && bushInstances.length < bushCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 22 + Math.sqrt(Math.random()) * 1400;
    const bx = Math.cos(a) * dist;
    const bz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(bx - op.x, bz - op.z) < 11)) continue;
    if (isTrainingBayArea(bx, bz) || isTrainingRangeArea(bx, bz) || isHarbourArea(bx, bz)) continue;
    if (distanceToTrail(bx, bz) < 3.4) continue;
    if (distanceToRiver(bx, bz) < riverHalfWidthAt(bx) + 1.0) continue;
    const by = groundHeightAt(bx, bz);
    if (by < WATER_LEVEL + 0.25 || by > 24) continue;
    const inSavannaB = Math.hypot((bx - SAVANNA_CENTER.x) * 0.88, (bz - SAVANNA_CENTER.z) * 0.94) < 320;
    const s = (0.7 + Math.random() * 1.02) * (inSavannaB ? 0.88 : 1.0);
    dummy.position.set(bx, by - 0.08, bz);
    dummy.rotation.set(0, Math.random() * 6.28, 0);
    dummy.scale.set(s * 1.2, s * 0.88, s * 1.2);
    dummy.updateMatrix();
    const tint = inSavannaB
      ? new THREE.Color().setHSL(0.15 + Math.random() * 0.05, 0.36, 0.30 + Math.random() * 0.08)
      : new THREE.Color().setHSL(0.24 + Math.random() * 0.07, 0.36, 0.26 + Math.random() * 0.09);
    bushInstances.push({ matrix: dummy.matrix.clone(), color: tint, x: bx, z: bz });
  }
  const bushChunks = createSpatialChunks(scene, bushHighGeo, bushMat, bushInstances, 16, {
    castShadow: false,
    receiveShadow: true,
    hasColor: true,
  });

  // 7b. Lush Forest Ferns (Chunked 16x16 for instant frustum & distance culling!)
  const fernGeo = buildFernClumpGeometry();
  const fernMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  applyWindSway(fernMat, 0.14, 0.88, 0.5);
  const fernInstances: PlacedInstance[] = [];
  const fernCount = 1900;
  for (let i = 0; i < fernCount * 2 && fernInstances.length < fernCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 20 + Math.sqrt(Math.random()) * 850;
    const fx = Math.cos(a) * dist;
    const fz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(fx - op.x, fz - op.z) < 9)) continue;
    if (isTrainingBayArea(fx, fz) || isTrainingRangeArea(fx, fz) || isHarbourArea(fx, fz)) continue;
    if (distanceToTrail(fx, fz) < 2.8) continue;
    const fy = groundHeightAt(fx, fz);
    if (fy < WATER_LEVEL + 0.3 || fy > 19) continue;
    const s = 0.75 + Math.random() * 0.85;
    dummy.position.set(fx, fy - 0.04, fz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    const tint = new THREE.Color().setHSL(0.25 + Math.random() * 0.05, 0.38, 0.32 + Math.random() * 0.09);
    fernInstances.push({ matrix: dummy.matrix.clone(), color: tint, x: fx, z: fz });
  }
  const fernChunks = createSpatialChunks(scene, fernGeo, fernMat, fernInstances, 16, {
    receiveShadow: true,
    hasColor: true,
  });

  // 8. Curved 5-Blade Grass Tufts & Wildflowers (Chunked 18x18 -> mobile-safe draw footprint!)
  const grassTuftGeo = buildCrossedGrassTuftGeometry();
  const grassTuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });
  applyWindSway(grassTuftMat, 0.24, 0.58, 0.45);

  // Sculpted multi-petal meadow wildflower blossom cluster (5 cupped petals + center crown)
  const petalParts: THREE.BufferGeometry[] = [];
  const blossomCenters: [number, number, number, number][] = [
    [0, 0.44, 0, 1.0],
    [0.14, 0.36, 0.1, 0.78],
  ];
  for (const [bx, by, bz, bs] of blossomCenters) {
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2;
      const petal = new THREE.SphereGeometry(0.052 * bs, 7, 5);
      petal.scale(0.8, 0.24, 1.38);
      petal.rotateX(-0.35);
      petal.rotateY(pa);
      petal.translate(bx + Math.sin(pa) * 0.055 * bs, by, bz + Math.cos(pa) * 0.055 * bs);
      petalParts.push(petal);
    }
    const core = new THREE.SphereGeometry(0.028 * bs, 7, 5);
    core.translate(bx, by + 0.015 * bs, bz);
    petalParts.push(core);
  }
  const wildGeo = safeMerge(petalParts, true);
  petalParts.forEach((g) => g.dispose());
  const wildMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
  applyWindSway(wildMat, 0.24, 0.55, 0);

  const grassInstances: PlacedInstance[] = [];
  const wildInstances: PlacedInstance[] = [];
  const grassCount = profile.isLowEnd ? 9500 : 15500;
  const wildCount = profile.isLowEnd ? 1000 : 1800;
  const flowerPalette = [0xf4df7c, 0xf5f2ea, 0xa286dc, 0xea8258, 0x7cb8e5];

  for (let i = 0; i < grassCount * 2 && grassInstances.length < grassCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 16 + Math.sqrt(Math.random()) * 1380;
    const gx = Math.cos(a) * dist;
    const gz = Math.sin(a) * dist;
    if (OUTPOST_LOCATIONS.some((op) => Math.hypot(gx - op.x, gz - op.z) < 7.5)) continue;
    if (isTrainingBayArea(gx, gz) || isTrainingRangeArea(gx, gz) || isHarbourArea(gx, gz)) continue;
    if (distanceToTrail(gx, gz) < 2.2) continue;
    if (distanceToRiver(gx, gz) < riverHalfWidthAt(gx) + 0.5) continue;
    const gy = groundHeightAt(gx, gz);
    if (gy < WATER_LEVEL + 0.18 || gy > 22) continue;

    const s = 0.78 + Math.random() * 1.02;
    dummy.position.set(gx, gy - 0.04, gz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    const mat4 = dummy.matrix.clone();
    const isPrairieGrass = Math.hypot(gx - 580, gz - 40) < 250;
    const isSavannaGrass = Math.hypot((gx - SAVANNA_CENTER.x) * 0.88, (gz - SAVANNA_CENTER.z) * 0.94) < 330;
    const isSwampGrass = Math.hypot((gx - SWAMP_CENTER.x) * 0.88, (gz - SWAMP_CENTER.z) * 0.92) < 320;
    const gColor = new THREE.Color().setHSL(
      isSavannaGrass
        ? 0.12 + Math.random() * 0.05
        : isPrairieGrass
        ? 0.15 + Math.random() * 0.06
        : isSwampGrass
        ? 0.27 + Math.random() * 0.05
        : 0.24 + Math.random() * 0.06,
      isSavannaGrass ? 0.42 : 0.35,
      isSavannaGrass ? 0.38 + Math.random() * 0.1 : 0.3 + Math.random() * 0.11
    );
    grassInstances.push({ matrix: mat4, color: gColor, x: gx, z: gz });

    if (grassInstances.length % 10 === 0 && wildInstances.length < wildCount && !isSavannaGrass) {
      const fColor = new THREE.Color(flowerPalette[wildInstances.length % flowerPalette.length]);
      wildInstances.push({ matrix: mat4, color: fColor, x: gx, z: gz });
    }
  }
  const grassChunks = createSpatialChunks(scene, grassTuftGeo, grassTuftMat, grassInstances, 18, {
    hasColor: true,
  });
  const wildChunks = createSpatialChunks(scene, wildGeo, wildMat, wildInstances, 18, {
    hasColor: true,
  });

  // 8b. Aquatic Life: Lilypads, Blooming Water Lilies & Shoreline Cattail Reeds
  const waterZones = [
    { cx: -58, cz: -58, r: 23 },
    { cx: 58, cz: 52, r: 21 },
    { cx: -48, cz: 44, r: 20 },
    { cx: -132, cz: -22, r: 21 },
    { cx: 995, cz: -52, r: 23 },
    { cx: 175, cz: -145, r: 80 },
    { cx: 25, cz: -315, r: 36 },
    { cx: 610, cz: -140, r: 34 },
    { cx: SAVANNA_OASIS_CENTER.x, cz: SAVANNA_OASIS_CENTER.z, r: 42 },
    { cx: ALPS_TARN_CENTER.x, cz: ALPS_TARN_CENTER.z, r: 38 },
    { cx: SWAMP_CENTER.x, cz: SWAMP_CENTER.z, r: 240 },
    { cx: SWAMP_CENTER.x - 110, cz: SWAMP_CENTER.z + 90, r: 130 },
    { cx: SWAMP_CENTER.x + 120, cz: SWAMP_CENTER.z - 60, r: 120 },
  ];

  // 8b-ii. Distant Fake Tree Silhouette Billboards (strictly invisible until real trees stop rendering!)
  const distantTreeCanvas = document.createElement('canvas');
  distantTreeCanvas.width = 512;
  distantTreeCanvas.height = 256;
  const dCtx = distantTreeCanvas.getContext('2d')!;
  dCtx.clearRect(0, 0, 512, 256);
  const dtRand = (() => {
    let seed = 9187;
    return () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
  })();
  const drawSoftConifer = (cx: number, h: number, w: number, darkCol: string, midCol: string, tipCol: string) => {
    // Tapered woody trunk base
    dCtx.fillStyle = '#261e17';
    dCtx.beginPath();
    dCtx.moveTo(cx - w * 0.05, 256);
    dCtx.lineTo(cx - w * 0.025, 256 - h * 0.42);
    dCtx.lineTo(cx + w * 0.025, 256 - h * 0.42);
    dCtx.lineTo(cx + w * 0.05, 256);
    dCtx.closePath();
    dCtx.fill();

    // Organic drooping layered spruce boughs with needle tufts
    const tiers = 9;
    for (let tier = 0; tier < tiers; tier++) {
      const t = tier / (tiers - 1);
      const yBase = 256 - h * (0.94 - t * 0.72);
      const span = w * (0.14 + Math.pow(t, 0.85) * 0.46);
      const drop = h * (0.095 + t * 0.045);

      dCtx.fillStyle = tier < 2 ? tipCol : tier < 5 ? midCol : darkCol;
      dCtx.beginPath();
      dCtx.moveTo(cx, yBase - drop * 0.6);
      const steps = 6;
      for (let sIdx = 1; sIdx <= steps; sIdx++) {
        const u = sIdx / steps;
        const px = cx - span * u;
        const py = yBase + drop * (0.35 + u * 0.65) + Math.sin(u * Math.PI * 3 + tier) * 5;
        dCtx.lineTo(px, py);
      }
      for (let sIdx = steps - 1; sIdx >= 0; sIdx--) {
        const u = sIdx / steps;
        const px = cx - span * u;
        const py = yBase + drop * (0.18 + u * 0.42) + (dtRand() - 0.5) * 6;
        dCtx.lineTo(px, py + 8);
      }
      for (let sIdx = 1; sIdx <= steps; sIdx++) {
        const u = sIdx / steps;
        const px = cx + span * u;
        const py = yBase + drop * (0.18 + u * 0.42) + (dtRand() - 0.5) * 6;
        dCtx.lineTo(px, py + 8);
      }
      for (let sIdx = steps; sIdx >= 1; sIdx--) {
        const u = sIdx / steps;
        const px = cx + span * u;
        const py = yBase + drop * (0.35 + u * 0.65) + Math.sin(u * Math.PI * 3 + tier + 1.2) * 5;
        dCtx.lineTo(px, py);
      }
      dCtx.closePath();
      dCtx.fill();

      // Subtle sunlit crown frond flecks on upper side
      dCtx.fillStyle = tipCol;
      for (let f = 0; f < 5; f++) {
        const fx = cx + (dtRand() - 0.5) * span * 1.4;
        const fy = yBase + (dtRand() - 0.2) * drop * 0.7;
        dCtx.beginPath();
        dCtx.ellipse(fx, fy, 4 + dtRand() * 6, 2.5 + dtRand() * 3.5, (dtRand() - 0.5) * 0.6, 0, Math.PI * 2);
        dCtx.fill();
      }
    }
  };
  drawSoftConifer(76, 178, 108, '#1a2f22', '#233d2c', '#32523a');
  drawSoftConifer(182, 232, 134, '#16291e', '#1f3728', '#2d4b36');
  drawSoftConifer(298, 204, 122, '#1c3325', '#274330', '#37583f');
  drawSoftConifer(416, 166, 98, '#182c20', '#223a2a', '#304e38');

  const distantTreeTex = new THREE.CanvasTexture(distantTreeCanvas);
  distantTreeTex.colorSpace = THREE.SRGBColorSpace;
  distantTreeTex.anisotropy = 2;

  const dtPlaneA = new THREE.PlaneGeometry(36, 24);
  dtPlaneA.translate(0, 11.4, 0);
  const dtPlaneB = new THREE.PlaneGeometry(36, 24);
  dtPlaneB.rotateY(Math.PI * 0.5);
  dtPlaneB.translate(0, 11.4, 0);
  const distantTreeGeo = mergeGeometries([dtPlaneA, dtPlaneB], false)!;
  dtPlaneA.dispose();
  dtPlaneB.dispose();

  const realTreeChunkRadius = (WORLD_SIZE / 14) * 0.75 + 8;
  const dtChunkMaxUniform = { value: activeDrawDistance + 38 + realTreeChunkRadius };
  const dtMinDistUniform = { value: activeDrawDistance + 38 };
  const dtWorldSizeUniform = { value: WORLD_SIZE };
  const dtHalfWorldUniform = { value: HALF_WORLD };

  const distantTreeMat = new THREE.MeshBasicMaterial({
    map: distantTreeTex,
    transparent: true,
    alphaTest: 0.24,
    side: THREE.DoubleSide,
    color: 0xd0ded6,
    depthWrite: true,
    fog: true,
  });
  distantTreeMat.onBeforeCompile = (shader) => {
    shader.uniforms.uPlayerPos = camPosUniform;
    shader.uniforms.uRealTreeChunkMax = dtChunkMaxUniform;
    shader.uniforms.uMinBillboardDist = dtMinDistUniform;
    shader.uniforms.uWorldSize = dtWorldSizeUniform;
    shader.uniforms.uHalfWorld = dtHalfWorldUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uPlayerPos;
        uniform float uRealTreeChunkMax;
        uniform float uMinBillboardDist;
        uniform float uWorldSize;
        uniform float uHalfWorld;
        varying float vFakeTreeFade;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 dtInstPos = vec3(0.0);
        #ifdef USE_INSTANCING
          dtInstPos = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        float dtCell = uWorldSize / 14.0;
        vec2 dtIdx = clamp(floor((dtInstPos.xz + uHalfWorld) / dtCell), 0.0, 13.0);
        vec2 dtChunkCenter = -uHalfWorld + (dtIdx + 0.5) * dtCell;
        float dtChunkDist = length(dtChunkCenter - uPlayerPos.xz);
        float dtDirectDist = length(dtInstPos.xz - uPlayerPos.xz);
        // Strictly hidden while real trees in this spatial chunk are rendering!
        float dtOutsideChunk = step(uRealTreeChunkMax, dtChunkDist);
        float dtDirectFade = smoothstep(uMinBillboardDist, uMinBillboardDist + 46.0, dtDirectDist);
        vFakeTreeFade = dtOutsideChunk * dtDirectFade;
        transformed *= step(0.005, vFakeTreeFade);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vFakeTreeFade;`
      )
      .replace(
        '#include <map_fragment>',
        `if (vFakeTreeFade <= 0.02) discard;
        #include <map_fragment>
        diffuseColor.a *= vFakeTreeFade;`
      );
  };
  distantTreeMat.customProgramCacheKey = () => 'distant_fake_trees_chunk_v2';

  const distantTreeCount = profile.isLowEnd ? 460 : 880;
  const distantTreeInst = new THREE.InstancedMesh(distantTreeGeo, distantTreeMat, distantTreeCount);
  distantTreeInst.frustumCulled = false;
  const dtTint = new THREE.Color();
  let dtPlaced = 0;
  for (let i = 0; i < 4200 && dtPlaced < distantTreeCount; i++) {
    const dx = (Math.random() * 2 - 1) * (HALF_WORLD - 95);
    const dz = (Math.random() * 2 - 1) * (HALF_WORLD - 95);
    if (isTrainingBayArea(dx, dz)) continue;
    // Skip open savanna, deep swamp bayou, and high snowy peaks (conifer billboards match forested biome!)
    if (Math.hypot((dx - SAVANNA_CENTER.x) * 0.88, (dz - SAVANNA_CENTER.z) * 0.94) < 330) continue;
    if (Math.hypot((dx - SWAMP_CENTER.x) * 0.88, (dz - SWAMP_CENTER.z) * 0.92) < 320) continue;
    if (Math.hypot((dx - HIGH_ALPS_CENTER.x) * 0.9, (dz - HIGH_ALPS_CENTER.z) * 0.95) < 250) continue;
    const dy = groundHeightAt(dx, dz);
    if (dy < WATER_LEVEL + 0.9 || dy > 42) continue;
    const sc = 0.78 + Math.random() * 0.68;
    dummy.position.set(dx, dy - 1.1, dz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(sc * (0.9 + Math.random() * 0.28), sc, sc * (0.9 + Math.random() * 0.28));
    dummy.updateMatrix();
    distantTreeInst.setMatrixAt(dtPlaced, dummy.matrix);
    const shade = 0.84 + Math.random() * 0.26;
    dtTint.setRGB(shade * 0.94, shade * 1.0, shade * 0.95);
    distantTreeInst.setColorAt(dtPlaced, dtTint);
    dtPlaced++;
  }
  distantTreeInst.count = dtPlaced;
  distantTreeInst.instanceMatrix.needsUpdate = true;
  if (distantTreeInst.instanceColor) distantTreeInst.instanceColor.needsUpdate = true;
  distantTreeInst.computeBoundingSphere();
  scene.add(distantTreeInst);

  const padGeo = new THREE.PlaneGeometry(0.68, 0.68);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({
    map: textures.lilypad,
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.62,
  });
  const padInst = new THREE.InstancedMesh(padGeo, padMat, 260);
  const lilyPetalParts: THREE.BufferGeometry[] = [];
  for (let ring = 0; ring < 2; ring++) {
    const cnt = ring === 0 ? 7 : 5;
    const tilt = ring === 0 ? -0.35 : -0.78;
    const rad = ring === 0 ? 0.085 : 0.048;
    for (let p = 0; p < cnt; p++) {
      const pa = (p / cnt) * Math.PI * 2 + ring * 0.42;
      const pet = new THREE.SphereGeometry(0.055 - ring * 0.012, 7, 5);
      pet.scale(0.62, 0.22, 1.48);
      pet.rotateX(tilt);
      pet.rotateY(pa);
      pet.translate(Math.sin(pa) * rad, 0.02 + ring * 0.022, Math.cos(pa) * rad);
      lilyPetalParts.push(pet);
    }
  }
  const flowerGeo = safeMerge(lilyPetalParts, true);
  lilyPetalParts.forEach((g) => g.dispose());
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xfad7e4, roughness: 0.38, flatShading: false });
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

  // Smooth Cattail Reeds
  const reedStalkGeo = new THREE.CylinderGeometry(0.02, 0.032, 1.58, 9);
  reedStalkGeo.translate(0, 0.79, 0);
  const reedStalkMat = new THREE.MeshStandardMaterial({ color: 0x48692e, roughness: 0.82, flatShading: false });
  applyWindSway(reedStalkMat, 0.16);
  const cattailHeadGeo = new THREE.CapsuleGeometry(0.044, 0.18, 6, 10);
  cattailHeadGeo.translate(0, 1.32, 0);
  const cattailHeadMat = new THREE.MeshStandardMaterial({ color: 0x56321d, roughness: 0.9, flatShading: false });
  applyWindSway(cattailHeadMat, 0.16);

  const reedCount = 640;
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

  // Duckweed floating mats (bright lime/olive micro-leaf clusters across ponds, marsh & Duck Island Bay)
  const duckweedParts: THREE.BufferGeometry[] = [];
  for (let d = 0; d < 7; d++) {
    const ang = (d / 7) * Math.PI * 2 + (d % 2) * 0.3;
    const rad = d === 0 ? 0 : 0.18 + (d % 3) * 0.11;
    const rDisc = d === 0 ? 0.22 : 0.1 + (d % 2) * 0.045;
    const disc = new THREE.CircleGeometry(rDisc, 7);
    disc.rotateX(-Math.PI / 2);
    disc.translate(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    duckweedParts.push(disc);
  }
  const duckweedGeo = safeMerge(duckweedParts, true);
  duckweedParts.forEach((g) => g.dispose());
  const duckweedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  const duckweedCount = profile.isLowEnd ? 260 : 520;
  const duckweedInst = new THREE.InstancedMesh(duckweedGeo, duckweedMat, duckweedCount);
  let dwPlaced = 0;
  const dwColor = new THREE.Color();
  for (let i = 0; i < 1800 && dwPlaced < duckweedCount; i++) {
    const wz = waterZones[i % waterZones.length];
    const ang = Math.random() * Math.PI * 2;
    const rad = (0.38 + Math.random() * 0.62) * wz.r;
    const dx = wz.cx + Math.cos(ang) * rad;
    const dz = wz.cz + Math.sin(ang) * rad;
    const dy = groundHeightAt(dx, dz);
    if (dy >= WATER_LEVEL - 0.12) continue;
    const sc = 0.55 + Math.random() * 1.15;
    dummy.position.set(dx, WATER_LEVEL + 0.022, dz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(sc, 1, sc * (0.75 + Math.random() * 0.5));
    dummy.updateMatrix();
    duckweedInst.setMatrixAt(dwPlaced, dummy.matrix);
    dwColor.setHSL(0.24 + Math.random() * 0.06, 0.48 + Math.random() * 0.18, 0.36 + Math.random() * 0.16);
    duckweedInst.setColorAt(dwPlaced, dwColor);
    dwPlaced++;
  }
  duckweedInst.count = dwPlaced;
  duckweedInst.instanceMatrix.needsUpdate = true;
  if (duckweedInst.instanceColor) duckweedInst.instanceColor.needsUpdate = true;
  duckweedInst.computeBoundingSphere();
  scene.add(duckweedInst);

  // Submerged pondweed / kelp ribbons gently swaying beneath the waterline (visible from shore & underwater!)
  const kelpGeo = new THREE.PlaneGeometry(0.16, 1.05, 1, 5);
  kelpGeo.translate(0, 0.525, 0);
  const kPos = kelpGeo.attributes.position as THREE.BufferAttribute;
  for (let vi = 0; vi < kPos.count; vi++) {
    const ky = kPos.getY(vi);
    kPos.setX(vi, kPos.getX(vi) * (1 - ky * 0.52));
    kPos.setZ(vi, Math.sin(ky * 4.5) * 0.05);
  }
  kelpGeo.computeVertexNormals();
  const kelpMat = new THREE.MeshStandardMaterial({
    color: 0x3b6e3a,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  applyWindSway(kelpMat, 0.24);
  const kelpCount = profile.isLowEnd ? 180 : 380;
  const kelpInst = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpCount);
  let kPlaced = 0;
  for (let i = 0; i < 1600 && kPlaced < kelpCount; i++) {
    const wz = waterZones[i % waterZones.length];
    const ang = Math.random() * Math.PI * 2;
    const rad = (0.18 + Math.random() * 0.78) * wz.r;
    const kx = wz.cx + Math.cos(ang) * rad;
    const kz = wz.cz + Math.sin(ang) * rad;
    const ky = groundHeightAt(kx, kz);
    if (ky > WATER_LEVEL - 0.55 || ky < WATER_LEVEL - 4.6) continue;
    const hScale = Math.min(2.1, Math.max(0.55, (WATER_LEVEL - ky - 0.2) * 0.9));
    dummy.position.set(kx, ky - 0.04, kz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.14);
    dummy.scale.set(0.85 + Math.random() * 0.65, hScale, 1);
    dummy.updateMatrix();
    kelpInst.setMatrixAt(kPlaced++, dummy.matrix);
  }
  kelpInst.count = kPlaced;
  kelpInst.instanceMatrix.needsUpdate = true;
  kelpInst.computeBoundingSphere();
  scene.add(kelpInst);

  // Shoreline sedge tufts ringing ponds & Duck Island Bay banks
  const sedgeParts: THREE.BufferGeometry[] = [];
  for (let sb = 0; sb < 5; sb++) {
    const sa = (sb / 5) * Math.PI * 2;
    const blade = new THREE.ConeGeometry(0.036, 0.68, 4);
    blade.translate(0, 0.34, 0);
    blade.rotateZ(0.28 + (sb % 2) * 0.14);
    blade.rotateY(sa);
    sedgeParts.push(blade);
  }
  const sedgeGeo = safeMerge(sedgeParts, true);
  sedgeParts.forEach((g) => g.dispose());
  const sedgeMat = new THREE.MeshStandardMaterial({ color: 0x62803a, roughness: 0.85 });
  applyWindSway(sedgeMat, 0.12);
  const sedgeCount = profile.isLowEnd ? 180 : 360;
  const sedgeInst = new THREE.InstancedMesh(sedgeGeo, sedgeMat, sedgeCount);
  let sPlaced = 0;
  for (let i = 0; i < 1600 && sPlaced < sedgeCount; i++) {
    const wz = i % 4 === 0 ? { cx: 168, cz: -142, r: 21 } : waterZones[i % waterZones.length];
    const ang = Math.random() * Math.PI * 2;
    const rad = wz === waterZones[i % waterZones.length] ? (0.78 + Math.random() * 0.32) * wz.r : 11 + Math.random() * 9;
    const sx = wz.cx + Math.cos(ang) * rad;
    const sz = wz.cz + Math.sin(ang) * rad;
    const sy = groundHeightAt(sx, sz);
    if (sy < WATER_LEVEL - 0.18 || sy > WATER_LEVEL + 0.65) continue;
    const sc = 0.72 + Math.random() * 0.65;
    dummy.position.set(sx, sy - 0.04, sz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    sedgeInst.setMatrixAt(sPlaced++, dummy.matrix);
  }
  sedgeInst.count = sPlaced;
  sedgeInst.instanceMatrix.needsUpdate = true;
  sedgeInst.computeBoundingSphere();
  scene.add(sedgeInst);

  // 8c. Rustic Wilderness Landmarks
  const landmarks = new THREE.Group();
  const weatheredWoodMat = new THREE.MeshStandardMaterial({ map: textures.woodPlank, color: 0x7d5d3f, roughness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2e30, roughness: 0.5, metalness: 0.65 });
  const lanternGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc66b });

  // Heron Lake Pier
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

  // Duck Island Bay Timber Duck Blind & Floating Wooden Mallard Decoys (168, -142)
  const duckIslandY = groundHeightAt(168, -142);
  const duckBlind = new THREE.Group();
  duckBlind.position.set(168, duckIslandY, -142);
  const blindDeck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.2, 3.6), weatheredWoodMat);
  blindDeck.position.y = 0.28;
  blindDeck.receiveShadow = true;
  duckBlind.add(blindDeck);
  for (const bx of [-2.0, 2.0]) {
    for (const bz of [-1.6, 1.6]) {
      const bp = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.45, 7), pineTrunkMat);
      bp.position.set(bx, 0.72, bz);
      duckBlind.add(bp);
    }
  }
  const blindBrushMat = new THREE.MeshStandardMaterial({ color: 0x6c653d, roughness: 0.94 });
  const frontSkirt = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.05, 0.24), blindBrushMat);
  frontSkirt.position.set(0, 0.84, -1.65);
  const leftSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.0, 3.4), blindBrushMat);
  leftSkirt.position.set(-2.05, 0.8, 0);
  const rightSkirt = leftSkirt.clone();
  rightSkirt.position.x = 2.05;
  const blindBench = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.5), weatheredWoodMat);
  blindBench.position.set(0, 0.72, 1.1);
  duckBlind.add(frontSkirt, leftSkirt, rightSkirt, blindBench);
  // Mooring post on west side facing Heron Lake pier
  const moorPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.1, 8), pineTrunkMat);
  moorPost.position.set(-14.5, WATER_LEVEL - duckIslandY + 0.65, 3.2);
  duckBlind.add(moorPost);
  landmarks.add(duckBlind);

  // Floating Wooden Mallard Decoys gently bobbing off Duck Island Bay
  const decoyGroup: THREE.Group[] = [];
  const decoyBodyGeo = new THREE.SphereGeometry(0.22, 10, 8);
  decoyBodyGeo.scale(0.88, 0.55, 1.6);
  const decoyHeadGeo = new THREE.SphereGeometry(0.1, 8, 7);
  const decoyBodyMat = new THREE.MeshStandardMaterial({ color: 0x6f5b49, roughness: 0.55 });
  const decoyDrakeMat = new THREE.MeshStandardMaterial({ color: 0x1e5c40, roughness: 0.42 });
  const decoyBillMat = new THREE.MeshStandardMaterial({ color: 0xd9a62a, roughness: 0.45 });
  const decoySpots = [
    { x: 146, z: -135, ry: 0.8 },
    { x: 149, z: -129, ry: 1.4 },
    { x: 153, z: -162, ry: -0.6 },
    { x: 158, z: -166, ry: -1.1 },
    { x: 184, z: -158, ry: 2.3 },
    { x: 188, z: -150, ry: 2.0 },
    { x: 183, z: -122, ry: -2.4 },
  ];
  decoySpots.forEach((ds) => {
    const dc = new THREE.Group();
    dc.position.set(ds.x, WATER_LEVEL + 0.03, ds.z);
    dc.rotation.y = ds.ry;
    const body = new THREE.Mesh(decoyBodyGeo, decoyBodyMat);
    const head = new THREE.Mesh(decoyHeadGeo, decoyDrakeMat);
    head.position.set(0, 0.14, 0.24);
    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.12), decoyBillMat);
    bill.position.set(0, 0.12, 0.34);
    dc.add(body, head, bill);
    landmarks.add(dc);
    decoyGroup.push(dc);
  });

  // Meadow Watchtower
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
  // Angled Watchtower Timber Ladder
  const ladderGroup = new THREE.Group();
  ladderGroup.position.set(0, 0, 1.55);
  ladderGroup.rotation.x = -0.14;
  for (const lx of [-0.26, 0.26]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.45, 0.08), pineTrunkMat);
    rail.position.set(lx, 2.2, 0);
    ladderGroup.add(rail);
  }
  for (let r = 0; r < 11; r++) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.56, 6), weatheredWoodMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(0, 0.38 + r * 0.37, 0);
    ladderGroup.add(rung);
  }
  tower.add(platform, blindWall, towerRoof, ladderGroup);
  landmarks.add(tower);

  // Trail Signposts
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

  // Outdoor Yard Campfire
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

  // Distant dock pier relies on emissive lantern fixtures to save per-pixel forward PointLight cost

  // Regional Quick-Travel Timber Outpost Cabins (shared geometries & materials for crisp silhouette + high FPS)
  const outpostColliders: LodgeBoxCollider[] = [];
  const outpostInteractTargets: LodgeInteractTarget[] = [];
  const outpostFloors: { minX: number; maxX: number; minZ: number; maxZ: number; y: number }[] = [];
  const roofDarkMat = new THREE.MeshStandardMaterial({ color: 0x26211c, roughness: 0.9 });
  const cabinWallMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0x735238,
    roughness: 0.88,
  });
  const trimWoodMat = new THREE.MeshStandardMaterial({ color: 0x453121, roughness: 0.84 });
  const brassAccentMat = new THREE.MeshStandardMaterial({ color: 0xc29842, roughness: 0.35, metalness: 0.78 });
  const windowWarmMat = new THREE.MeshStandardMaterial({
    color: 0xffd28c,
    emissive: 0xffa73d,
    emissiveIntensity: 0.52,
    roughness: 0.25,
  });
  const fabricMat = new THREE.MeshStandardMaterial({ color: 0x2a4530, roughness: 0.9 });
  const blanketMat = new THREE.MeshStandardMaterial({ color: 0x6b3226, roughness: 0.92 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd2, roughness: 0.88 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x3a4a31, roughness: 0.82 });
  const gunSteelMat = new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.4, metalness: 0.8 });

  const cabinGableShape = new THREE.Shape();
  cabinGableShape.moveTo(-3.45, 0);
  cabinGableShape.lineTo(3.45, 0);
  cabinGableShape.lineTo(0, 1.55);
  cabinGableShape.closePath();

  const opPlinthGeo = new THREE.BoxGeometry(7.55, 0.72, 6.25);
  const opDeckGeo = new THREE.BoxGeometry(7.4, 0.28, 6.0);
  const opStep1Geo = new THREE.BoxGeometry(2.6, 0.16, 0.42);
  const opStep2Geo = new THREE.BoxGeometry(2.6, 0.14, 0.42);
  const opPostGeo = new THREE.CylinderGeometry(0.15, 0.17, 3.05, 8);
  const opPorchRailGeo = new THREE.BoxGeometry(2.05, 0.08, 0.09);
  const opBalusterGeo = new THREE.BoxGeometry(0.06, 0.82, 0.06);
  const opBackWallGeo = new THREE.BoxGeometry(6.8, 2.95, 0.28);
  const opSideWallGeo = new THREE.BoxGeometry(0.28, 2.95, 4.95);
  const opFrontWingGeo = new THREE.BoxGeometry(2.1, 2.95, 0.26);
  const opDoorLintelGeo = new THREE.BoxGeometry(2.8, 0.56, 0.28);
  const opDoorJambGeo = new THREE.BoxGeometry(0.14, 2.45, 0.34);
  const opWindowGlassGeo = new THREE.BoxGeometry(0.08, 0.95, 1.25);
  const opWindowFrameHGeo = new THREE.BoxGeometry(0.16, 0.09, 1.38);
  const opWindowFrameVGeo = new THREE.BoxGeometry(0.16, 1.08, 0.08);
  const opGableGeo = new THREE.ExtrudeGeometry(cabinGableShape, { depth: 0.24, bevelEnabled: false });
  const opRoofSlopeGeo = new THREE.BoxGeometry(4.25, 0.2, 6.9);
  const opRidgeCapGeo = new THREE.BoxGeometry(0.32, 0.2, 7.05);
  const opChimneyGeo = new THREE.CylinderGeometry(0.17, 0.2, 1.65, 8);
  const opChimneyCapGeo = new THREE.ConeGeometry(0.32, 0.2, 8);
  const opSignBoardGeo = new THREE.BoxGeometry(1.9, 0.42, 0.08);
  const opCounterGeo = new THREE.BoxGeometry(2.45, 0.98, 0.92);
  const opCounterTopGeo = new THREE.BoxGeometry(2.6, 0.09, 1.04);
  const opLanternGeo = new THREE.OctahedronGeometry(0.13, 0);
  const opLanternCapGeo = new THREE.ConeGeometry(0.2, 0.15, 6);
  const opAmmoBoxGeo = new THREE.BoxGeometry(0.42, 0.24, 0.26);
  const opRackBackGeo = new THREE.BoxGeometry(1.15, 1.28, 0.08);
  const opGunStockGeo = new THREE.BoxGeometry(0.08, 0.48, 0.12);
  const opGunBarrelGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.62, 6);
  const opBunkFrameGeo = new THREE.BoxGeometry(2.18, 0.42, 1.12);
  const opBunkHeadGeo = new THREE.BoxGeometry(0.1, 0.96, 1.14);
  const opPadGeo = new THREE.BoxGeometry(2.0, 0.16, 0.98);
  const opBlanketGeo = new THREE.BoxGeometry(0.88, 0.18, 1.02);
  const opPillowGeo = new THREE.BoxGeometry(0.36, 0.12, 0.62);

  OUTPOST_LOCATIONS.forEach((op) => {
    if (op.id === 'outpost_lodge') return;
    const gy = groundHeightAt(op.x, op.z);
    const cabin = new THREE.Group();
    cabin.position.set(op.x, gy, op.z);

    // Stone plinth + timber floor + two-step entryway stairs
    const plinth = new THREE.Mesh(opPlinthGeo, rockMat);
    plinth.position.set(0, -0.36, 0.15);
    plinth.receiveShadow = true;
    const deckMesh = new THREE.Mesh(opDeckGeo, weatheredWoodMat);
    deckMesh.position.set(0, 0.14, 0.15);
    deckMesh.receiveShadow = true;
    const stepTop = new THREE.Mesh(opStep1Geo, weatheredWoodMat);
    stepTop.position.set(0, 0.07, 3.24);
    stepTop.receiveShadow = true;
    const stepBot = new THREE.Mesh(opStep2Geo, weatheredWoodMat);
    stepBot.position.set(0, -0.06, 3.62);
    stepBot.receiveShadow = true;
    cabin.add(plinth, deckMesh, stepTop, stepBot);

    outpostFloors.push({
      minX: op.x - 3.7,
      maxX: op.x + 3.7,
      minZ: op.z - 2.85,
      maxZ: op.z + 3.15,
      y: gy + 0.28,
    });

    // Corner & porch columns + front porch balustrades
    for (const px of [-3.3, 3.3]) {
      for (const pz of [-2.45, 2.45, 3.02]) {
        const post = new THREE.Mesh(opPostGeo, trimWoodMat);
        post.position.set(px, 1.65, pz);
        post.castShadow = !isSoftwareGl;
        cabin.add(post);
      }
      outpostColliders.push({
        minX: op.x + px - 0.22,
        maxX: op.x + px + 0.22,
        minZ: op.z + 2.75,
        maxZ: op.z + 3.2,
      });
    }
    for (const side of [-1, 1]) {
      const topRail = new THREE.Mesh(opPorchRailGeo, trimWoodMat);
      topRail.position.set(side * 2.28, 1.05, 3.0);
      const botRail = new THREE.Mesh(opPorchRailGeo, trimWoodMat);
      botRail.position.set(side * 2.28, 0.36, 3.0);
      cabin.add(topRail, botRail);
      for (let b = 0; b < 4; b++) {
        const bal = new THREE.Mesh(opBalusterGeo, weatheredWoodMat);
        bal.position.set(side * (1.42 + b * 0.56), 0.7, 3.0);
        cabin.add(bal);
      }
    }

    // Back wall, side walls, front doorway wings & lintel
    const backWall = new THREE.Mesh(opBackWallGeo, cabinWallMat);
    backWall.position.set(0, 1.72, -2.45);
    backWall.castShadow = !isSoftwareGl;
    backWall.receiveShadow = true;
    cabin.add(backWall);
    outpostColliders.push({
      minX: op.x - 3.45,
      maxX: op.x + 3.45,
      minZ: op.z - 2.65,
      maxZ: op.z - 2.25,
    });

    for (const sx of [-3.32, 3.32]) {
      const sideWall = new THREE.Mesh(opSideWallGeo, cabinWallMat);
      sideWall.position.set(sx, 1.72, 0);
      sideWall.castShadow = !isSoftwareGl;
      sideWall.receiveShadow = true;
      cabin.add(sideWall);

      // Framed mullioned side window
      const winGlass = new THREE.Mesh(opWindowGlassGeo, windowWarmMat);
      winGlass.position.set(sx + (sx > 0 ? 0.12 : -0.12), 1.82, -0.1);
      const sill = new THREE.Mesh(opWindowFrameHGeo, trimWoodMat);
      sill.position.set(sx + (sx > 0 ? 0.13 : -0.13), 1.32, -0.1);
      const headBeam = new THREE.Mesh(opWindowFrameHGeo, trimWoodMat);
      headBeam.position.set(sx + (sx > 0 ? 0.13 : -0.13), 2.32, -0.1);
      const mullionV = new THREE.Mesh(opWindowFrameVGeo, trimWoodMat);
      mullionV.position.set(sx + (sx > 0 ? 0.15 : -0.15), 1.82, -0.1);
      cabin.add(winGlass, sill, headBeam, mullionV);

      outpostColliders.push({
        minX: op.x + sx - 0.22,
        maxX: op.x + sx + 0.22,
        minZ: op.z - 2.5,
        maxZ: op.z + 2.55,
      });
    }

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(opFrontWingGeo, cabinWallMat);
      wing.position.set(side * 2.28, 1.72, 2.42);
      wing.castShadow = !isSoftwareGl;
      cabin.add(wing);
      const jamb = new THREE.Mesh(opDoorJambGeo, trimWoodMat);
      jamb.position.set(side * 1.24, 1.5, 2.42);
      cabin.add(jamb);
      outpostColliders.push({
        minX: op.x + (side < 0 ? -3.38 : 1.26),
        maxX: op.x + (side < 0 ? -1.26 : 3.38),
        minZ: op.z + 2.25,
        maxZ: op.z + 2.6,
      });
    }
    const lintel = new THREE.Mesh(opDoorLintelGeo, trimWoodMat);
    lintel.position.set(0, 2.94, 2.42);
    const signBoard = new THREE.Mesh(opSignBoardGeo, weatheredWoodMat);
    signBoard.position.set(0, 2.94, 2.6);
    cabin.add(lintel, signBoard);

    // Pitched twin-slope gable roof + triangular end gables + chimney
    const gableF = new THREE.Mesh(opGableGeo, cabinWallMat);
    gableF.position.set(0, 3.16, 2.32);
    const gableB = new THREE.Mesh(opGableGeo, cabinWallMat);
    gableB.position.set(0, 3.16, -2.56);
    const slopeL = new THREE.Mesh(opRoofSlopeGeo, roofDarkMat);
    slopeL.position.set(-1.92, 3.92, 0.22);
    slopeL.rotation.z = 0.44;
    slopeL.castShadow = !isSoftwareGl;
    const slopeR = new THREE.Mesh(opRoofSlopeGeo, roofDarkMat);
    slopeR.position.set(1.92, 3.92, 0.22);
    slopeR.rotation.z = -0.44;
    slopeR.castShadow = !isSoftwareGl;
    const ridgeCap = new THREE.Mesh(opRidgeCapGeo, trimWoodMat);
    ridgeCap.position.set(0, 4.74, 0.22);
    const chimney = new THREE.Mesh(opChimneyGeo, ironMat);
    chimney.position.set(-2.05, 4.35, -1.65);
    const chimneyCap = new THREE.Mesh(opChimneyCapGeo, ironMat);
    chimneyCap.position.set(-2.05, 5.26, -1.65);
    cabin.add(gableF, gableB, slopeL, slopeR, ridgeCap, chimney, chimneyCap);

    // Porch hanging lantern + interior glowing light
    const porchBulb = new THREE.Mesh(opLanternGeo, lanternGlowMat);
    porchBulb.position.set(1.05, 2.66, 2.96);
    const porchCap = new THREE.Mesh(opLanternCapGeo, ironMat);
    porchCap.position.set(1.05, 2.79, 2.96);
    cabin.add(porchBulb, porchCap);

    // Detailed Outfitter Counter + Ammo Crates + Mini Wall Gun Rack
    const counter = new THREE.Mesh(opCounterGeo, weatheredWoodMat);
    counter.position.set(-1.6, 0.77, -0.82);
    counter.castShadow = !isSoftwareGl;
    const counterTop = new THREE.Mesh(opCounterTopGeo, trimWoodMat);
    counterTop.position.set(-1.6, 1.3, -0.82);
    const counterL = new THREE.Mesh(opLanternGeo, lanternGlowMat);
    counterL.position.set(-2.45, 1.48, -0.82);
    const counterLCap = new THREE.Mesh(opLanternCapGeo, brassAccentMat);
    counterLCap.position.set(-2.45, 1.61, -0.82);
    const ammo1 = new THREE.Mesh(opAmmoBoxGeo, crateMat);
    ammo1.position.set(-1.15, 1.46, -0.78);
    ammo1.rotation.y = 0.22;
    const ammo2 = new THREE.Mesh(opAmmoBoxGeo, brassAccentMat);
    ammo2.position.set(-1.72, 1.46, -0.84);
    ammo2.rotation.y = -0.15;
    const rackBack = new THREE.Mesh(opRackBackGeo, trimWoodMat);
    rackBack.position.set(-1.6, 1.68, -2.28);
    cabin.add(counter, counterTop, counterL, counterLCap, ammo1, ammo2, rackBack);
    for (const gx of [-1.92, -1.28]) {
      const gStock = new THREE.Mesh(opGunStockGeo, weatheredWoodMat);
      gStock.position.set(gx, 1.44, -2.2);
      const gBarrel = new THREE.Mesh(opGunBarrelGeo, gunSteelMat);
      gBarrel.position.set(gx, 1.88, -2.2);
      cabin.add(gStock, gBarrel);
    }

    outpostColliders.push({
      minX: op.x - 2.9,
      maxX: op.x - 0.3,
      minZ: op.z - 1.34,
      maxZ: op.z - 0.3,
    });

    // Timber Bunk + Wool Pad + Blanket + Pillow
    const cot = new THREE.Mesh(opBunkFrameGeo, trimWoodMat);
    cot.position.set(1.75, 0.49, -1.25);
    const cotHead = new THREE.Mesh(opBunkHeadGeo, trimWoodMat);
    cotHead.position.set(2.8, 0.76, -1.25);
    const pad = new THREE.Mesh(opPadGeo, fabricMat);
    pad.position.set(1.75, 0.78, -1.25);
    const blanket = new THREE.Mesh(opBlanketGeo, blanketMat);
    blanket.position.set(1.22, 0.8, -1.25);
    const pillow = new THREE.Mesh(opPillowGeo, pillowMat);
    pillow.position.set(2.5, 0.91, -1.25);
    cabin.add(cot, cotHead, pad, blanket, pillow);
    outpostColliders.push({
      minX: op.x + 0.6,
      maxX: op.x + 2.9,
      minZ: op.z - 1.85,
      maxZ: op.z - 0.65,
    });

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

  // 8d. High-Altitude Ambient Birds (calm slow soar, surges if spooked by gunshot) + Smoke Plumes + Pond Insects
  const birdGeo = buildLowPolyBirdGeometry();
  const birdMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const birdCount = 34;
  const birdInst = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
  birdInst.frustumCulled = false;
  const birdFlocks = [
    { cx: 175, cz: -145, y: 74, r: 75 },
    { cx: -195, cz: -125, y: 80, r: 80 },
    { cx: 25, cz: 25, y: 84, r: 85 },
    { cx: 580, cz: 40, y: 86, r: 105 },
    { cx: -540, cz: 520, y: 92, r: 110 },
    { cx: 610, cz: -140, y: 78, r: 90 },
    { cx: -320, cz: -380, y: 88, r: 95 },
  ];
  const birdStates = Array.from({ length: birdCount }, (_, i) => {
    const fl = birdFlocks[i % birdFlocks.length];
    return {
      cx: fl.cx + (Math.random() - 0.5) * 22,
      cz: fl.cz + (Math.random() - 0.5) * 22,
      y: fl.y + (Math.random() - 0.5) * 14,
      r: fl.r * (0.72 + Math.random() * 0.5),
      angle: Math.random() * Math.PI * 2,
      speed: 0.015 + Math.random() * 0.012,
      scale: 0.75 + Math.random() * 0.48,
    };
  });
  let ambientBirdSpookTimer = 0;
  const spookAmbientBirds = () => {
    ambientBirdSpookTimer = 9.0;
  };
  scene.add(birdInst);

  // Chimney & Campfire drifting woodsmoke puffs
  const smokeGeo = new THREE.DodecahedronGeometry(0.32, 0);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xdbe2e8,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const smokeCount = 26;
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
  const smokeOrigins = [
    { x: 0, y: LODGE_GROUND_Y + 7.25, z: -7.55, maxH: 11 },
    { x: 13, y: LODGE_GROUND_Y + 0.55, z: 15, maxH: 6.5 },
  ];
  const smokeStates = Array.from({ length: smokeCount }, (_, i) => ({
    src: smokeOrigins[i % 2],
    phase: (i / smokeCount) * Math.PI * 2,
    t: Math.random(),
  }));
  scene.add(smokeInst);

  // Darting Pond Dragonflies & Meadow Butterflies around water & sunlit clearings
  const bugGeo = new THREE.PlaneGeometry(0.18, 0.09);
  bugGeo.rotateX(-Math.PI / 2);
  const bugMat = new THREE.MeshBasicMaterial({
    color: 0x9bd7ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.82,
  });
  const bugCount = profile.isLowEnd ? 36 : 72;
  const bugInst = new THREE.InstancedMesh(bugGeo, bugMat, bugCount);
  const bugStates = Array.from({ length: bugCount }, (_, i) => {
    const wz = waterZones[i % waterZones.length];
    const ang = Math.random() * Math.PI * 2;
    const rad = (0.45 + Math.random() * 0.55) * wz.r;
    return {
      cx: wz.cx + Math.cos(ang) * rad,
      cz: wz.cz + Math.sin(ang) * rad,
      phase: Math.random() * Math.PI * 2,
      speed: 1.3 + Math.random() * 1.4,
      r: 1.1 + Math.random() * 2.2,
    };
  });
  scene.add(bugInst);

  const moteCount = profile.isLowEnd ? 110 : 220;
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

  // 9. Rain Particle Field
  const rainCount = profile.isLowEnd ? 520 : 1050;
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

  // Pre-allocated bright sunlit sky + crisp airy horizon/far-fog palette
  const cDayHorizon = new THREE.Color(0xcceaff);
  const cDayZenith = new THREE.Color(0x4b93e2);
  const cDawnHorizon = new THREE.Color(0xf4b684);
  const cDawnZenith = new THREE.Color(0x5b73ab);
  const cNightHorizon = new THREE.Color(0x1f3654);
  const cNightZenith = new THREE.Color(0x0d1828);
  const cStormHorizon = new THREE.Color(0x6e7d8a);
  const cStormZenith = new THREE.Color(0x3a4756);
  const cFogHorizon = new THREE.Color(0xa6b6c2);
  const cFogZenith = new THREE.Color(0x889aa8);
  const cDayFarFog = new THREE.Color(0x6b8da8);
  const cDawnFarFog = new THREE.Color(0x7c626d);
  const cNightFarFog = new THREE.Color(0x0d1626);
  const cStormFarFog = new THREE.Color(0x3b4855);
  const cFogFarFog = new THREE.Color(0x6f7f8c);
  const cUnderwaterFog = new THREE.Color(0x15444d);
  const cLightning = new THREE.Color(0xdcebff);
  const cCloudWhite = new THREE.Color(0xf8fafc);
  const cRimDay = new THREE.Color(0x94bce8);
  const cRimDawn = new THREE.Color(0xf49d68);
  const cHorizon = new THREE.Color();
  const cZenith = new THREE.Color();
  const cFarFog = new THREE.Color();
  const cSunWarm = new THREE.Color(0xffe9c7);
  const cSunDawn = new THREE.Color(0xf9995f);
  let cloudUpdateAccum = 1;
  let envAnimAccum = 1;
  let chunkCullAccum = 1;
  let activeShadowRange = 64;
  let shadowsCurrentlyEnabled = !isSoftwareGl;

  const updateSpatialChunks = (playerPos: THREE.Vector3, lookX = 0, lookZ = -1) => {
    const px = playerPos.x;
    const pz = playerPos.z;
    const hasLook = lookX !== 0 || lookZ !== 0;
    const drawLim = activeDrawDistance + 38;
    const foliageLim = Math.min(foliageCullUniform.value, 64) + 6;
    const isHighFoliage = activeQuality === 'high' || activeQuality === 'ultra';
    const alwaysNear = 34;

    const bDx = BRIDGE_CENTER_X - px;
    const bDz = BRIDGE_CENTER_Z - pz;
    const bMax = drawLim + 65;
    bridgeGroup.visible = bDx * bDx + bDz * bDz <= bMax * bMax;

    const inViewCone = (dx: number, dz: number, distSq: number, radius: number): boolean => {
      if (!hasLook) return true;
      const safeNear = alwaysNear + radius;
      if (distSq <= safeNear * safeNear) return true;
      const invLen = 1 / (Math.sqrt(distSq) || 1);
      // Wide behind-camera margin accounts for chunk radius & fast turns
      const cosAngle = (dx * lookX + dz * lookZ) * invLen;
      return cosAngle > -0.18;
    };

    for (let i = 0; i < grassChunks.length; i++) {
      const ch = grassChunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = foliageLim + ch.radius;
      ch.mesh.visible = ch.mesh.count > 0 && distSq <= maxD * maxD && inViewCone(dx, dz, distSq, ch.radius);
    }
    for (let i = 0; i < wildChunks.length; i++) {
      const ch = wildChunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = foliageLim + ch.radius;
      ch.mesh.visible = ch.mesh.count > 0 && distSq <= maxD * maxD && inViewCone(dx, dz, distSq, ch.radius);
    }
    for (let i = 0; i < fernChunks.length; i++) {
      const ch = fernChunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = foliageLim + ch.radius;
      ch.mesh.visible = ch.mesh.count > 0 && distSq <= maxD * maxD && inViewCone(dx, dz, distSq, ch.radius);
    }

    const lodDistSq = 52 * 52;
    const isUltraQuality = activeQuality === 'ultra';
    for (let i = 0; i < pineTrunkChunks.length; i++) {
      const tCh = pineTrunkChunks[i];
      const cCh = pineCanopyChunks[i];
      const dx = tCh.cx - px;
      const dz = tCh.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = drawLim + tCh.radius;
      const vis = tCh.mesh.count > 0 && distSq <= maxD * maxD && inViewCone(dx, dz, distSq, tCh.radius);
      tCh.mesh.visible = vis;
      cCh.mesh.visible = vis;
      if (vis) {
        const sMax = activeShadowRange + tCh.radius * 0.6;
        const canCast = shadowsCurrentlyEnabled && distSq <= sMax * sMax;
        if (tCh.mesh.castShadow !== canCast) tCh.mesh.castShadow = canCast;
        const canCastCanopy = isUltraQuality && canCast && distSq <= (tCh.radius * 0.72 + 28) * (tCh.radius * 0.72 + 28);
        if (cCh.mesh.castShadow !== canCastCanopy) cCh.mesh.castShadow = canCastCanopy;
        const wantGeo = isHighFoliage && distSq < lodDistSq ? pineCanopyHighGeo : pineCanopyLowGeo;
        if (cCh.mesh.geometry !== wantGeo) cCh.mesh.geometry = wantGeo;
      }
    }

    for (let i = 0; i < birchTrunkChunks.length; i++) {
      const tCh = birchTrunkChunks[i];
      const cCh = birchCrownChunks[i];
      const dx = tCh.cx - px;
      const dz = tCh.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = drawLim + tCh.radius;
      const vis = tCh.mesh.count > 0 && distSq <= maxD * maxD && inViewCone(dx, dz, distSq, tCh.radius);
      tCh.mesh.visible = vis;
      cCh.mesh.visible = vis;
      if (vis) {
        const sMax = activeShadowRange + tCh.radius * 0.6;
        const canCast = shadowsCurrentlyEnabled && distSq <= sMax * sMax;
        if (tCh.mesh.castShadow !== canCast) tCh.mesh.castShadow = canCast;
        const canCastCanopy = isUltraQuality && canCast && distSq <= (tCh.radius * 0.72 + 28) * (tCh.radius * 0.72 + 28);
        if (cCh.mesh.castShadow !== canCastCanopy) cCh.mesh.castShadow = canCastCanopy;
        const wantGeo = isHighFoliage && distSq < lodDistSq ? birchCrownHighGeo : birchCrownLowGeo;
        if (cCh.mesh.geometry !== wantGeo) cCh.mesh.geometry = wantGeo;
      }
    }

    for (let i = 0; i < bushChunks.length; i++) {
      const ch = bushChunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = drawLim * 0.56 + ch.radius;
      const vis = ch.mesh.count > 0 && distSq <= maxD * maxD && inViewCone(dx, dz, distSq, ch.radius);
      ch.mesh.visible = vis;
      if (vis) {
        const wantGeo = isHighFoliage && distSq < lodDistSq ? bushHighGeo : bushLowGeo;
        if (ch.mesh.geometry !== wantGeo) ch.mesh.geometry = wantGeo;
      }
    }

    for (let i = 0; i < acaciaTrunkChunks.length; i++) {
      const tCh = acaciaTrunkChunks[i];
      const cCh = acaciaCrownChunks[i];
      const dx = tCh.cx - px;
      const dz = tCh.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = drawLim + 240 + tCh.radius;
      const vis = tCh.mesh.count > 0 && distSq <= maxD * maxD && inViewCone(dx, dz, distSq, tCh.radius);
      tCh.mesh.visible = vis;
      cCh.mesh.visible = vis;
      if (vis) {
        const sMax = activeShadowRange + tCh.radius * 0.6;
        const canCast = shadowsCurrentlyEnabled && distSq <= sMax * sMax;
        if (tCh.mesh.castShadow !== canCast) tCh.mesh.castShadow = canCast;
      }
    }

    for (let i = 0; i < cypressTrunkChunks.length; i++) {
      const tCh = cypressTrunkChunks[i];
      const cCh = cypressCrownChunks[i];
      const dx = tCh.cx - px;
      const dz = tCh.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = drawLim + 240 + tCh.radius;
      const vis = tCh.mesh.count > 0 && distSq <= maxD * maxD && inViewCone(dx, dz, distSq, tCh.radius);
      tCh.mesh.visible = vis;
      cCh.mesh.visible = vis;
      if (vis) {
        const sMax = activeShadowRange + tCh.radius * 0.6;
        const canCast = shadowsCurrentlyEnabled && distSq <= sMax * sMax;
        if (tCh.mesh.castShadow !== canCast) tCh.mesh.castShadow = canCast;
      }
    }

    for (let i = 0; i < rockChunks.length; i++) {
      const ch = rockChunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = drawLim + ch.radius;
      const vis = distSq <= maxD * maxD && inViewCone(dx, dz, distSq, ch.radius);
      ch.mesh.visible = vis;
      if (vis) {
        const sMax = activeShadowRange + ch.radius * 0.6;
        const canCast = shadowsCurrentlyEnabled && distSq <= sMax * sMax;
        if (ch.mesh.castShadow !== canCast) ch.mesh.castShadow = canCast;
      }
    }

    for (let i = 0; i < logChunks.length; i++) {
      const ch = logChunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = drawLim * 0.58 + ch.radius;
      ch.mesh.visible = distSq <= maxD * maxD && inViewCone(dx, dz, distSq, ch.radius);
    }

    for (let i = 0; i < stumpChunks.length; i++) {
      const ch = stumpChunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const distSq = dx * dx + dz * dz;
      const maxD = drawLim * 0.55 + ch.radius;
      ch.mesh.visible = distSq <= maxD * maxD && inViewCone(dx, dz, distSq, ch.radius);
    }
  };

  const updateEnvironment = (
    timeOfDayMinutes: number,
    weather: WeatherState,
    dt: number,
    playerPos: THREE.Vector3,
    lightningFlash: number,
    lookX = 0,
    lookZ = -1
  ) => {
    timeUniform.value += dt;
    windUniform.value = weather.windSpeedMs;
    camPosUniform.value.copy(playerPos);
    cloudCoverUniform.value = weather.cloudCover;
    const targetWet = weather.condition === 'storm' ? 1.0 : weather.condition === 'rain' ? 0.78 : 0.0;
    rainWetUniform.value = THREE.MathUtils.lerp(rainWetUniform.value, targetWet, Math.min(1, dt * 0.6));

    skyDome.position.copy(playerPos);
    starsPoints.position.copy(playerPos);

    if (activeWater === 'reflective') {
      textures.waterNormal.offset.x += dt * (0.011 + weather.windSpeedMs * 0.002);
      textures.waterNormal.offset.y += dt * (0.008 + weather.windSpeedMs * 0.0015);
    }
    // Gently bob floating mallard decoys on Heron/Duck Island Bay
    for (let di = 0; di < decoyGroup.length; di++) {
      const dc = decoyGroup[di];
      dc.position.y = WATER_LEVEL + 0.03 + Math.sin(timeUniform.value * 1.45 + di * 1.2) * 0.025;
      dc.rotation.z = Math.sin(timeUniform.value * 1.15 + di * 0.8) * 0.045;
    }

    // Spatial chunk distance + camera-forward cone culling + LOD swap (~7Hz to keep CPU cost near zero)
    chunkCullAccum += dt;
    if (chunkCullAccum >= 0.14) {
      chunkCullAccum = 0;
      updateSpatialChunks(playerPos, lookX, lookZ);
    }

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
    cFarFog.copy(cNightFarFog).lerp(cDayFarFog, daylight);
    cHorizon.lerp(cDawnHorizon, dawnFactor * 0.68);
    cZenith.lerp(cDawnZenith, dawnFactor * 0.52);
    cFarFog.lerp(cDawnFarFog, dawnFactor * 0.62);

    if (weather.condition === 'storm' || weather.condition === 'rain') {
      cHorizon.lerp(cStormHorizon, 0.58);
      cZenith.lerp(cStormZenith, 0.58);
      cFarFog.lerp(cStormFarFog, 0.62);
    } else if (weather.condition === 'fog') {
      cHorizon.lerp(cFogHorizon, 0.65);
      cZenith.lerp(cFogZenith, 0.45);
      cFarFog.lerp(cFogFarFog, 0.72);
    }
    if (lightningFlash > 0) {
      cHorizon.lerp(cLightning, lightningFlash * 0.55);
      cZenith.lerp(cLightning, lightningFlash * 0.4);
      cFarFog.lerp(cLightning, lightningFlash * 0.45);
    }

    skyUniforms.uHorizonColor.value.copy(cHorizon);
    skyUniforms.uZenithColor.value.copy(cZenith);
    skyUniforms.uFarFogColor.value.copy(cFarFog);
    skyUniforms.uDaylight.value = daylight;
    skyUniforms.uSunColor.value.copy(cSunWarm).lerp(cSunDawn, dawnFactor);
    skyUniforms.uHorizonFog.value =
      weather.condition === 'fog' ? 0.56 : weather.condition === 'storm' ? 0.28 : weather.condition === 'rain' ? 0.18 : 0.11;
    aerialBlurUniform.value =
      weather.condition === 'fog' ? 0.55 : weather.condition === 'storm' ? 0.25 : weather.condition === 'rain' ? 0.14 : 0.0;

    const isUnderwater = playerPos.y < WATER_LEVEL - 0.06;
    const wantWaterSide = isUnderwater ? THREE.DoubleSide : THREE.FrontSide;
    if (waterMat.side !== wantWaterSide) {
      waterMat.side = wantWaterSide;
      waterMat.needsUpdate = true;
    }
    if (isUnderwater) {
      (scene.background as THREE.Color).copy(cUnderwaterFog);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(cUnderwaterFog);
        scene.fog.near = 2.5;
        scene.fog.far = 28;
      }
    } else {
      (scene.background as THREE.Color).copy(cHorizon);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(cFarFog);
        if (weather.condition === 'fog') {
          scene.fog.near = 35;
          scene.fog.far = Math.min(activeDrawDistance + 40, 195);
        } else if (weather.condition === 'storm') {
          scene.fog.near = Math.max(180, activeDrawDistance * 0.85);
          scene.fog.far = activeDrawDistance + 240;
        } else if (weather.condition === 'rain') {
          scene.fog.near = Math.max(260, activeDrawDistance * 1.15);
          scene.fog.far = activeDrawDistance + 380;
        } else {
          // Very subtle atmospheric depth haze so distant tree billboards & peaks feel far away yet clear
          scene.fog.near = 420;
          scene.fog.far = 1580;
        }
      }
    }

    const weatherSunDamp =
      weather.condition === 'storm' ? 0.50 : weather.condition === 'rain' ? 0.72 : weather.condition === 'cloudy' ? 0.86 : 1.0;

    const atmosMult = activeAtmos === 'cinematic' ? 1.16 : activeAtmos === 'enhanced' ? 1.10 : 1.02;
    const qualitySunBoost =
      (activeQuality === 'ultra' ? 1.72 : activeQuality === 'high' ? 1.65 : activeQuality === 'medium' ? 1.56 : 1.46) * atmosMult;
    const qualityRimMult =
      activeAtmos === 'cinematic' ? (activeQuality === 'ultra' ? 0.34 : 0.24) : 0.0;

    sunLight.intensity = daylight * qualitySunBoost * weatherSunDamp + lightningFlash * 1.8;
    sunLight.color.copy(cSunWarm).lerp(cSunDawn, dawnFactor);
    hemiLight.intensity =
      (activeQuality === 'low' ? 0.66 : 0.60) + daylight * (activeAtmos === 'cinematic' ? 0.68 : 0.68);
    rimLight.intensity = daylight * qualityRimMult * (0.52 + 0.48 * weatherSunDamp);
    rimLight.visible = activeAtmos === 'cinematic';
    rimLight.color.copy(cRimDay).lerp(cRimDawn, dawnFactor * 0.72);
    moonLight.intensity = (1 - daylight) * 0.68;

    cloudSharedUniforms.uOpacity.value =
      weather.condition === 'storm'
        ? 0.90
        : weather.condition === 'rain'
        ? 0.84
        : weather.condition === 'cloudy'
        ? 0.88
        : weather.condition === 'clear'
        ? 0.72
        : 0.66;
    cloudUpdateAccum += dt;
    if (cloudUpdateAccum >= 0.12) {
      const cDt = cloudUpdateAccum;
      cloudUpdateAccum = 0;
      const windDriftX = Math.sin((weather.windDirectionDeg * Math.PI) / 180) * (1.2 + weather.windSpeedMs * 0.35);
      const windDriftZ = -Math.cos((weather.windDirectionDeg * Math.PI) / 180) * (1.2 + weather.windSpeedMs * 0.35);
      for (let i = 0; i < cloudData.length; i++) {
        const cd = cloudData[i];
        if (!cd.mesh.visible) continue;
        cd.x += windDriftX * cd.speed * cDt;
        cd.z += windDriftZ * cd.speed * cDt;
        // Wrap around player so overhead clouds stay evenly distributed across the reserve
        const rx = cd.x - playerPos.x;
        const rz = cd.z - playerPos.z;
        if (rx > 440) cd.x -= 880;
        if (rx < -440) cd.x += 880;
        if (rz > 440) cd.z -= 880;
        if (rz < -440) cd.z += 880;
        cd.mesh.position.set(cd.x, cd.y, cd.z);
      }
    }

    // High-altitude ambient birds, smoke puffs & shoreline insects (throttled ~15Hz for smooth CPU performance)
    if (ambientBirdSpookTimer > 0) {
      ambientBirdSpookTimer = Math.max(0, ambientBirdSpookTimer - dt);
    }
    envAnimAccum += dt;
    if (envAnimAccum >= 0.065) {
      const eDt = envAnimAccum;
      envAnimAccum = 0;

      const birdSpookMult = ambientBirdSpookTimer > 0 ? 1 + Math.min(1, ambientBirdSpookTimer * 0.25) * 1.8 : 1;
      const flapSpeed = ambientBirdSpookTimer > 0 ? 6.0 : 2.1;
      for (let i = 0; i < birdCount; i++) {
        const b = birdStates[i];
        b.angle += b.speed * birdSpookMult * eDt;
        const bx = b.cx + Math.cos(b.angle) * b.r;
        const bz = b.cz + Math.sin(b.angle) * b.r;
        const by = b.y + Math.sin(timeUniform.value * 0.9 + i) * 1.1;
        dummy.position.set(bx, by, bz);
        dummy.rotation.set(
          Math.sin(timeUniform.value * flapSpeed + i) * 0.1,
          -b.angle,
          Math.sin(b.angle) * 0.16
        );
        dummy.scale.set(b.scale, b.scale * (0.7 + Math.sin(timeUniform.value * flapSpeed + i * 2) * 0.35), b.scale);
        dummy.updateMatrix();
        birdInst.setMatrixAt(i, dummy.matrix);
      }
      birdInst.instanceMatrix.needsUpdate = true;

      // Chimney & Campfire drifting woodsmoke puffs
      const windDriftS_X = Math.sin((weather.windDirectionDeg * Math.PI) / 180) * (0.4 + weather.windSpeedMs * 0.14);
      const windDriftS_Z = -Math.cos((weather.windDirectionDeg * Math.PI) / 180) * (0.4 + weather.windSpeedMs * 0.14);
      for (let i = 0; i < smokeCount; i++) {
        const sm = smokeStates[i];
        sm.t = (sm.t + eDt * 0.24) % 1.0;
        const life = sm.t;
        const puffScale = (0.45 + life * 2.2) * (1 - life * 0.28);
        dummy.position.set(
          sm.src.x + windDriftS_X * life * 5.2 + Math.sin(timeUniform.value * 1.4 + sm.phase) * 0.28 * life,
          sm.src.y + life * sm.src.maxH,
          sm.src.z + windDriftS_Z * life * 5.2 + Math.cos(timeUniform.value * 1.2 + sm.phase) * 0.28 * life
        );
        dummy.rotation.set(timeUniform.value * 0.4 + sm.phase, timeUniform.value * 0.3, 0);
        dummy.scale.setScalar(Math.max(0.05, puffScale));
        dummy.updateMatrix();
        smokeInst.setMatrixAt(i, dummy.matrix);
      }
      smokeInst.instanceMatrix.needsUpdate = true;

      // Hovering shoreline dragonflies & butterflies
      const showBugs = weather.rainIntensity < 0.3 && daylight > 0.25;
      bugInst.visible = showBugs;
      if (showBugs) {
        for (let i = 0; i < bugCount; i++) {
          const bg = bugStates[i];
          const a = timeUniform.value * bg.speed + bg.phase;
          dummy.position.set(
            bg.cx + Math.cos(a) * bg.r,
            WATER_LEVEL + 0.55 + Math.sin(a * 2.7) * 0.26,
            bg.cz + Math.sin(a * 1.3) * bg.r
          );
          dummy.rotation.set(0, -a, Math.sin(timeUniform.value * 24 + i) * 0.45);
          dummy.scale.set(1, 1, 0.75 + Math.abs(Math.sin(timeUniform.value * 28 + i)) * 0.5);
          dummy.updateMatrix();
          bugInst.setMatrixAt(i, dummy.matrix);
        }
        bugInst.instanceMatrix.needsUpdate = true;
      }
    }

    const nightGlow = 1 - daylight;
    if (motePoints.visible) {
      moteMat.color.setHex(nightGlow > 0.45 ? 0xffe066 : 0xfbf4c8);
      moteMat.size = nightGlow > 0.45 ? 0.32 : 0.2;
      moteMat.opacity = weather.rainIntensity > 0.3 ? 0.15 : 0.55 + nightGlow * 0.35;
    }

    campLight.intensity = 1.1 + nightGlow * 2.2 + Math.sin(timeUniform.value * 9) * 0.25;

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
    drawDistUniform.value = settings.drawDistance;
    dtMinDistUniform.value = settings.drawDistance + 38;
    dtChunkMaxUniform.value = settings.drawDistance + 38 + realTreeChunkRadius;
    activeAtmos = settings.atmosphericLighting || (settings.quality === 'ultra' ? 'cinematic' : settings.quality === 'low' ? 'standard' : 'enhanced');
    activeWater = settings.waterQuality || (settings.quality === 'low' ? 'simple' : 'reflective');

    qualityUniform.value =
      settings.quality === 'ultra' ? 3.0 : settings.quality === 'high' ? 2.0 : settings.quality === 'medium' ? 1.0 : 0.0;
    atmosUniform.value = activeAtmos === 'cinematic' ? 2.0 : activeAtmos === 'enhanced' ? 1.0 : 0.0;
    waterWaveUniform.value = activeWater === 'reflective' ? 1.0 : 0.0;

    const foliageTier = settings.foliageDensity || settings.quality;
    foliageCullUniform.value = Math.min(
      settings.drawDistance * 0.62,
      foliageTier === 'ultra' ? 114 : foliageTier === 'high' ? 92 : foliageTier === 'medium' ? 72 : 52
    );

    const baseRatio = softGl ? 1 : Math.min(window.devicePixelRatio || 1, profile.maxDpr);
    r.setPixelRatio(Math.min(profile.maxDpr, Math.max(0.65, baseRatio * settings.resolutionScale)));
    r.toneMappingExposure =
      settings.quality === 'ultra' ? 0.97 : settings.quality === 'high' ? 0.96 : settings.quality === 'medium' ? 0.94 : 0.91;
    scene.environmentIntensity =
      activeAtmos === 'cinematic' ? 0.28 : activeAtmos === 'enhanced' ? 0.24 : 0.18;

    if (cam) {
      const targetFar = Math.max(settings.drawDistance + 420, 2600);
      if (Math.abs(cam.far - targetFar) > 1) {
        cam.far = targetFar;
        cam.updateProjectionMatrix();
      }
    }

    const isLow = settings.quality === 'low';

    const tNormScale =
      settings.quality === 'ultra' ? 0.52 : settings.quality === 'high' ? 0.42 : settings.quality === 'medium' ? 0.28 : 0.0;
    terrainMat.normalScale.set(tNormScale, tNormScale);
    rockMat.normalScale.set(tNormScale * 1.45, tNormScale * 1.45);

    const maxDeviceAniso = profile.isLowEnd ? 4 : 8;
    const targetAniso = Math.max(1, Math.min(settings.anisotropy || 8, maxDeviceAniso, r.capabilities.getMaxAnisotropy()));
    if (prevAnisotropy !== targetAniso) {
      prevAnisotropy = targetAniso;
      [
        textures.terrainGrass,
        textures.terrainNormal,
        textures.terrainRock,
        textures.terrainRockNormal,
        textures.bark,
        textures.barkNormal,
        textures.barkBirch,
        textures.woodPlank,
        textures.stoneWall,
      ].forEach((tex) => {
        tex.anisotropy = targetAniso;
        tex.needsUpdate = true;
      });
    }

    if (prevHighFoliageMode !== !isLow) {
      prevHighFoliageMode = !isLow;
      birchLeafMat.map = !isLow ? textures.foliageLeaf : null;
      birchLeafMat.alphaTest = !isLow ? 0.32 : 0.0;
      birchLeafMat.needsUpdate = true;

      bushMat.map = !isLow ? textures.foliageLeaf : null;
      bushMat.alphaTest = !isLow ? 0.30 : 0.0;
      bushMat.needsUpdate = true;

      pineLeafMat.map = !isLow ? textures.foliagePine : null;
      pineLeafMat.alphaTest = !isLow ? 0.28 : 0.0;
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
      rockMat.normalMap = isLow ? null : textures.terrainRockNormal;
      rockMat.needsUpdate = true;

      waterMat.flatShading = isSimpleWater;
      waterMat.normalMap = isSimpleWater ? null : textures.waterNormal;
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

    const grassRatio =
      foliageTier === 'ultra' ? 1.0 : foliageTier === 'high' ? 0.76 : foliageTier === 'medium' ? 0.48 : 0.20;
    const fernRatio =
      foliageTier === 'ultra' ? 1.0 : foliageTier === 'high' ? 0.68 : foliageTier === 'medium' ? 0.28 : 0.0;
    const bushRatio =
      foliageTier === 'ultra' ? 1.0 : foliageTier === 'high' ? 0.85 : foliageTier === 'medium' ? 0.65 : 0.42;
    const treeRatio =
      foliageTier === 'ultra' ? 1.0 : foliageTier === 'high' ? 0.92 : foliageTier === 'medium' ? 0.80 : 0.66;
    const wildRatio =
      foliageTier === 'low' ? 0.2 : foliageTier === 'medium' ? 0.5 : foliageTier === 'high' ? 0.8 : 1.0;

    for (const ch of pineTrunkChunks) ch.mesh.count = Math.floor(ch.fullCount * treeRatio);
    for (const ch of pineCanopyChunks) ch.mesh.count = Math.floor(ch.fullCount * treeRatio);
    for (const ch of birchTrunkChunks) ch.mesh.count = Math.floor(ch.fullCount * treeRatio);
    for (const ch of birchCrownChunks) ch.mesh.count = Math.floor(ch.fullCount * treeRatio);
    for (const ch of grassChunks) ch.mesh.count = Math.floor(ch.fullCount * grassRatio);
    for (const ch of fernChunks) ch.mesh.count = Math.floor(ch.fullCount * fernRatio);
    for (const ch of wildChunks) ch.mesh.count = Math.floor(ch.fullCount * wildRatio);
    for (const ch of bushChunks) ch.mesh.count = Math.floor(ch.fullCount * bushRatio);

    const maxCumulus = settings.quality === 'low' ? 12 : settings.quality === 'medium' ? 20 : cumulusCount;
    const maxCirrus = settings.quality === 'low' ? 4 : settings.quality === 'medium' ? 8 : cirrusCount;
    let seenCum = 0;
    let seenCir = 0;
    for (let i = 0; i < cloudData.length; i++) {
      const cd = cloudData[i];
      if (cd.isCirrus) {
        cd.mesh.visible = seenCir < maxCirrus;
        seenCir++;
      } else {
        cd.mesh.visible = seenCum < maxCumulus;
        seenCum++;
      }
    }
    motePoints.visible = activeAtmos !== 'standard' && settings.quality !== 'low';

    const sq = settings.shadows ? settings.shadowQuality || settings.quality : 'off';
    shadowsCurrentlyEnabled = !softGl && sq !== 'off' && !isLow;
    r.shadowMap.enabled = shadowsCurrentlyEnabled;
    sunLight.castShadow = shadowsCurrentlyEnabled;
    const shadowRes = profile.isLowEnd
      ? sq === 'medium' ? 512 : 640
      : sq === 'ultra' ? 1280 : sq === 'high' ? 1024 : sq === 'medium' ? 768 : 512;
    activeShadowRange = sq === 'ultra' ? 56 : sq === 'high' ? 46 : 38;
    sunLight.shadow.radius = sq === 'ultra' ? 2.2 : sq === 'high' ? 1.8 : 1.4;
    if (sunLight.shadow.camera.right !== activeShadowRange) {
      sunLight.shadow.camera.left = -activeShadowRange;
      sunLight.shadow.camera.right = activeShadowRange;
      sunLight.shadow.camera.top = activeShadowRange;
      sunLight.shadow.camera.bottom = -activeShadowRange;
      sunLight.shadow.camera.updateProjectionMatrix();
    }
    if (sunLight.shadow.mapSize.width !== shadowRes) {
      sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }
    chunkCullAccum = 1;
    r.shadowMap.needsUpdate = true;
  };

  const dispose = () => {
    envTex.dispose();
    skyGeo.dispose();
    skyMat.dispose();
    cloudGeoWide.dispose();
    cloudGeoPuff.dispose();
    cloudGeoCirrus.dispose();
    cloudMatWide.dispose();
    cloudMatPuff.dispose();
    cloudMatCirrus.dispose();
    for (const ct of cloudTextures) ct.dispose();
    terrainGeo.dispose();
    terrainMat.dispose();
    waterGeo.dispose();
    waterMat.dispose();
    bridgeDisposables.forEach((d) => d.dispose());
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
    stumpGeo.dispose();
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
    duckweedGeo.dispose();
    duckweedMat.dispose();
    duckweedInst.dispose();
    kelpGeo.dispose();
    kelpMat.dispose();
    kelpInst.dispose();
    sedgeGeo.dispose();
    sedgeMat.dispose();
    sedgeInst.dispose();
    blindBrushMat.dispose();
    decoyBodyGeo.dispose();
    decoyHeadGeo.dispose();
    decoyBodyMat.dispose();
    decoyDrakeMat.dispose();
    decoyBillMat.dispose();
    birdGeo.dispose();
    birdMat.dispose();
    moteGeo.dispose();
    moteMat.dispose();
    starGeo.dispose();
    starMat.dispose();
    rainGeo.dispose();
    rainMat.dispose();
    [
      roofDarkMat, cabinWallMat, trimWoodMat, brassAccentMat, windowWarmMat,
      fabricMat, blanketMat, pillowMat, crateMat, gunSteelMat,
      opPlinthGeo, opDeckGeo, opStep1Geo, opStep2Geo, opPostGeo, opPorchRailGeo,
      opBalusterGeo, opBackWallGeo, opSideWallGeo, opFrontWingGeo, opDoorLintelGeo,
      opDoorJambGeo, opWindowGlassGeo, opWindowFrameHGeo, opWindowFrameVGeo, opGableGeo,
      opRoofSlopeGeo, opRidgeCapGeo, opChimneyGeo, opChimneyCapGeo, opSignBoardGeo,
      opCounterGeo, opCounterTopGeo, opLanternGeo, opLanternCapGeo, opAmmoBoxGeo,
      opRackBackGeo, opGunStockGeo, opGunBarrelGeo, opBunkFrameGeo, opBunkHeadGeo,
      opPadGeo, opBlanketGeo, opPillowGeo,
    ].forEach((r) => r.dispose());
    [
      ...pineTrunkChunks,
      ...pineCanopyChunks,
      ...birchTrunkChunks,
      ...birchCrownChunks,
      ...acaciaTrunkChunks,
      ...acaciaCrownChunks,
      ...cypressTrunkChunks,
      ...cypressCrownChunks,
      ...rockChunks,
      ...logChunks,
      ...stumpChunks,
      ...bushChunks,
      ...fernChunks,
      ...grassChunks,
      ...wildChunks,
    ].forEach((c) => c.mesh.dispose());
    acaciaTrunkGeo.dispose();
    acaciaCrownGeo.dispose();
    acaciaTrunkMat.dispose();
    acaciaLeafMat.dispose();
    cypressTrunkGeo.dispose();
    cypressCrownGeo.dispose();
    cypressTrunkMat.dispose();
    cypressLeafMat.dispose();
    distantTreeTex.dispose();
    distantTreeGeo.dispose();
    distantTreeMat.dispose();
    distantTreeInst.dispose();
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
    sampleRenderedTerrainY: (x: number, z: number): number => {
      // Binary search monotonic warped grid coords (~8 comparisons, zero allocations)
      let loX = 0;
      let hiX = gridStride - 2;
      while (loX < hiX) {
        const mid = (loX + hiX + 1) >> 1;
        if (terrainXs[mid] <= x) loX = mid;
        else hiX = mid - 1;
      }
      let loZ = 0;
      let hiZ = gridStride - 2;
      while (loZ < hiZ) {
        const mid = (loZ + hiZ + 1) >> 1;
        if (terrainZs[mid] <= z) loZ = mid;
        else hiZ = mid - 1;
      }
      const x0 = terrainXs[loX];
      const x1 = terrainXs[loX + 1];
      const z0 = terrainZs[loZ];
      const z1 = terrainZs[loZ + 1];
      const fx = Math.max(0, Math.min(1, (x - x0) / Math.max(0.0001, x1 - x0)));
      const fz = Math.max(0, Math.min(1, (z - z0) / Math.max(0.0001, z1 - z0)));
      const r0 = loZ * gridStride;
      const r1 = (loZ + 1) * gridStride;
      const h00 = terrainYs[r0 + loX];
      const h10 = terrainYs[r0 + loX + 1];
      const h01 = terrainYs[r1 + loX];
      const h11 = terrainYs[r1 + loX + 1];
      // Exact match to Three.js PlaneGeometry diagonal split (a-b-d, b-c-d)
      if (fx + fz <= 1) {
        return h00 + fx * (h10 - h00) + fz * (h01 - h00);
      }
      return h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
    },
    spookAmbientBirds,
    updateEnvironment,
    applyGraphicsSettings,
    dispose,
  };
}
