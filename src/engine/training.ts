import * as THREE from 'three';
import { audioEngine } from './audio';
import { TRAINING_GROUND_Y, TRAINING_SPAWN } from './terrain';
import { ProceduralTexturePack } from './textures';

export interface TrainingStats {
  rangeHits: number;
  bullseyes: number;
  claysLaunched: number;
  claysHit: number;
  clayStreak: number;
  autoTrap: boolean;
  lastHitLabel: string | null;
}

interface RangeTarget {
  id: string;
  label: string;
  distanceM: number;
  pivot: THREE.Group;
  innerMesh: THREE.Mesh;
  outerMesh: THREE.Mesh;
  baseX: number;
  swingVel: number;
  swingAngle: number;
  flashTimer: number;
  moving?: { amp: number; speed: number; phase: number };
}

interface ClayPigeon {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  alive: boolean;
  age: number;
}

interface ClayShard {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

export interface TrainingRangeHandles {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  colliders: { minX: number; maxX: number; minZ: number; maxZ: number }[];
  skeetPadPos: THREE.Vector3;
  launchClay: (doublePair?: boolean) => void;
  toggleAutoTrap: () => boolean;
  handleShotRay: (raycaster: THREE.Raycaster, isPelletShot: boolean) => { hit: boolean; label: string; bullseye: boolean; isClay: boolean } | null;
  update: (dt: number, active: boolean) => void;
  getStats: () => TrainingStats;
  resetStats: () => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

function makeRangeSignTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1c241e';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 44px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTrainingRange(textures: ProceduralTexturePack): TrainingRangeHandles {
  const group = new THREE.Group();
  const baseY = TRAINING_GROUND_Y;

  const timberMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x9b6b45,
    roughness: 0.85,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x263229, roughness: 0.72, metalness: 0.2 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x767a78, roughness: 0.92 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.45, metalness: 0.75 });
  const whitePaintMat = new THREE.MeshStandardMaterial({ color: 0xebeae4, roughness: 0.5 });
  const redBullMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.45 });
  const orangeClayMat = new THREE.MeshStandardMaterial({
    color: 0xff621a,
    emissive: 0x451200,
    roughness: 0.38,
  });
  const trapHouseMat = new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.85 });

  // 1. Concrete & Timber Covered Firing Line Pavilion (at z = 304..310, x = -20..36)
  const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(58, 0.24, 9), concreteMat);
  floorDeck.position.set(8, baseY + 0.1, 306.5);
  floorDeck.receiveShadow = true;
  group.add(floorDeck);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(58.8, 0.22, 9.6), roofMat);
  roof.position.set(8, baseY + 3.45, 306.5);
  roof.rotation.x = -0.08;
  roof.castShadow = true;
  group.add(roof);

  for (let px = -19; px <= 35; px += 9) {
    const postF = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.35, 0.24), timberMat);
    postF.position.set(px, baseY + 1.75, 310.3);
    const postB = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.55, 0.24), timberMat);
    postB.position.set(px, baseY + 1.85, 302.6);
    group.add(postF, postB);
  }

  // Shooting benches for Rifle lanes
  for (const bx of [-14, -6, 2]) {
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 1.15), timberMat);
    benchTop.position.set(bx, baseY + 0.95, 309.2);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.82, 0.9), timberMat);
    legL.position.set(bx - 0.65, baseY + 0.5, 309.2);
    const legR = legL.clone();
    legR.position.x = bx + 0.65;
    const sandbag = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.28), roofMat);
    sandbag.position.set(bx, baseY + 1.09, 309.55);
    group.add(benchTop, legL, legR, sandbag);
  }

  // Divider rail between Rifle Lanes & Clay Skeet Station
  const laneDivider = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 10), timberMat);
  laneDivider.position.set(10.5, baseY + 0.65, 307.5);
  group.add(laneDivider);

  // 2. Rifle Shooting Lanes + Distance Markers + Reactive Targets (50m, 100m, 150m, 220m from z=308)
  const targets: RangeTarget[] = [];
  const hitMeshes: THREE.Object3D[] = [];
  const signTextures: THREE.CanvasTexture[] = [];

  const addSignBoard = (x: number, z: number, label: string) => {
    const tex = makeRangeSignTexture(label);
    signTextures.push(tex);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.8, 8), timberMat);
    post.position.set(x, baseY + 0.9, z);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.7, 0.08),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    board.position.set(x, baseY + 1.65, z);
    board.rotation.y = Math.PI;
    group.add(post, board);
  };

  const addSteelTarget = (
    id: string,
    label: string,
    x: number,
    z: number,
    distanceM: number,
    radius: number,
    moving?: { amp: number; speed: number; phase: number }
  ) => {
    const stand = new THREE.Group();
    stand.position.set(x, baseY, z);

    const frameH = 1.9 + radius;
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, frameH, 8), steelMat);
    postL.position.set(-radius * 1.45, frameH * 0.5, 0);
    const postR = postL.clone();
    postR.position.x = radius * 1.45;
    const barTop = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, radius * 3.1, 8), steelMat);
    barTop.rotation.z = Math.PI / 2;
    barTop.position.set(0, frameH, 0);
    stand.add(postL, postR, barTop);

    const pivot = new THREE.Group();
    pivot.position.set(0, frameH, 0);

    const outerMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.05, 22),
      whitePaintMat.clone()
    );
    outerMesh.rotation.x = Math.PI / 2;
    outerMesh.position.y = -radius * 1.45;

    const innerMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.36, radius * 0.36, 0.065, 18),
      redBullMat.clone()
    );
    innerMesh.rotation.x = Math.PI / 2;
    innerMesh.position.y = -radius * 1.45;

    const chainL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, radius * 1.1, 6), steelMat);
    chainL.position.set(-radius * 0.45, -radius * 0.55, 0);
    const chainR = chainL.clone();
    chainR.position.x = radius * 0.45;

    pivot.add(outerMesh, innerMesh, chainL, chainR);
    stand.add(pivot);

    if (moving) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(moving.amp * 2 + 1.5, 0.14, 0.18), steelMat);
      rail.position.set(0, 0.08, 0);
      group.add(rail);
      rail.position.x = x;
      rail.position.z = z;
    }

    group.add(stand);

    const targetObj: RangeTarget = {
      id,
      label,
      distanceM,
      pivot: moving ? stand : pivot,
      innerMesh,
      outerMesh,
      baseX: x,
      swingVel: 0,
      swingAngle: 0,
      flashTimer: 0,
      moving,
    };
    if (moving) {
      // Swing the plate pivot inside stand while translating stand horizontally
      outerMesh.userData.swingPivot = pivot;
    }
    outerMesh.userData.rangeTarget = targetObj;
    innerMesh.userData.rangeTarget = targetObj;
    outerMesh.userData.isBullseye = false;
    innerMesh.userData.isBullseye = true;
    targets.push(targetObj);
    hitMeshes.push(innerMesh, outerMesh);
  };

  addSignBoard(-18.5, 358, '50m');
  addSteelTarget('t_50_a', '50m Zero Target', -14, 358, 50, 0.42);
  addSteelTarget('t_50_b', '50m Gong', -6, 358, 50, 0.34);

  addSignBoard(-18.5, 408, '100m');
  addSteelTarget('t_100_a', '100m Bullseye', -14, 408, 100, 0.52);
  addSteelTarget('t_100_move', '100m Running Target', 0, 408, 100, 0.5, { amp: 6.2, speed: 1.45, phase: 0 });

  addSignBoard(-18.5, 458, '150m');
  addSteelTarget('t_150_a', '150m Steel Gong', -10, 458, 150, 0.58);
  addSteelTarget('t_150_b', '150m Silhouette', 2, 458, 150, 0.65);

  addSignBoard(-18.5, 526, '220m');
  addSteelTarget('t_220_a', '220m Long-Range Gong', -12, 526, 220, 0.72);
  addSteelTarget('t_220_b', '220m Match Plate', 0, 526, 220, 0.62);

  // 3. Clay Pigeon Skeet & Trap Station (x = 12..44, z = 306..385)
  const skeetPadMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.14, 16), steelMat);
  skeetPadMesh.position.set(25, baseY + 0.22, 309);
  const controlPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.15, 0.45), steelMat);
  controlPedestal.position.set(27.2, baseY + 0.78, 309.4);
  const controlBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12), orangeClayMat);
  controlBtn.position.set(27.2, baseY + 1.38, 309.4);
  group.add(skeetPadMesh, controlPedestal, controlBtn);

  // High House (left, tall) & Low House (right, low) + Center Trap Box
  const highHouse = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.4, 3.2), trapHouseMat);
  highHouse.position.set(12.5, baseY + 2.2, 326);
  const highRoof = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.2, 4), roofMat);
  highRoof.rotation.y = Math.PI / 4;
  highRoof.position.set(12.5, baseY + 5.0, 326);

  const lowHouse = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.0, 3.0), trapHouseMat);
  lowHouse.position.set(42.5, baseY + 1.0, 330);
  const centerTrap = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.15, 2.2), steelMat);
  centerTrap.position.set(26, baseY + 0.58, 325);
  group.add(highHouse, highRoof, lowHouse, centerTrap);

  // Active Clay Pigeons & Shatter Shards
  const clays: ClayPigeon[] = [];
  const shards: ClayShard[] = [];
  const clayGeo = new THREE.CylinderGeometry(0.26, 0.22, 0.065, 16);
  const shardGeo = new THREE.TetrahedronGeometry(0.085, 0);

  const stats: TrainingStats = {
    rangeHits: 0,
    bullseyes: 0,
    claysLaunched: 0,
    claysHit: 0,
    clayStreak: 0,
    autoTrap: false,
    lastHitLabel: null,
  };
  let autoTrapTimer = 2.0;

  const spawnSingleClay = (launcher: 'high' | 'low' | 'center') => {
    const mesh = new THREE.Mesh(clayGeo, orangeClayMat);
    const startPos = new THREE.Vector3();
    const vel = new THREE.Vector3();

    if (launcher === 'high') {
      startPos.set(13.8, baseY + 4.0, 326.5);
      vel.set(12.5 + Math.random() * 4.5, 9.2 + Math.random() * 2.5, 12.5 + Math.random() * 5.0);
    } else if (launcher === 'low') {
      startPos.set(41.0, baseY + 1.85, 330.0);
      vel.set(-12.5 - Math.random() * 4.5, 10.0 + Math.random() * 2.4, 11.5 + Math.random() * 4.5);
    } else {
      startPos.set(26.0, baseY + 1.35, 325.5);
      vel.set((Math.random() - 0.5) * 14.0, 12.2 + Math.random() * 2.4, 17.5 + Math.random() * 5.0);
    }

    mesh.position.copy(startPos);
    mesh.rotation.x = 0.25;
    mesh.userData.isClay = true;
    group.add(mesh);

    const clayObj: ClayPigeon = { mesh, pos: startPos, vel, alive: true, age: 0 };
    mesh.userData.clayObj = clayObj;
    clays.push(clayObj);
    hitMeshes.push(mesh);
    stats.claysLaunched += 1;
  };

  const launchClay = (doublePair = false) => {
    audioEngine.playClayLaunch();
    if (doublePair) {
      spawnSingleClay('high');
      spawnSingleClay('low');
    } else {
      const modes: ('high' | 'low' | 'center')[] = ['high', 'low', 'center'];
      spawnSingleClay(modes[Math.floor(Math.random() * modes.length)]);
    }
  };

  const shatterClay = (c: ClayPigeon) => {
    if (!c.alive) return;
    c.alive = false;
    group.remove(c.mesh);
    const idx = hitMeshes.indexOf(c.mesh);
    if (idx !== -1) hitMeshes.splice(idx, 1);

    for (let i = 0; i < 8; i++) {
      const sm = new THREE.Mesh(shardGeo, orangeClayMat);
      sm.position.copy(c.pos);
      group.add(sm);
      shards.push({
        mesh: sm,
        vel: new THREE.Vector3(
          c.vel.x * 0.45 + (Math.random() - 0.5) * 8,
          c.vel.y * 0.35 + Math.random() * 4.5,
          c.vel.z * 0.45 + (Math.random() - 0.5) * 8
        ),
        rotVel: new THREE.Vector3(Math.random() * 14, Math.random() * 14, Math.random() * 14),
        life: 1.15,
      });
    }

    stats.claysHit += 1;
    stats.clayStreak += 1;
    stats.lastHitLabel = `Clay Shattered (${Math.round(c.pos.distanceTo(new THREE.Vector3(TRAINING_SPAWN.x, baseY, TRAINING_SPAWN.z)))}m)`;
    audioEngine.playClayShatter();
  };

  const handleShotRay = (raycaster: THREE.Raycaster, _isPelletShot: boolean) => {
    const aliveObjects = hitMeshes;
    if (aliveObjects.length === 0) return null;
    const intersects = raycaster.intersectObjects(aliveObjects, false);
    if (intersects.length === 0) return null;
    const hit = intersects[0];
    const obj = hit.object;

    if (obj.userData.clayObj) {
      const clay = obj.userData.clayObj as ClayPigeon;
      if (!clay.alive) return null;
      shatterClay(clay);
      return {
        hit: true,
        label: `Clay Pigeon Shattered! (Streak ${stats.clayStreak})`,
        bullseye: true,
        isClay: true,
      };
    }

    if (obj.userData.rangeTarget) {
      const rt = obj.userData.rangeTarget as RangeTarget;
      const isBull = Boolean(obj.userData.isBullseye);
      rt.swingVel += isBull ? 5.8 : 4.1;
      rt.flashTimer = 0.25;
      stats.rangeHits += 1;
      if (isBull) stats.bullseyes += 1;
      stats.lastHitLabel = `${isBull ? 'Bullseye' : 'Plate Hit'} · ${rt.distanceM}m`;
      audioEngine.playSteelPing(isBull);
      return {
        hit: true,
        label: `${rt.label} — ${isBull ? 'BULLSEYE!' : 'Steel Hit'} (${rt.distanceM}m)`,
        bullseye: isBull,
        isClay: false,
      };
    }

    return null;
  };

  const update = (dt: number, active: boolean) => {
    const t = performance.now() * 0.001;

    // 1. Update swinging & moving steel targets
    for (const rt of targets) {
      if (rt.moving) {
        rt.pivot.position.x = rt.baseX + Math.sin(t * rt.moving.speed + rt.moving.phase) * rt.moving.amp;
      }
      const swingTarget = (rt.outerMesh.userData.swingPivot as THREE.Group | undefined) || rt.pivot;
      if (Math.abs(rt.swingAngle) > 0.001 || Math.abs(rt.swingVel) > 0.001) {
        rt.swingVel += (-rt.swingAngle * 24 - rt.swingVel * 4.2) * dt;
        rt.swingAngle += rt.swingVel * dt;
        swingTarget.rotation.x = rt.swingAngle;
      }
      if (rt.flashTimer > 0) {
        rt.flashTimer = Math.max(0, rt.flashTimer - dt);
        const mat = rt.innerMesh.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(rt.flashTimer > 0 ? 0xf59e0b : 0x000000);
        mat.emissiveIntensity = rt.flashTimer * 4;
      }
    }

    if (!active) return;

    // 2. Auto-Trap dispenser timer
    if (stats.autoTrap) {
      autoTrapTimer -= dt;
      if (autoTrapTimer <= 0) {
        autoTrapTimer = 3.6;
        launchClay(false);
      }
    }

    // 3. Update active Clay Pigeons in flight
    for (let i = clays.length - 1; i >= 0; i--) {
      const c = clays[i];
      if (!c.alive) {
        clays.splice(i, 1);
        continue;
      }
      c.age += dt;
      c.vel.y -= 9.81 * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.mesh.position.copy(c.pos);
      c.mesh.rotation.y += dt * 10;

      if (c.pos.y <= baseY + 0.08 || c.age > 7.5) {
        c.alive = false;
        group.remove(c.mesh);
        const idx = hitMeshes.indexOf(c.mesh);
        if (idx !== -1) hitMeshes.splice(idx, 1);
        clays.splice(i, 1);
        stats.clayStreak = 0;
      }
    }

    // 4. Update shattering clay shards
    for (let i = shards.length - 1; i >= 0; i--) {
      const sh = shards[i];
      sh.life -= dt;
      sh.vel.y -= 9.81 * dt;
      sh.mesh.position.addScaledVector(sh.vel, dt);
      sh.mesh.rotation.x += sh.rotVel.x * dt;
      sh.mesh.rotation.y += sh.rotVel.y * dt;
      if (sh.life <= 0 || sh.mesh.position.y < baseY) {
        group.remove(sh.mesh);
        shards.splice(i, 1);
      }
    }
  };

  return {
    group,
    hitMeshes,
    colliders: [
      { minX: 10.6, maxX: 14.4, minZ: 324.1, maxZ: 327.9 },
      { minX: 40.7, maxX: 44.3, minZ: 328.2, maxZ: 331.8 },
    ],
    skeetPadPos: new THREE.Vector3(26, baseY + 0.5, 309.4),
    launchClay,
    toggleAutoTrap: () => {
      stats.autoTrap = !stats.autoTrap;
      autoTrapTimer = 0.6;
      return stats.autoTrap;
    },
    handleShotRay,
    update,
    getStats: () => ({ ...stats }),
    resetStats: () => {
      stats.rangeHits = 0;
      stats.bullseyes = 0;
      stats.claysLaunched = 0;
      stats.claysHit = 0;
      stats.clayStreak = 0;
      stats.autoTrap = false;
      stats.lastHitLabel = null;
      for (const c of clays) {
        group.remove(c.mesh);
        const idx = hitMeshes.indexOf(c.mesh);
        if (idx !== -1) hitMeshes.splice(idx, 1);
      }
      clays.length = 0;
    },
    setVisible: (visible: boolean) => {
      group.visible = visible;
    },
    dispose: () => {
      signTextures.forEach((t) => t.dispose());
      clayGeo.dispose();
      shardGeo.dispose();
      timberMat.dispose();
      roofMat.dispose();
      concreteMat.dispose();
      steelMat.dispose();
      whitePaintMat.dispose();
      redBullMat.dispose();
      orangeClayMat.dispose();
      trapHouseMat.dispose();
    },
  };
}
