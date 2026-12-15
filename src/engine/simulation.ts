import * as THREE from 'three';
import { ITEM_MAP } from '../data/equipment';
import { OUTPOST_LOCATIONS, WORLD_REGIONS } from '../data/missions';
import { SPECIES_LIST, SPECIES_MAP } from '../data/species';
import {
  AnatomicalZone,
  AnimalAlertState,
  AnimalBehaviorState,
  AnimalSighting,
  FurVariation,
  GameItem,
  HarvestData,
  SavedGameState,
  ShotHitRecord,
  SpeciesId,
  SpeciesSpec,
  TrackEvidence,
  TrackEvidenceType,
  WeatherCondition,
  WeatherState,
} from '../types/game';
import {
  AnimalSkeletonRig,
  ArticulatedRagdoll,
  buildArticulatedAnimal,
  createArticulatedRagdoll,
} from './animals';
import { audioEngine } from './audio';
import { buildHuntingLodge, LodgeHandles } from './lodge';
import {
  getHabitatAt,
  getRegionAt,
  getSurfaceTypeAt,
  groundHeightAt,
  isWaterAt,
  LODGE_GROUND_Y,
  PLAYABLE_RADIUS,
  WATER_LEVEL,
} from './terrain';
import { buildTexturePack, ProceduralTexturePack } from './textures';
import { ActiveEquipmentVisual, createFirstPersonWeaponRig, WeaponRigHandles } from './weapons';
import { buildWildernessWorld, WorldHandles } from './world';

export interface AnimalInstance {
  id: string;
  spec: SpeciesSpec;
  gender: 'Male' | 'Female';
  ageStage: 'Young' | 'Adult' | 'Mature' | 'Legendary';
  weightKg: number;
  fur: FurVariation;
  antlerSeed: number;
  antlerScale: number;
  rig: AnimalSkeletonRig;
  shadowPlane: THREE.Mesh;
  ragdoll: ArticulatedRagdoll | null;
  pos: THREE.Vector3;
  headingRad: number;
  behavior: AnimalBehaviorState;
  alertState: AnimalAlertState;
  suspicion: number; // 0..1
  health: number; // 0..100
  bleedPerSec: number;
  woundCollapseTimer: number | null;
  bleedDropDistM: number;
  lastShotDir: THREE.Vector3;
  stateTimer: number;
  animPhase: number;
  targetPos: THREE.Vector3;
  homePos: THREE.Vector3;
  hits: ShotHitRecord[];
  lastTrackPos: THREE.Vector3;
  lastBloodPos: THREE.Vector3;
  flyAltitude: number;
  skyPatrol: boolean;
  flyTargetAlt: number;
  flockId?: string;
  flockSlot?: number;
  washTargetPos?: THREE.Vector3 | null;
  harvested: boolean;
  deadMinutesAgo: number;
  spotted: boolean;
}

interface SkyFlockGroup {
  id: string;
  specId: SpeciesId;
  pos: THREE.Vector3;
  target: THREE.Vector3;
  headingRad: number;
  altitude: number;
  speed: number;
}

export interface HudSnapshot {
  stamina: number;
  isCrouching: boolean;
  isSprinting: boolean;
  isAiming: boolean;
  isScopeReady: boolean;
  isReloading: boolean;
  aimZoom: number;
  activeToolType: 'rifle' | 'shotgun' | 'binoculars' | 'caller' | 'camera' | 'consumable' | 'none';
  activeItemName: string;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
  ammoName: string;
  scopeName: string;
  weather: WeatherState;
  headingDeg: number;
  regionName: string;
  insideLodge: boolean;
  trackingActive: boolean;
  scentMaskedTimer: number;
  staminaBoostTimer: number;
  interactPrompt: string | null;
  inspectedTrack: TrackEvidence | null;
  spottedAnimalInfo: {
    name: string;
    gender: string;
    distanceM: number;
    alertState: AnimalAlertState;
    weightEst: string;
  } | null;
  pointerLocked: boolean;
}

export interface SimulationCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warn') => void;
  onHarvestInteract: (harvest: HarvestData, animalId: string) => void;
  onOpenShop: () => void;
  onOpenTaxidermy: (slotId?: string) => void;
  onSleepAdvance: () => void;
  onMissionEvent: (
    event:
      | { type: 'inspect_tracks' }
      | { type: 'discover_region'; regionId: string }
      | { type: 'photograph_species'; speciesId: SpeciesId }
  ) => void;
  onSightingLogged: (sighting: AnimalSighting) => void;
  onConsumeItem: (itemId: string, amount: number) => void;
  onTimeTick: (newMinutes: number, distanceDeltaM: number, shotFired?: boolean, vitalHit?: boolean) => void;
  onTogglePhone: () => void;
  onToggleInventory: () => void;
  onTogglePause: () => void;
  onHotbarKey: (idx: number) => void;
}

function pickWeightedFur(spec: SpeciesSpec): FurVariation {
  const total = spec.furVariations.reduce((sum, f) => sum + f.weight, 0);
  let r = Math.random() * total;
  for (const f of spec.furVariations) {
    r -= f.weight;
    if (r <= 0) return f;
  }
  return spec.furVariations[0];
}

export class WildernessSimulation {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private world: WorldHandles;
  private lodge: LodgeHandles;
  private weaponRig: WeaponRigHandles;
  private isSoftwareGl: boolean;
  private callbacks: SimulationCallbacks;

  private animals: AnimalInstance[] = [];
  private skyFlocks: SkyFlockGroup[] = [];
  private tracks: TrackEvidence[] = [];
  private trackMeshes: Map<string, THREE.Mesh> = new Map();
  private trackGroup = new THREE.Group();
  private trackingBeamGroup = new THREE.Group();

  // Player state
  private playerPos = new THREE.Vector3(0, LODGE_GROUND_Y + 0.35 + 1.68, 9.6);
  private playerVel = new THREE.Vector3();
  private yaw = 0; // looking North (-Z) or South (+Z); 0 => -Z
  private pitch = 0;
  private stamina = 100;
  private sprintExhausted = false;
  private isCrouching = false;
  private isSprinting = false;
  private isGrounded = true;
  private isAiming = false;
  private aimZoom = 4;
  private swayPhase = 0;
  private stepDistAccum = 0;
  private lastFootstepPos = new THREE.Vector3();

  // Weapons runtime
  private magCounts: Record<string, number> = {};
  private shotCooldown = 0;
  private reloadLockTimer = 0;
  private scentMaskedTimer = 0;
  private staminaBoostTimer = 0;
  private phoneOpen = false;
  private uiBlocked = false;
  private trackingActive = false;

  // Weather & time
  private weather: WeatherState = {
    condition: 'clear',
    temperatureC: 14,
    windSpeedMs: 3.8,
    windDirectionDeg: 65,
    humidityPct: 58,
    visibilityM: 380,
    rainIntensity: 0,
    fogDensity: 0.0028,
    cloudCover: 0.2,
  };
  private weatherTimer = 110;
  private lightningFlash = 0;
  private lightningCooldown = 9;
  private lastTimeSavedTick = 0;
  private distSinceLastSave = 0;

  // Input
  private keys = new Set<string>();
  private pointerLocked = false;
  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private savedState: SavedGameState;

  // Reusable math helpers & pooled tracking markers (Zero GC in loop)
  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _v3 = new THREE.Vector3();
  private _dirFwd = new THREE.Vector3();
  private _dirRight = new THREE.Vector3();
  private _dirUp = new THREE.Vector3();
  private _raycaster = new THREE.Raycaster();
  private _hudTimer = 0;
  private _frameTick = 0;
  private _shadowFrameCount = 0;
  private _menuRenderAccum = 0;
  private waterDepthWarn = false;
  private ambientCallTimer = 7;
  private isPhoneDraggingLook = false;
  private trackingRingGeo = new THREE.RingGeometry(0.28, 0.36, 16);
  private trackingRingMats = {
    blood: new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    inspected: new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    fresh: new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  };
  private trackingRingPool: THREE.Mesh[] = [];
  private currentInteractAction: (() => void) | null = null;
  private currentInteractPrompt: string | null = null;
  private currentInspectedTrack: TrackEvidence | null = null;
  private currentSpottedInfo: HudSnapshot['spottedAnimalInfo'] = null;

  constructor(
    container: HTMLElement,
    initialState: SavedGameState,
    callbacks: SimulationCallbacks
  ) {
    this.container = container;
    this.savedState = initialState;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && initialState.settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      initialState.settings.fov,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.08,
      Math.max(initialState.settings.drawDistance + 42, 185)
    );

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = buildTexturePack(maxAniso);
    this.world = buildWildernessWorld(this.renderer, this.textures, this.isSoftwareGl);
    this.world.applyGraphicsSettings(initialState.settings, this.renderer, this.isSoftwareGl, this.camera);
    this.lodge = buildHuntingLodge(this.textures, this.isSoftwareGl);
    this.world.scene.add(this.lodge.group);
    this.lodge.syncMounts(initialState.taxidermyMounts, initialState.level);

    this.world.scene.add(this.trackGroup);
    this.world.scene.add(this.trackingBeamGroup);

    // Attach first-person rig to camera
    this.weaponRig = createFirstPersonWeaponRig(this.textures);
    this.camera.add(this.weaponRig.root);
    this.world.scene.add(this.camera);

    // Initialize mag counts
    this.magCounts['rifle_tikka_walnut'] = 4;
    this.magCounts['rifle_tikka_synthetic'] = 5;
    this.magCounts['shotgun_vintage_double'] = 2;
    this.magCounts['shotgun_coach_deluxe'] = 2;

    // Spawn all 20 wildlife species in their habitats
    this.populateWildlifeEcosystem();
    this.seedInitialTracks();
    this.syncEquippedVisual();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.world.scene, this.camera);
    }

    this.bindEvents();
    this.lastFootstepPos.copy(this.playerPos);
    this.startLoop();
  }

  public syncState(state: SavedGameState) {
    const prevMountsLen = this.savedState.taxidermyMounts.length;
    this.savedState = state;
    this.syncEquippedVisual();
    this.world.applyGraphicsSettings(state.settings, this.renderer, this.isSoftwareGl, this.camera);
    audioEngine.setVolumes(state.settings.masterVolume, state.settings.ambientVolume);
    if (
      prevMountsLen !== state.taxidermyMounts.length ||
      state.taxidermyMounts.some((m, i) => this.savedState.taxidermyMounts[i]?.rotationY !== m.rotationY)
    ) {
      this.lodge.syncMounts(state.taxidermyMounts, state.level);
    }
  }

  public refreshLodgeMounts(state: SavedGameState) {
    this.savedState = state;
    this.lodge.syncMounts(state.taxidermyMounts, state.level);
  }

  public setPhoneOpen(open: boolean) {
    this.phoneOpen = open;
    this.isPhoneDraggingLook = false;
    if (open) {
      this.isAiming = false;
      this.weaponRig.setAiming(false);
      this.weaponRig.setVisual('phone');
      this.exitPointerLock();
    } else {
      this.syncEquippedVisual();
    }
  }

  public setUiBlocked(blocked: boolean) {
    this.uiBlocked = blocked;
    if (blocked) {
      this.keys.clear();
      this.isAiming = false;
      this.weaponRig.setAiming(false);
      this.exitPointerLock();
    }
  }

  public requestPointerLock() {
    if (!this.uiBlocked && !this.phoneOpen && document.pointerLockElement !== this.renderer.domElement) {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public exitPointerLock() {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  public setWeatherPreset(condition: WeatherCondition) {
    this.applyWeatherCondition(condition);
  }

  public removeAnimalAfterHarvest(animalId: string) {
    const idx = this.animals.findIndex((a) => a.id === animalId);
    if (idx !== -1) {
      const a = this.animals[idx];
      a.harvested = true;
      this.world.scene.remove(a.rig.root);
      this.world.scene.remove(a.shadowPlane);
      this.animals.splice(idx, 1);
      // Respawn a fresh animal of the same species elsewhere so ecosystem stays lively
      this.spawnSingleAnimal(a.spec, null);
    }
  }

  private getActiveItem(): GameItem | null {
    const id = this.savedState.hotbar[this.savedState.activeHotbarIndex];
    if (!id) return null;
    return ITEM_MAP[id] || null;
  }

  private syncEquippedVisual() {
    if (this.phoneOpen) {
      this.weaponRig.setVisual('phone');
      return;
    }
    const item = this.getActiveItem();
    if (!item) {
      this.weaponRig.setVisual('none');
      return;
    }
    let visual: ActiveEquipmentVisual = 'none';
    if (item.category === 'weapon') {
      if (item.caliber === '12 Gauge') {
        visual = 'shotgun';
      } else {
        visual =
          item.id === 'rifle_tikka_synthetic' || this.savedState.equippedRifleFinish === 'synthetic'
            ? 'rifle_synthetic'
            : 'rifle_walnut';
      }
    } else if (item.id === 'equip_binoculars') {
      visual = 'binoculars';
    } else if (item.category === 'caller') {
      visual = 'caller';
    } else if (item.id === 'equip_camera') {
      visual = 'camera';
    } else if (item.category === 'consumable') {
      visual = 'consumable';
    }
    this.weaponRig.setVisual(visual);
  }

  private findSpawnPointForHabitat(spec: SpeciesSpec): THREE.Vector3 {
    // Dedicated rare & special-habitat species stay in their documented Field Guide biomes
    const specialAnchors: Partial<Record<SpeciesId, { x: number; z: number; r: number }[]>> = {
      arctic_fox: [
        { x: -275, z: -275, r: 95 },
        { x: 225, z: 225, r: 75 },
      ],
      reindeer: [
        { x: -265, z: -265, r: 105 },
        { x: 215, z: 215, r: 95 },
      ],
      grey_wolf: [
        { x: 205, z: 205, r: 110 },
        { x: -245, z: -245, r: 95 },
      ],
      pine_marten: [{ x: -195, z: -125, r: 105 }],
      moose: [
        { x: 25, z: -315, r: 95 },
        { x: 195, z: -195, r: 65 },
      ],
      elk: [{ x: 185, z: 185, r: 115 }],
      sika_deer: [
        { x: 20, z: -285, r: 90 },
        { x: 125, z: -145, r: 65 },
      ],
      muntjac: [
        { x: -62, z: -60, r: 42 },
        { x: 15, z: -265, r: 75 },
      ],
    };

    const anchors = specialAnchors[spec.id];
    if (anchors) {
      for (let attempt = 0; attempt < 30; attempt++) {
        const a = anchors[attempt % anchors.length];
        const ang = Math.random() * Math.PI * 2;
        const dist = 12 + Math.random() * a.r;
        const x = THREE.MathUtils.clamp(a.x + Math.cos(ang) * dist, -PLAYABLE_RADIUS + 25, PLAYABLE_RADIUS - 25);
        const z = THREE.MathUtils.clamp(a.z + Math.sin(ang) * dist, -PLAYABLE_RADIUS + 25, PLAYABLE_RADIUS - 25);
        const y = groundHeightAt(x, z);
        if (y > WATER_LEVEL + 0.2) return new THREE.Vector3(x, y, z);
      }
      const fb = anchors[0];
      return new THREE.Vector3(fb.x, Math.max(WATER_LEVEL + 0.3, groundHeightAt(fb.x, fb.z)), fb.z);
    }

    for (let attempt = 0; attempt < 38; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 42 + Math.random() * 410;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const hab = getHabitatAt(x, z);
      const y = groundHeightAt(x, z);
      if (spec.canSwim && spec.category === 'bird' && (hab === 'lake' || hab === 'marsh')) {
        if (y < WATER_LEVEL - 0.1) return new THREE.Vector3(x, WATER_LEVEL, z);
      }
      if (!spec.habitats.includes(hab) && attempt < 26) continue;
      if (y < WATER_LEVEL + 0.15) continue;
      return new THREE.Vector3(x, y, z);
    }
    const rx = (Math.random() - 0.5) * 320;
    const rz = (Math.random() - 0.5) * 320;
    return new THREE.Vector3(rx, Math.max(WATER_LEVEL + 0.3, groundHeightAt(rx, rz)), rz);
  }

  private isDryLand(x: number, z: number): boolean {
    return groundHeightAt(x, z) > WATER_LEVEL + 0.32 && !isWaterAt(x, z);
  }

  private pickDryTarget(
    originX: number,
    originZ: number,
    awayX: number,
    awayZ: number,
    dist: number,
    out: THREE.Vector3
  ) {
    const baseAng = Math.atan2(awayX, awayZ);
    const offsets = [0, 0.42, -0.42, 0.85, -0.85, 1.3, -1.3, 1.75, -1.75, 2.25, -2.25, Math.PI];
    for (const off of offsets) {
      const ang = baseAng + off;
      const sx = Math.sin(ang);
      const sz = Math.cos(ang);
      let clear = true;
      for (const frac of [0.25, 0.55, 0.82, 1.0]) {
        const px = THREE.MathUtils.clamp(originX + sx * dist * frac, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20);
        const pz = THREE.MathUtils.clamp(originZ + sz * dist * frac, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20);
        if (!this.isDryLand(px, pz)) {
          clear = false;
          break;
        }
      }
      if (clear) {
        out.set(
          THREE.MathUtils.clamp(originX + sx * dist, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20),
          0,
          THREE.MathUtils.clamp(originZ + sz * dist, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20)
        );
        return;
      }
    }
    // Fallback: pick farthest dry spot in any direction
    for (const off of offsets) {
      const ang = baseAng + off;
      const px = THREE.MathUtils.clamp(originX + Math.sin(ang) * 18, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20);
      const pz = THREE.MathUtils.clamp(originZ + Math.cos(ang) * 18, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20);
      if (this.isDryLand(px, pz)) {
        out.set(px, 0, pz);
        return;
      }
    }
    out.set(originX, 0, originZ);
  }

  private findNearestReachableShore(x: number, z: number): THREE.Vector3 | null {
    for (let r = 3; r <= 96; r += 3) {
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const sx = THREE.MathUtils.clamp(x + Math.cos(ang) * r, -PLAYABLE_RADIUS + 15, PLAYABLE_RADIUS - 15);
        const sz = THREE.MathUtils.clamp(z + Math.sin(ang) * r, -PLAYABLE_RADIUS + 15, PLAYABLE_RADIUS - 15);
        if (groundHeightAt(sx, sz) >= WATER_LEVEL - 0.35) {
          return new THREE.Vector3(sx, WATER_LEVEL, sz);
        }
      }
    }
    return null;
  }

  private spawnSingleAnimal(
    spec: SpeciesSpec,
    anchorPos: THREE.Vector3 | null,
    skyFlockOpts?: {
      altitude: number;
      targetX: number;
      targetZ: number;
      flockId: string;
      flockSlot: number;
    }
  ): AnimalInstance {
    const gender: 'Male' | 'Female' = Math.random() < 0.48 ? 'Male' : 'Female';
    const ageRoll = Math.random();
    const ageStage: AnimalInstance['ageStage'] =
      ageRoll > 0.92 ? 'Legendary' : ageRoll > 0.65 ? 'Mature' : ageRoll > 0.25 ? 'Adult' : 'Young';

    const fur = pickWeightedFur(spec);
    const [wMin, wMax] = spec.weightKgRange;
    const ageWeightMult = ageStage === 'Legendary' ? 1.12 : ageStage === 'Mature' ? 1.0 : ageStage === 'Adult' ? 0.85 : 0.68;
    const genderMult = gender === 'Male' ? spec.maleWeightMult : 1.0;
    const weightKg = Number(
      ((wMin + Math.random() * (wMax - wMin)) * ageWeightMult * genderMult).toFixed(1)
    );

    const antlerSeed = Math.floor(Math.random() * 99999);
    const antlerScale = ageStage === 'Legendary' ? 1.32 : ageStage === 'Mature' ? 1.12 : ageStage === 'Adult' ? 0.92 : 0.65;

    const rig = buildArticulatedAnimal(
      spec.id,
      gender,
      fur,
      antlerSeed,
      antlerScale,
      this.textures.spottedFur
    );

    let spawn: THREE.Vector3;
    if (anchorPos) {
      spawn = new THREE.Vector3(
        anchorPos.x + (Math.random() - 0.5) * 14,
        0,
        anchorPos.z + (Math.random() - 0.5) * 14
      );
      if (!skyFlockOpts && !spec.canSwim && !this.isDryLand(spawn.x, spawn.z)) {
        this.pickDryTarget(anchorPos.x, anchorPos.z, Math.random() - 0.5, Math.random() - 0.5, 12, spawn);
      }
    } else {
      spawn = this.findSpawnPointForHabitat(spec);
    }

    const inWater = !skyFlockOpts && isWaterAt(spawn.x, spawn.z);
    const flyAltitude = skyFlockOpts ? skyFlockOpts.altitude : 0;
    spawn.y = (inWater && spec.canSwim ? WATER_LEVEL : groundHeightAt(spawn.x, spawn.z)) + flyAltitude;

    rig.root.position.copy(spawn);
    const headingRad = skyFlockOpts
      ? Math.atan2(skyFlockOpts.targetX - spawn.x, skyFlockOpts.targetZ - spawn.z)
      : Math.random() * Math.PI * 2;
    rig.root.rotation.y = headingRad;
    this.world.scene.add(rig.root);

    // Soft contact shadow directly under animal
    const shadowSize = Math.max(0.7, spec.bodyScale * 1.4);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(shadowSize, shadowSize),
      new THREE.MeshBasicMaterial({
        map: this.textures.radialShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.42,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(spawn.x, groundHeightAt(spawn.x, spawn.z) + 0.03, spawn.z);
    shadowPlane.visible = flyAltitude < 8;
    this.world.scene.add(shadowPlane);

    const initialBehavior: AnimalBehaviorState = skyFlockOpts
      ? 'fly'
      : inWater && spec.canSwim
      ? 'swim'
      : Math.random() < 0.45
      ? 'eat'
      : 'walk';

    const targetPos = skyFlockOpts
      ? new THREE.Vector3(skyFlockOpts.targetX, spawn.y, skyFlockOpts.targetZ)
      : spawn.clone();

    const inst: AnimalInstance = {
      id: `${spec.id}_${Math.random().toString(36).slice(2, 9)}`,
      spec,
      gender,
      ageStage,
      weightKg,
      fur,
      antlerSeed,
      antlerScale,
      rig,
      shadowPlane,
      ragdoll: null,
      pos: spawn.clone(),
      headingRad,
      behavior: initialBehavior,
      alertState: 'calm',
      suspicion: 0,
      health: 100,
      bleedPerSec: 0,
      woundCollapseTimer: null,
      bleedDropDistM: 1.5,
      lastShotDir: new THREE.Vector3(0, 0, 1),
      stateTimer: 3 + Math.random() * 6,
      animPhase: Math.random() * 10,
      targetPos,
      homePos: spawn.clone(),
      hits: [],
      lastTrackPos: spawn.clone(),
      lastBloodPos: spawn.clone(),
      flyAltitude,
      skyPatrol: Boolean(skyFlockOpts),
      flyTargetAlt: flyAltitude,
      flockId: skyFlockOpts?.flockId,
      flockSlot: skyFlockOpts?.flockSlot,
      washTargetPos: null,
      harvested: false,
      deadMinutesAgo: 0,
      spotted: false,
    };

    this.animals.push(inst);
    return inst;
  }

  private populateWildlifeEcosystem() {
    // Guarantee every single one of the 20 species spawns in the world!
    for (const spec of SPECIES_LIST) {
      const [hMin, hMax] = spec.herdSize;
      const count = hMin + Math.floor(Math.random() * (hMax - hMin + 1));
      const anchor = this.findSpawnPointForHabitat(spec);
      for (let i = 0; i < count; i++) {
        this.spawnSingleAnimal(spec, anchor);
      }
      // Spawn a second anchor herd for every species so rare and medium-game habitats are reliably populated
      const anchor2 = this.findSpawnPointForHabitat(spec);
      const count2 = Math.max(1, Math.ceil(count * 0.7));
      for (let i = 0; i < count2; i++) {
        this.spawnSingleAnimal(spec, anchor2);
      }
    }

    // Generous common & scenic herds across trails, meadows, riverbanks & outposts so wildlife is easy to spot
    const extraCommonHerds: { id: SpeciesId; x: number; z: number; count: number }[] = [
      { id: 'roe_deer', x: -34, z: -42, count: 4 },
      { id: 'roe_deer', x: 56, z: 46, count: 4 },
      { id: 'roe_deer', x: -115, z: 86, count: 4 },
      { id: 'roe_deer', x: 28, z: -78, count: 3 },
      { id: 'roe_deer', x: 18, z: 62, count: 3 },
      { id: 'fallow_deer', x: -88, z: 112, count: 4 },
      { id: 'fallow_deer', x: 96, z: -28, count: 4 },
      { id: 'fallow_deer', x: -55, z: -115, count: 3 },
      { id: 'red_deer', x: -135, z: -68, count: 4 },
      { id: 'red_deer', x: 128, z: 98, count: 4 },
      { id: 'red_deer', x: 64, z: -135, count: 3 },
      { id: 'elk', x: 170, z: 165, count: 3 },
      { id: 'moose', x: 35, z: -275, count: 2 },
      { id: 'wild_boar', x: -155, z: -125, count: 4 },
      { id: 'wild_boar', x: 42, z: -205, count: 3 },
      { id: 'wild_boar', x: -68, z: 158, count: 3 },
      { id: 'wild_boar', x: 95, z: 38, count: 3 },
      { id: 'red_fox', x: 42, z: -34, count: 2 },
      { id: 'red_fox', x: -88, z: 145, count: 2 },
      { id: 'red_fox', x: -24, z: 88, count: 2 },
      { id: 'rabbit', x: 30, z: 28, count: 4 },
      { id: 'rabbit', x: -32, z: 38, count: 4 },
      { id: 'rabbit', x: 75, z: -18, count: 4 },
      { id: 'european_hare', x: -118, z: 138, count: 4 },
      { id: 'european_hare', x: 48, z: 112, count: 3 },
      { id: 'pheasant', x: -48, z: 42, count: 4 },
      { id: 'pheasant', x: 78, z: 22, count: 4 },
      { id: 'pheasant', x: -72, z: -28, count: 3 },
      { id: 'wood_pigeon', x: 58, z: -38, count: 4 },
      { id: 'mallard_duck', x: 175, z: -145, count: 5 },
      { id: 'mallard_duck', x: -58, z: -58, count: 4 },
      { id: 'canada_goose', x: 58, z: 52, count: 4 },
      { id: 'canada_goose', x: 25, z: -315, count: 3 },
    ];
    for (const herd of extraCommonHerds) {
      const spec = SPECIES_MAP[herd.id];
      const baseY = spec.canSwim && isWaterAt(herd.x, herd.z) ? WATER_LEVEL : groundHeightAt(herd.x, herd.z);
      const anchor = new THREE.Vector3(herd.x, baseY, herd.z);
      for (let i = 0; i < herd.count; i++) {
        this.spawnSingleAnimal(spec, anchor);
      }
    }

    // Cohesive V-Formation Flying Bird Flocks patrolling frequently overhead across valleys, ponds & trails (11–19m shootable height)
    const flockConfigs: {
      id: SpeciesId;
      sx: number;
      sz: number;
      tx: number;
      tz: number;
      alt: number;
      count: number;
    }[] = [
      { id: 'mallard_duck', sx: -75, sz: -85, tx: 165, tz: -135, alt: 13.5, count: 6 },
      { id: 'canada_goose', sx: 95, sz: 90, tx: -110, tz: -55, alt: 17.5, count: 5 },
      { id: 'wood_pigeon', sx: -115, sz: 45, tx: 85, tz: -35, alt: 12.5, count: 5 },
      { id: 'mallard_duck', sx: 145, sz: -180, tx: -40, tz: 45, alt: 14.5, count: 5 },
      { id: 'canada_goose', sx: 15, sz: -230, tx: 45, tz: 115, alt: 18.5, count: 5 },
      { id: 'wood_pigeon', sx: 28, sz: 78, tx: -55, tz: -48, alt: 12.0, count: 5 },
      { id: 'mallard_duck', sx: -35, sz: 120, tx: 65, tz: -95, alt: 14.0, count: 5 },
      { id: 'canada_goose', sx: -165, sz: -25, tx: 125, tz: 35, alt: 16.5, count: 4 },
    ];
    flockConfigs.forEach((fl, flIdx) => {
      const spec = SPECIES_MAP[fl.id];
      const flockId = `flock_${flIdx}`;
      const leaderPos = new THREE.Vector3(fl.sx, 0, fl.sz);
      const target = new THREE.Vector3(fl.tx, 0, fl.tz);
      const headingRad = Math.atan2(fl.tx - fl.sx, fl.tz - fl.sz);
      const flockGroup: SkyFlockGroup = {
        id: flockId,
        specId: fl.id,
        pos: leaderPos.clone(),
        target,
        headingRad,
        altitude: fl.alt,
        speed: (spec.flySpeed || 15) * 0.86,
      };
      this.skyFlocks.push(flockGroup);

      const fwdX = Math.sin(headingRad);
      const fwdZ = Math.cos(headingRad);
      const sideX = Math.cos(headingRad);
      const sideZ = -Math.sin(headingRad);
      for (let i = 0; i < fl.count; i++) {
        const rank = Math.ceil(i / 2);
        const sideSign = i % 2 === 1 ? -1 : 1;
        const offBack = rank * 3.1;
        const offSide = i === 0 ? 0 : sideSign * rank * 2.7;
        const bx = fl.sx - fwdX * offBack + sideX * offSide;
        const bz = fl.sz - fwdZ * offBack + sideZ * offSide;
        const anchor = new THREE.Vector3(bx, groundHeightAt(bx, bz), bz);
        const bird = this.spawnSingleAnimal(spec, anchor, {
          altitude: fl.alt + (i === 0 ? 0 : (i % 3) * 0.45),
          targetX: fl.tx,
          targetZ: fl.tz,
          flockId,
          flockSlot: i,
        });
        bird.pos.set(bx, Math.max(WATER_LEVEL, groundHeightAt(bx, bz)) + fl.alt, bz);
        bird.rig.root.position.copy(bird.pos);
        bird.headingRad = headingRad;
      }
    });
  }

  private seedInitialTracks() {
    // Seed a natural trail of roe deer tracks leading northwest from lodge clearing
    for (let i = 0; i < 6; i++) {
      this.createTrackEvidence(
        i === 4 ? 'dropping' : 'footprint',
        'roe_deer',
        'Male',
        'seed_roe',
        -16 - i * 4.5,
        -24 - i * 5.2,
        -2.3
      );
    }
    this.createTrackEvidence('feeding', 'red_deer', 'Male', 'seed_red', 45, -35, 0.7);
    this.createTrackEvidence('drinking', 'mallard_duck', 'Female', 'seed_duck', 78, -66, 0.9);
  }

  private createTrackEvidence(
    type: TrackEvidenceType,
    speciesId: SpeciesId,
    gender: 'Male' | 'Female',
    animalId: string,
    x: number,
    z: number,
    headingRad: number,
    bleedRate?: 'Light' | 'Medium' | 'Vital'
  ) {
    if (this.tracks.length > 220) {
      const oldest = this.tracks.shift();
      if (oldest) {
        const oldMesh = this.trackMeshes.get(oldest.id);
        if (oldMesh) {
          this.trackGroup.remove(oldMesh);
          this.trackMeshes.delete(oldest.id);
        }
      }
    }

    const y = Math.max(WATER_LEVEL + 0.04, groundHeightAt(x, z) + 0.035);
    const id = `trk_${Math.random().toString(36).slice(2, 10)}`;
    const ev: TrackEvidence = {
      id,
      type,
      speciesId,
      gender,
      animalId,
      x,
      y,
      z,
      headingRad,
      createdAtGameMinutes: this.savedState.timeOfDayMinutes,
      ageCategory: 'Just Now',
      bleedRate,
      inspected: false,
    };
    this.tracks.push(ev);

    // Physical mesh on the ground!
    let mesh: THREE.Mesh;
    const spec = SPECIES_MAP[speciesId];
    if (type === 'footprint') {
      const isPaw = spec.trackType === 'paw' || spec.trackType === 'rabbit_pad';
      const decalSize = 0.24 * Math.max(0.55, spec.bodyScale);
      const mat = new THREE.MeshBasicMaterial({
        map: isPaw ? this.textures.footprintPaw : this.textures.footprintHoof,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(decalSize, decalSize * 1.2), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -headingRad;
    } else if (type === 'blood') {
      const mat = new THREE.MeshBasicMaterial({
        map: this.textures.bloodSplatter,
        color: bleedRate === 'Vital' ? 0xdc2626 : bleedRate === 'Medium' ? 0xb91c1c : 0x991b1b,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const size = bleedRate === 'Vital' ? 0.68 : bleedRate === 'Medium' ? 0.54 : 0.42;
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.random() * Math.PI * 2;
    } else {
      // 3D cluster for droppings / fur tuft / feeding / resting
      const color =
        type === 'dropping'
          ? 0x2f2014
          : type === 'fur'
          ? spec.furVariations[0].primaryHex
          : type === 'feeding'
          ? 0x627c3a
          : 0x5c4b37;
      mesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(type === 'resting' ? 0.35 : 0.12, 0),
        new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
      );
      if (type === 'resting') mesh.scale.set(1.6, 0.16, 1.3);
    }

    mesh.position.set(x, y, z);
    this.trackGroup.add(mesh);
    this.trackMeshes.set(id, mesh);
  }

  private applyWeatherCondition(cond: WeatherCondition) {
    const map: Record<WeatherCondition, Partial<WeatherState>> = {
      clear: {
        condition: 'clear',
        temperatureC: 16,
        windSpeedMs: 2.5 + Math.random() * 2.5,
        humidityPct: 48,
        visibilityM: 400,
        rainIntensity: 0,
        fogDensity: 0.0024,
        cloudCover: 0.15,
      },
      cloudy: {
        condition: 'cloudy',
        temperatureC: 12,
        windSpeedMs: 4.5 + Math.random() * 3.5,
        humidityPct: 68,
        visibilityM: 320,
        rainIntensity: 0,
        fogDensity: 0.0038,
        cloudCover: 0.72,
      },
      fog: {
        condition: 'fog',
        temperatureC: 9,
        windSpeedMs: 1.5 + Math.random() * 1.8,
        humidityPct: 92,
        visibilityM: 125,
        rainIntensity: 0,
        fogDensity: 0.0125,
        cloudCover: 0.6,
      },
      rain: {
        condition: 'rain',
        temperatureC: 10,
        windSpeedMs: 5.5 + Math.random() * 4.0,
        humidityPct: 90,
        visibilityM: 210,
        rainIntensity: 0.68,
        fogDensity: 0.0062,
        cloudCover: 0.88,
      },
      storm: {
        condition: 'storm',
        temperatureC: 8,
        windSpeedMs: 9.5 + Math.random() * 5.0,
        humidityPct: 96,
        visibilityM: 145,
        rainIntensity: 1.0,
        fogDensity: 0.0095,
        cloudCover: 0.98,
      },
    };
    this.weather = {
      ...this.weather,
      ...map[cond],
      windDirectionDeg: (this.weather.windDirectionDeg + (Math.random() - 0.5) * 60 + 360) % 360,
    };
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.uiBlocked) return;
    if (e.code === 'KeyH') {
      e.preventDefault();
      this.callbacks.onTogglePhone();
      return;
    }
    if (e.code === 'KeyI') {
      e.preventDefault();
      this.callbacks.onToggleInventory();
      return;
    }
    if (e.code === 'Escape' && !this.pointerLocked && !this.phoneOpen) {
      this.callbacks.onTogglePause();
      return;
    }
    if (this.phoneOpen) {
      if (e.code === 'KeyC') {
        this.isCrouching = !this.isCrouching;
        return;
      }
      if (e.code === 'Space' || e.code.startsWith('Arrow')) {
        e.preventDefault();
      }
      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'Space' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown'
      ) {
        this.keys.add(e.code);
      }
      return;
    }

    if (e.code === 'Tab') {
      e.preventDefault();
      this.trackingActive = !this.trackingActive;
      audioEngine.playUiClick();
      this.callbacks.onNotify(
        this.trackingActive ? 'Tracking View Enabled — Look at ground signs to inspect' : 'Tracking View Disabled',
        'info'
      );
      return;
    }

    if (e.code === 'KeyC') {
      this.isCrouching = !this.isCrouching;
      return;
    }
    if (e.code === 'KeyR') {
      this.triggerManualReload();
      return;
    }
    if (e.code === 'KeyE') {
      if (this.currentInteractAction) {
        audioEngine.playUiClick();
        this.currentInteractAction();
      }
      return;
    }
    if (e.code.startsWith('Digit')) {
      const idx = Number(e.code.replace('Digit', '')) - 1;
      if (idx >= 0 && idx < 5) {
        this.callbacks.onHotbarKey(idx);
      }
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.uiBlocked) return;
    audioEngine.init();
    if (this.phoneOpen) {
      if (e.button === 0 || e.button === 2) {
        this.isPhoneDraggingLook = true;
      }
      return;
    }
    if (!this.pointerLocked) {
      this.requestPointerLock();
      return;
    }
    if (e.button === 2) {
      this.isAiming = true;
      this.weaponRig.setAiming(true);
    } else if (e.button === 0) {
      this.usePrimaryAction();
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    this.isPhoneDraggingLook = false;
    if (e.button === 2) {
      this.isAiming = false;
      this.weaponRig.setAiming(false);
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.uiBlocked) return;
    if (this.phoneOpen) {
      if (!this.isPhoneDraggingLook) return;
      const sens = 0.0022 * this.savedState.settings.mouseSensitivity;
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.42, 1.42);
      return;
    }
    if (!this.pointerLocked) return;
    const zoomFactor = this.isAiming
      ? Math.max(0.16, 1 / (this.aimZoom * 0.45)) * (this.savedState.settings.adsSensitivity ?? 0.65)
      : 1.0;
    const sens = 0.0021 * this.savedState.settings.mouseSensitivity * zoomFactor;
    this.yaw -= e.movementX * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.42, 1.42);
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.isAiming || this.uiBlocked || this.phoneOpen) return;
    const item = this.getActiveItem();
    let minZ = 4;
    let maxZ = 8;
    if (item?.category === 'weapon' && item.caliber !== '12 Gauge') {
      const scope = ITEM_MAP[this.savedState.equippedRifleScopeId];
      if (scope?.magnificationRange) {
        [minZ, maxZ] = scope.magnificationRange;
      }
    } else if (item?.id === 'equip_binoculars' || item?.id === 'equip_camera') {
      minZ = 4;
      maxZ = 12;
    } else {
      return;
    }
    this.aimZoom = THREE.MathUtils.clamp(this.aimZoom + (e.deltaY < 0 ? 1 : -1), minZ, maxZ);
  };

  private getInventoryQty(itemId: string): number {
    return this.savedState.inventory.find((i) => i.itemId === itemId)?.quantity || 0;
  }

  private triggerManualReload() {
    const item = this.getActiveItem();
    if (!item || item.category !== 'weapon' || this.reloadLockTimer > 0) return;
    const maxMag = item.magSize || 4;
    const curMag = this.magCounts[item.id] ?? maxMag;
    if (curMag >= maxMag) return;

    const ammoId =
      item.caliber === '12 Gauge'
        ? this.savedState.equippedShotgunAmmoId
        : this.savedState.equippedRifleAmmoId;
    const reserve = this.getInventoryQty(ammoId);
    if (reserve <= 0) {
      this.callbacks.onNotify('Out of matching ammunition! Purchase more at the Lodge Shop.', 'warn');
      return;
    }

    const needed = Math.min(maxMag - curMag, reserve);
    const isShotgun = item.caliber === '12 Gauge';
    this.reloadLockTimer = isShotgun ? 1.65 : 1.85;
    this.weaponRig.triggerReload(isShotgun);
    audioEngine.playReload(isShotgun);

    this.magCounts[item.id] = curMag + needed;
    this.callbacks.onConsumeItem(ammoId, needed);
    this.callbacks.onNotify(`Reloaded ${needed} ${ITEM_MAP[ammoId]?.name || 'rounds'}`, 'info');
  }

  private usePrimaryAction() {
    const item = this.getActiveItem();
    if (!item) return;

    // 1. Caller
    if (item.category === 'caller') {
      if (this.shotCooldown > 0) return;
      this.shotCooldown = 1.4;
      this.weaponRig.triggerCaller();
      audioEngine.playCaller(item.id);
      const range = item.callerRange || 150;
      let attracted = 0;
      for (const a of this.animals) {
        if (a.health <= 0 || a.alertState === 'spooked') continue;
        if (item.attractsSpecies?.includes(a.spec.id)) {
          const d = a.pos.distanceTo(this.playerPos);
          if (d <= range) {
            a.behavior = 'investigate';
            a.alertState = 'suspicious';
            // Walk cautiously toward a point ~15m short of the player
            const dirToPlayer = this.playerPos.clone().sub(a.pos).normalize();
            a.targetPos.copy(this.playerPos).addScaledVector(dirToPlayer, -18);
            a.stateTimer = 14 + Math.random() * 8;
            attracted++;
          }
        }
      }
      this.callbacks.onNotify(
        attracted > 0
          ? `Used ${item.callerLabel || item.name} — nearby wildlife is investigating`
          : `Used ${item.callerLabel || item.name}`,
        'info'
      );
      return;
    }

    // 2. Field Camera
    if (item.id === 'equip_camera') {
      if (this.shotCooldown > 0) return;
      this.shotCooldown = 0.8;
      audioEngine.playCameraShutter();
      const target = this.findAnimalInCrosshair(160);
      if (target) {
        this.callbacks.onMissionEvent({ type: 'photograph_species', speciesId: target.spec.id });
        const region = getRegionAt(target.pos.x, target.pos.z)?.name || 'Wilderness';
        this.callbacks.onSightingLogged({
          id: `sight_${Date.now()}`,
          speciesId: target.spec.id,
          x: target.pos.x,
          z: target.pos.z,
          timestamp: this.formatTime(this.savedState.timeOfDayMinutes),
          regionName: region,
        });
        this.callbacks.onNotify(`Photographed ${target.spec.name} (${Math.round(target.pos.distanceTo(this.playerPos))}m)!`, 'success');
      } else {
        this.callbacks.onNotify('Photo snapped — frame an animal in the viewfinder for mission credit.', 'info');
      }
      return;
    }

    // 3. Consumables
    if (item.category === 'consumable') {
      if (this.getInventoryQty(item.id) <= 0) {
        this.callbacks.onNotify(`No ${item.name} remaining.`, 'warn');
        return;
      }
      this.callbacks.onConsumeItem(item.id, 1);
      if (item.id === 'cons_scent_eliminator') {
        this.scentMaskedTimer = 300;
        this.callbacks.onNotify('Scent Eliminator applied (-70% scent range for 5 min).', 'success');
      } else {
        this.stamina = 100;
        this.staminaBoostTimer = 180;
        this.callbacks.onNotify('Stamina restored & recovery boosted!', 'success');
      }
      return;
    }

    // 4. Firearms
    if (item.category !== 'weapon') return;
    if (this.shotCooldown > 0 || this.reloadLockTimer > 0) return;

    const isShotgun = item.caliber === '12 Gauge';
    const curMag = this.magCounts[item.id] ?? (item.magSize || 4);
    if (curMag <= 0) {
      this.triggerManualReload();
      return;
    }

    const ammoId = isShotgun
      ? this.savedState.equippedShotgunAmmoId
      : this.savedState.equippedRifleAmmoId;
    const ammo = ITEM_MAP[ammoId];

    this.magCounts[item.id] = curMag - 1;
    this.shotCooldown = isShotgun ? 0.38 : 1.05;
    this.weaponRig.triggerShoot(!isShotgun);
    audioEngine.playGunshot(isShotgun ? 'shotgun' : 'rifle');
    if (!isShotgun) audioEngine.playBoltCycle();

    // Camera recoil kick
    this.pitch = THREE.MathUtils.clamp(this.pitch + (isShotgun ? 0.042 : 0.028), -1.42, 1.42);
    this.yaw += (Math.random() - 0.5) * 0.012;

    // Alert all wildlife within gunshot acoustic radius
    const shotPos = this.playerPos.clone();
    for (const a of this.animals) {
      if (a.health <= 0) continue;
      const dist = a.pos.distanceTo(shotPos);
      if (dist < 175) {
        a.alertState = 'spooked';
        a.suspicion = 1;
        this.makeAnimalFleeFrom(a, shotPos);
      }
    }

    // Ballistics Raycast (1 bullet for rifle/slug, N pellets with choke spread for buck/birdshot)
    const pellets = ammo?.pellets || 1;
    const spreadRad = pellets > 1 ? (ammoId === 'ammo_12g_birdshot' ? 0.045 : 0.032) : this.isAiming ? 0.0008 : 0.015;
    let anyVitalHit = false;
    let hitRegistered = false;

    const maxRange = item.effectiveRange ? item.effectiveRange * 1.45 : 320;
    this._dirFwd.set(0, 0, -1).applyEuler(this.camera.rotation);
    this._dirRight.set(1, 0, 0).applyEuler(this.camera.rotation);
    this._dirUp.set(0, 1, 0).applyEuler(this.camera.rotation);

    // Pre-cull hit meshes by distance & wide view cone for fast raycasting
    const hitMeshesAll: { obj: THREE.Object3D; animal: AnimalInstance; zone: AnatomicalZone }[] = [];
    for (const a of this.animals) {
      if (a.health <= 0) continue;
      this._v2.copy(a.pos).sub(this.camera.position);
      const distSq = this._v2.lengthSq();
      if (distSq > maxRange * maxRange) continue;
      const invLen = 1 / (Math.sqrt(distSq) || 1);
      if (this._v2.dot(this._dirFwd) * invLen < 0.88) continue;
      for (const hm of a.rig.hitMeshes) {
        hitMeshesAll.push({ obj: hm.mesh, animal: a, zone: hm.zone });
      }
    }
    const candidateObjs = hitMeshesAll.map((h) => h.obj);

    for (let p = 0; p < pellets; p++) {
      const dir = this._v3
        .copy(this._dirFwd)
        .addScaledVector(this._dirRight, (Math.random() - 0.5) * 2 * spreadRad)
        .addScaledVector(this._dirUp, (Math.random() - 0.5) * 2 * spreadRad)
        .normalize();

      this._raycaster.set(this.camera.position, dir);
      this._raycaster.far = maxRange;

      const intersects = candidateObjs.length > 0 ? this._raycaster.intersectObjects(candidateObjs, false) : [];
      if (intersects.length > 0) {
        const hit = intersects[0];
        const meta = hitMeshesAll.find((h) => h.obj === hit.object);
        if (!meta) continue;
        hitRegistered = true;
        const distM = hit.distance;
        const a = meta.animal;

        const zoneMult: Record<AnatomicalZone, number> = {
          brain: 4.5,
          heart: 4.2,
          spine: 3.4,
          neck: 2.8,
          lungs: 2.2,
          liver: 1.65,
          flesh: 0.55,
          limb: 0.42,
        };
        const isVital = meta.zone === 'brain' || meta.zone === 'heart' || meta.zone === 'lungs' || meta.zone === 'spine' || meta.zone === 'neck' || meta.zone === 'liver';
        if (isVital) anyVitalHit = true;

        const basePerPellet = (item.baseDamage || 110) / Math.max(1, pellets * 0.55);
        const rangeFalloff = Math.max(0.2, 1 - distM / ((item.effectiveRange || 220) * 1.45));
        const classRatio = (ammo?.ammoClass?.[1] || 2) >= a.spec.classLevel ? 1.0 : 0.6;
        const dmg = basePerPellet * zoneMult[meta.zone] * rangeFalloff * classRatio;

        const localEntry = a.rig.root.worldToLocal(hit.point.clone());
        const localExit = localEntry.clone().addScaledVector(dir, 0.25);

        a.hits.push({
          zone: meta.zone,
          weaponId: item.id,
          weaponName: item.name,
          ammoId: ammo?.id || 'ammo_243_soft',
          ammoName: ammo?.name || 'Standard',
          distanceM: Math.round(distM),
          damage: Math.round(dmg),
          isVital,
          entryLocal: [localEntry.x, localEntry.y, localEntry.z],
          exitLocal: [localExit.x, localExit.y, localExit.z],
          timestamp: Date.now(),
        });

        a.lastShotDir.copy(dir);

        // Timed bleed-out survival window (flying birds drop out of the sky immediately when hit!)
        let hitCollapseSec = 7.0;
        let bleedRateLabel: 'Light' | 'Medium' | 'Vital' = 'Light';
        let dropSpacingM = 1.2;

        if (a.spec.category === 'bird' && a.behavior === 'fly') {
          hitCollapseSec = 0.04;
          bleedRateLabel = isVital ? 'Vital' : 'Medium';
          dropSpacingM = 0.8;
        } else if (meta.zone === 'brain') {
          hitCollapseSec = 0.05 + Math.random() * 0.35;
          bleedRateLabel = 'Vital';
          dropSpacingM = 0.6;
        } else if (meta.zone === 'heart') {
          hitCollapseSec = 0.2 + Math.random() * 0.78;
          bleedRateLabel = 'Vital';
          dropSpacingM = 0.65;
        } else if (isVital) {
          hitCollapseSec = 3.0 + Math.random() * 2.0;
          bleedRateLabel = 'Vital';
          dropSpacingM = 0.9;
        } else {
          hitCollapseSec = 7.0;
          bleedRateLabel = 'Medium';
          dropSpacingM = 1.25;
        }

        a.woundCollapseTimer =
          a.woundCollapseTimer === null ? hitCollapseSec : Math.min(a.woundCollapseTimer, hitCollapseSec);
        a.bleedDropDistM = Math.min(a.bleedDropDistM, dropSpacingM);
        a.bleedPerSec = Math.max(a.bleedPerSec, isVital ? 28 : 14);
        a.health = Math.max(1, a.health - Math.min(dmg, 60));

        // Immediate arterial/wound blood splash at impact site (ground height if airborne)
        if (a.flyAltitude < 2) {
          this.createTrackEvidence(
            'blood',
            a.spec.id,
            a.gender,
            a.id,
            a.pos.x,
            a.pos.z,
            a.headingRad,
            bleedRateLabel
          );
          a.lastBloodPos.copy(a.pos);
        }

        if (a.woundCollapseTimer <= 0.08 && !a.ragdoll) {
          a.health = 0;
          this.collapseAnimalToRagdoll(a, dir);
        }
      }
    }

    this.callbacks.onTimeTick(this.savedState.timeOfDayMinutes, 0, true, anyVitalHit);

    if (hitRegistered) {
      this.callbacks.onNotify(
        anyVitalHit ? 'Vital organ hit — heavy blood trail! Follow sign with TAB.' : 'Wounded hit — follow blood trail!',
        anyVitalHit ? 'success' : 'info'
      );
    }
  }

  private collapseAnimalToRagdoll(a: AnimalInstance, impulseDir: THREE.Vector3) {
    a.behavior = 'dead';
    a.flyAltitude = 0;
    a.shadowPlane.visible = false;
    a.ragdoll = createArticulatedRagdoll(
      a.pos,
      a.headingRad,
      a.spec.bodyScale,
      impulseDir
    );
  }

  private makeAnimalFleeFrom(a: AnimalInstance, threatPos: THREE.Vector3) {
    const away = a.pos.clone().sub(threatPos);
    away.y = 0;
    if (away.lengthSq() < 0.1) away.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    away.normalize();
    const fleeDist = 85 + Math.random() * 55;
    if (!a.spec.canFly && !a.spec.canSwim) {
      this.pickDryTarget(a.pos.x, a.pos.z, away.x, away.z, fleeDist, a.targetPos);
    } else {
      a.targetPos.copy(a.pos).addScaledVector(away, fleeDist);
    }
    if (a.spec.canFly) {
      a.behavior = 'fly';
      a.flyAltitude = Math.max(a.flyAltitude, 0.5);
    } else {
      a.behavior = 'flee';
    }
    a.stateTimer = 8 + Math.random() * 5;
  }

  private findAnimalInCrosshair(maxDist: number, strictDirectAim = false): AnimalInstance | null {
    this._dirFwd.set(0, 0, -1).applyEuler(this.camera.rotation);
    if (strictDirectAim) {
      const hitMeshesAll: { obj: THREE.Object3D; animal: AnimalInstance }[] = [];
      for (const a of this.animals) {
        if (a.health <= 0) continue;
        this._v2
          .set(a.pos.x, a.pos.y + 0.65 * a.spec.bodyScale, a.pos.z)
          .sub(this.camera.position);
        const distSq = this._v2.lengthSq();
        if (distSq > (maxDist + 2) * (maxDist + 2)) continue;
        const invLen = 1 / (Math.sqrt(distSq) || 1);
        const minDot = distSq < 64 ? 0.72 : 0.94;
        if (this._v2.dot(this._dirFwd) * invLen < minDot) continue;
        for (const hm of a.rig.hitMeshes) {
          hitMeshesAll.push({ obj: hm.mesh, animal: a });
        }
      }
      if (hitMeshesAll.length === 0) return null;
      this._raycaster.set(this.camera.position, this._dirFwd);
      this._raycaster.far = maxDist;
      const intersects = this._raycaster.intersectObjects(
        hitMeshesAll.map((h) => h.obj),
        false
      );
      if (intersects.length === 0) return null;
      const hit = intersects[0];
      if (hit.distance > maxDist) return null;
      // Confirm line-of-sight isn't blocked by terrain hill
      const steps = Math.min(12, Math.max(3, Math.floor(hit.distance / 6)));
      for (let s = 1; s < steps; s++) {
        const t = (s / steps) * hit.distance;
        const rx = this.camera.position.x + this._dirFwd.x * t;
        const ry = this.camera.position.y + this._dirFwd.y * t;
        const rz = this.camera.position.z + this._dirFwd.z * t;
        if (groundHeightAt(rx, rz) > ry + 0.15) return null;
      }
      return hitMeshesAll.find((h) => h.obj === hit.object)?.animal || null;
    }

    let best: AnimalInstance | null = null;
    let bestDot = 0.996;
    for (const a of this.animals) {
      if (a.health <= 0) continue;
      this._v2.set(a.pos.x, a.pos.y + 0.45 * a.spec.bodyScale, a.pos.z).sub(this.camera.position);
      const dist = this._v2.length();
      if (dist > maxDist || dist < 2) continue;
      this._v2.divideScalar(dist);
      const dot = this._dirFwd.dot(this._v2);
      if (dot > bestDot) {
        bestDot = dot;
        best = a;
      }
    }
    return best;
  }

  private buildHarvestPayload(a: AnimalInstance): HarvestData {
    const spec = a.spec;
    const firstHit = a.hits[0];
    const usedAmmo = firstHit ? ITEM_MAP[firstHit.ammoId] : null;
    const integrityBonus = usedAmmo?.ammoClass
      ? spec.classLevel >= usedAmmo.ammoClass[0] && spec.classLevel <= usedAmmo.ammoClass[1]
      : true;
    const quickKillBonus = a.hits.length <= 2 && a.hits.some((h) => h.isVital);

    const ageMult = a.ageStage === 'Legendary' ? 1.0 : a.ageStage === 'Mature' ? 0.86 : a.ageStage === 'Adult' ? 0.68 : 0.45;
    const rawTrophy = spec.maxTrophyScore * ageMult * (a.gender === 'Male' ? 0.95 : 0.62) * (0.9 + Math.random() * 0.12);
    const trophyScore = Number(rawTrophy.toFixed(1));
    const ratio = trophyScore / spec.maxTrophyScore;
    const trophyMedal: HarvestData['trophyMedal'] =
      ratio >= 0.91 ? 'Diamond' : ratio >= 0.78 ? 'Gold' : ratio >= 0.62 ? 'Silver' : ratio >= 0.45 ? 'Bronze' : 'None';

    const rarityMult = a.fur.rarity === 'Very Rare' ? 1.85 : a.fur.rarity === 'Rare' ? 1.45 : a.fur.rarity === 'Uncommon' ? 1.15 : 1.0;
    const bonusMult = (integrityBonus ? 1.25 : 0.8) * (quickKillBonus ? 1.15 : 1.0);
    const cashValue = Math.round(spec.baseCashReward * ratio * rarityMult * bonusMult + 90);
    const taxidermyCost = Math.round(spec.baseCashReward * 0.65 + 140);

    const region = getRegionAt(a.pos.x, a.pos.z)?.name || 'Open Wilderness';

    return {
      id: `harv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      speciesId: spec.id,
      speciesName: spec.name,
      gender: a.gender,
      ageStage: a.ageStage,
      weightKg: a.weightKg,
      furName: a.fur.name,
      furRarity: a.fur.rarity,
      furVariation: a.fur,
      trophyScore,
      trophyMedal,
      antlerSeed: a.antlerSeed,
      antlerScale: a.antlerScale,
      cashValue,
      taxidermyCost,
      hits: a.hits,
      harvestedAtTime: this.formatTime(this.savedState.timeOfDayMinutes),
      regionName: region,
      integrityBonus,
      quickKillBonus,
    };
  }

  private formatTime(minutes: number): string {
    const m = Math.floor(minutes) % 1440;
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  private updatePlayer(dt: number) {
    if (this.uiBlocked) return;

    this.shotCooldown = Math.max(0, this.shotCooldown - dt);
    this.reloadLockTimer = Math.max(0, this.reloadLockTimer - dt);
    this.scentMaskedTimer = Math.max(0, this.scentMaskedTimer - dt);
    this.staminaBoostTimer = Math.max(0, this.staminaBoostTimer - dt);

    if (this.phoneOpen) {
      const turnInput = (this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('ArrowRight') ? 1 : 0);
      const pitchInput = (this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('ArrowDown') ? 1 : 0);
      if (turnInput !== 0) this.yaw += turnInput * 1.9 * dt;
      if (pitchInput !== 0) this.pitch = THREE.MathUtils.clamp(this.pitch + pitchInput * 1.4 * dt, -1.42, 1.42);
    }

    const forwardInput = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const strafeInput = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const wantsSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
      forwardInput > 0 &&
      !this.isCrouching &&
      !this.isAiming;

    if (this.sprintExhausted && this.stamina >= 20) {
      this.sprintExhausted = false;
    }

    this.isSprinting = wantsSprint && !this.sprintExhausted && this.stamina > 0;
    if (this.isSprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 8.0);
      if (this.stamina <= 0) {
        this.sprintExhausted = true;
        this.isSprinting = false;
      }
    } else {
      const regen = this.staminaBoostTimer > 0 ? 28 : 13.5;
      this.stamina = Math.min(100, this.stamina + dt * regen);
      if (this.sprintExhausted && this.stamina >= 20) {
        this.sprintExhausted = false;
      }
    }

    const moveSpeed = this.isSprinting ? 6.2 : this.isCrouching ? 2.4 : this.isAiming ? 2.5 : 4.2;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    this._v1.set(0, 0, 0);
    if (forwardInput !== 0 || strafeInput !== 0) {
      this._v1.x = -sinY * forwardInput + cosY * strafeInput;
      this._v1.z = -cosY * forwardInput - sinY * strafeInput;
      this._v1.normalize().multiplyScalar(moveSpeed);
      this.swayPhase += dt * (this.isSprinting ? 7.4 : this.isCrouching ? 4.8 : 7.0);
    }

    const nextX = this.playerPos.x + this._v1.x * dt;
    const nextZ = this.playerPos.z + this._v1.z * dt;

    // Bridge & floor detection (computed before horizontal depth check so bridges cross rivers cleanly)
    const bridgeZ = 128 + Math.sin(-25 * 0.014) * 38 + Math.cos(-25 * 0.007) * 22;
    const isOnBridgeAt = (x: number, z: number) => Math.abs(x + 25) < 2.6 && Math.abs(z - bridgeZ) < 13.5;

    // Collisions with Lodge walls, regional Outposts, trees, water depth limit (0.85m), and world boundary
    let blockedX = false;
    let blockedZ = false;
    this.waterDepthWarn = false;
    const pr = 0.42;

    for (const c of this.lodge.colliders) {
      if (nextX + pr > c.minX && nextX - pr < c.maxX && this.playerPos.z + pr > c.minZ && this.playerPos.z - pr < c.maxZ) {
        blockedX = true;
      }
      if (this.playerPos.x + pr > c.minX && this.playerPos.x - pr < c.maxX && nextZ + pr > c.minZ && nextZ - pr < c.maxZ) {
        blockedZ = true;
      }
    }

    for (const c of this.world.outpostColliders) {
      if (nextX + pr > c.minX && nextX - pr < c.maxX && this.playerPos.z + pr > c.minZ && this.playerPos.z - pr < c.maxZ) {
        blockedX = true;
      }
      if (this.playerPos.x + pr > c.minX && this.playerPos.x - pr < c.maxX && nextZ + pr > c.minZ && nextZ - pr < c.maxZ) {
        blockedZ = true;
      }
    }

    for (const tree of this.world.treeObstacles) {
      if (Math.hypot(nextX - tree.x, this.playerPos.z - tree.z) < tree.radius + pr) blockedX = true;
      if (Math.hypot(this.playerPos.x - tree.x, nextZ - tree.z) < tree.radius + pr) blockedZ = true;
    }

    // Walkable shallow water up to 0.85m depth (prevent wading into deep lake/river center)
    const WADE_MAX_DEPTH = 0.85;
    const curFloor = groundHeightAt(this.playerPos.x, this.playerPos.z);
    if (!isOnBridgeAt(nextX, this.playerPos.z)) {
      const hx = groundHeightAt(nextX, this.playerPos.z);
      if (hx < WATER_LEVEL - WADE_MAX_DEPTH && hx < curFloor) {
        blockedX = true;
        this.waterDepthWarn = true;
      }
    }
    if (!isOnBridgeAt(this.playerPos.x, nextZ)) {
      const hz = groundHeightAt(this.playerPos.x, nextZ);
      if (hz < WATER_LEVEL - WADE_MAX_DEPTH && hz < curFloor) {
        blockedZ = true;
        this.waterDepthWarn = true;
      }
    }

    if (!blockedX && Math.hypot(nextX, this.playerPos.z) < PLAYABLE_RADIUS) {
      this.playerPos.x = nextX;
    }
    if (!blockedZ && Math.hypot(this.playerPos.x, nextZ) < PLAYABLE_RADIUS) {
      this.playerPos.z = nextZ;
    }

    // Distance tracked
    const moved = this._v1.length() * dt;
    this.distSinceLastSave += moved;

    // Jump & Gravity
    if (this.keys.has('Space') && this.isGrounded) {
      this.playerVel.y = 6.2;
      this.isGrounded = false;
    }
    this.playerVel.y -= 17.5 * dt;
    this.playerPos.y += this.playerVel.y * dt;

    // Bridge height check over Mossbrook River & Outpost timber platforms (true terrain floor allows shallow wading)
    const onBridge = isOnBridgeAt(this.playerPos.x, this.playerPos.z);
    const lodgeFloor = this.lodge.getFloorHeight(this.playerPos.x, this.playerPos.z);
    let outpostFloor: number | null = null;
    for (const opf of this.world.outpostFloors) {
      if (
        this.playerPos.x >= opf.minX &&
        this.playerPos.x <= opf.maxX &&
        this.playerPos.z >= opf.minZ &&
        this.playerPos.z <= opf.maxZ
      ) {
        outpostFloor = opf.y;
        break;
      }
    }
    const groundY =
      lodgeFloor !== null
        ? lodgeFloor
        : outpostFloor !== null
        ? outpostFloor
        : onBridge
        ? WATER_LEVEL + 1.32
        : groundHeightAt(this.playerPos.x, this.playerPos.z);

    const eyeH = this.isCrouching ? 1.05 : 1.68;
    const targetEyeY = groundY + eyeH;
    if (this.playerPos.y <= targetEyeY) {
      this.playerPos.y = THREE.MathUtils.lerp(this.playerPos.y, targetEyeY, 1 - Math.exp(-16 * dt));
      this.playerVel.y = 0;
      this.isGrounded = true;
    }

    // Footstep Audio (splashes when wading in water)
    this.stepDistAccum += this.playerPos.distanceTo(this.lastFootstepPos);
    this.lastFootstepPos.copy(this.playerPos);
    const stepSpacing = this.isSprinting ? 2.4 : this.isCrouching ? 1.4 : 1.85;
    if (this.stepDistAccum > stepSpacing && this.isGrounded) {
      this.stepDistAccum = 0;
      const surf =
        lodgeFloor !== null || outpostFloor !== null
          ? 'wood'
          : groundY < WATER_LEVEL - 0.04
          ? 'water'
          : getSurfaceTypeAt(this.playerPos.x, this.playerPos.z);
      audioEngine.playFootstep(surf === 'mud' ? 'grass' : surf, this.isSprinting);
    }

    // Camera position & vertical-only stride head-bob (zero left/right lateral sway or camera roll)
    this.camera.position.copy(this.playerPos);
    if (moved > 0.01 && this.isGrounded) {
      const adsSteady = 1 - this.weaponRig.getAdsBlend() * 0.92;
      const bobYMag = (this.isSprinting ? 0.038 : this.isCrouching ? 0.01 : 0.018) * adsSteady;
      const bobY = Math.abs(Math.sin(this.swayPhase)) * bobYMag;
      this.camera.position.y += bobY;
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    const baseFov = this.savedState.settings.fov;
    const targetFov = this.isAiming
      ? this.getActiveItem()?.caliber === '12 Gauge'
        ? baseFov * 0.72
        : baseFov / Math.max(1.5, this.aimZoom * 0.62)
      : this.isSprinting
      ? baseFov + 3.5
      : baseFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-12 * dt));
      this.camera.updateProjectionMatrix();
    }

    this.weaponRig.update(dt, this._v1.length(), this.isSprinting, this.isCrouching, this.swayPhase);

    // Region Discovery Check
    const reg = getRegionAt(this.playerPos.x, this.playerPos.z);
    if (reg && !this.savedState.discoveredRegions.includes(reg.id)) {
      this.callbacks.onMissionEvent({ type: 'discover_region', regionId: reg.id });
    }
  }

  private updateAnimals(dt: number) {
    this._frameTick++;

    // Periodic distant wildlife calls so players can track game by ear across the reserve
    this.ambientCallTimer -= dt;
    if (this.ambientCallTimer <= 0) {
      this.ambientCallTimer = 6.2 + Math.random() * 5.0;
      const nearby = this.animals.filter((a) => {
        if (a.health <= 0 || a.alertState === 'spooked') return false;
        const d = a.pos.distanceTo(this.playerPos);
        return d > 18 && d < 160;
      });
      if (nearby.length > 0) {
        const pick = nearby[Math.floor(Math.random() * nearby.length)];
        audioEngine.playDistantAnimalCall(pick.spec.id, pick.pos.distanceTo(this.playerPos));
      }
    }

    const windRad = (this.weather.windDirectionDeg * Math.PI) / 180;
    const windVecX = Math.sin(windRad);
    const windVecZ = -Math.cos(windRad);
    const scentFactor = this.scentMaskedTimer > 0 ? 0.3 : 1.0;
    const drawLimit = Math.max(105, this.savedState.settings.drawDistance + 22);
    const shadowsEnabled =
      !this.isSoftwareGl &&
      this.savedState.settings.shadows &&
      this.savedState.settings.shadowQuality !== 'off' &&
      this.savedState.settings.quality !== 'low';
    this._dirFwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));

    // Advance cohesive V-formation sky flocks along scenic routes across trails, meadows & lakes
    for (const fl of this.skyFlocks) {
      const fdx = fl.target.x - fl.pos.x;
      const fdz = fl.target.z - fl.pos.z;
      const fdist = Math.hypot(fdx, fdz);
      if (fdist < 14) {
        const nextWaypoints = [
          { x: 0, z: -25 },
          { x: 145, z: -135 },
          { x: -75, z: -65 },
          { x: 65, z: 58 },
          { x: -125, z: 105 },
          { x: 25, z: -260 },
          { x: -160, z: -115 },
        ];
        const pick = nextWaypoints[Math.floor(Math.random() * nextWaypoints.length)];
        fl.target.set(
          pick.x + (Math.random() - 0.5) * 35,
          0,
          pick.z + (Math.random() - 0.5) * 35
        );
        fl.altitude = 11.5 + Math.random() * 7.5;
      } else {
        const desiredH = Math.atan2(fdx, fdz);
        let diff = desiredH - fl.headingRad;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        fl.headingRad += diff * Math.min(1, dt * 1.4);
        fl.pos.x += Math.sin(fl.headingRad) * fl.speed * dt;
        fl.pos.z += Math.cos(fl.headingRad) * fl.speed * dt;
      }
    }

    for (let idx = 0; idx < this.animals.length; idx++) {
      const a = this.animals[idx];
      if (a.harvested) continue;

      if (a.health <= 0 && a.ragdoll) {
        a.deadMinutesAgo += dt * 0.25;
        a.animPhase += dt;
        const curFloorY = groundHeightAt(a.pos.x, a.pos.z);

        // If duck/animal died over water too deep to reach, float on surface & gently wash ashore!
        if (curFloorY < WATER_LEVEL - 0.3 && a.pos.y <= WATER_LEVEL + 0.35) {
          a.ragdoll.settled = true;
          if (!a.washTargetPos) {
            a.washTargetPos = this.findNearestReachableShore(a.pos.x, a.pos.z);
          }
          if (a.washTargetPos) {
            const wdx = a.washTargetPos.x - a.pos.x;
            const wdz = a.washTargetPos.z - a.pos.z;
            const wDist = Math.hypot(wdx, wdz);
            if (wDist > 0.6) {
              const driftSpeed = 2.4;
              a.pos.x += (wdx / wDist) * Math.min(wDist, driftSpeed * dt);
              a.pos.z += (wdz / wDist) * Math.min(wDist, driftSpeed * dt);
            }
          }
          a.pos.y = WATER_LEVEL - 0.03 + Math.sin(a.animPhase * 2.2) * 0.025;
          a.rig.root.position.copy(a.pos);
          a.rig.root.rotation.set(0, a.headingRad, Math.PI * 0.44, 'YXZ');
        } else {
          a.ragdoll.update(dt, a.rig);
          a.pos.copy(a.rig.root.position);
        }

        const dDead = a.pos.distanceTo(this.playerPos);
        a.rig.root.visible = dDead < drawLimit;
        a.rig.setCastShadow(shadowsEnabled && dDead < 46);
        continue;
      }

      // Bleed-out & timed wound collapse progression (heart 0-1s, vital 3-5s, non-vital 7s)
      if (a.woundCollapseTimer !== null) {
        a.woundCollapseTimer -= dt;
        a.health = Math.max(1, a.health - a.bleedPerSec * dt);
        if (a.flyAltitude < 2 && a.pos.distanceTo(a.lastBloodPos) >= a.bleedDropDistM) {
          a.lastBloodPos.copy(a.pos);
          const hasVital = a.hits.some((h) => h.isVital);
          this.createTrackEvidence(
            'blood',
            a.spec.id,
            a.gender,
            a.id,
            a.pos.x + (Math.random() - 0.5) * 0.16,
            a.pos.z + (Math.random() - 0.5) * 0.16,
            a.headingRad,
            hasVital ? 'Vital' : 'Medium'
          );
        }
        if (a.woundCollapseTimer <= 0) {
          a.health = 0;
          if (a.flyAltitude < 2) {
            this.createTrackEvidence(
              'blood',
              a.spec.id,
              a.gender,
              a.id,
              a.pos.x,
              a.pos.z,
              a.headingRad,
              'Vital'
            );
          }
          this.collapseAnimalToRagdoll(a, a.lastShotDir);
          continue;
        }
      }

      a.animPhase += dt;
      a.stateTimer -= dt;

      // Cohesive sky flock members fly tightly in V formation around their shared leader
      if (a.skyPatrol && a.flockId) {
        const fl = this.skyFlocks.find((f) => f.id === a.flockId);
        if (fl) {
          const slot = a.flockSlot || 0;
          const rank = Math.ceil(slot / 2);
          const sideSign = slot % 2 === 1 ? -1 : 1;
          const offBack = rank * 3.1;
          const offSide = slot === 0 ? 0 : sideSign * rank * 2.7;
          const fwdX = Math.sin(fl.headingRad);
          const fwdZ = Math.cos(fl.headingRad);
          const sideX = Math.cos(fl.headingRad);
          const sideZ = -Math.sin(fl.headingRad);
          a.targetPos.set(
            fl.pos.x - fwdX * offBack + sideX * offSide,
            0,
            fl.pos.z - fwdZ * offBack + sideZ * offSide
          );
          a.flyTargetAlt = fl.altitude + (slot === 0 ? 0 : (slot % 3) * 0.45);
          a.behavior = 'fly';
        }
      }

      // Sensory Perception (Player Distance, Footsteps, Visibility, Wind Scent Cone)
      const distToPlayer = a.pos.distanceTo(this.playerPos);
      if (!a.skyPatrol) {
        const visMult =
          (this.weather.condition === 'fog' ? 0.55 : this.weather.condition === 'storm' ? 0.6 : 1.0) *
          (this.isCrouching ? 0.62 : 1.0);
        const noiseRange = this.isSprinting ? 78 : this.isCrouching ? 16 : 36;
        const moveNoise = this.keys.size > 0 && distToPlayer < noiseRange;

        // Check if animal is DOWNWIND of player (wind blows FROM player TOWARD animal)
        const toAnimalX = (a.pos.x - this.playerPos.x) / Math.max(1, distToPlayer);
        const toAnimalZ = (a.pos.z - this.playerPos.z) / Math.max(1, distToPlayer);
        const downwindDot = toAnimalX * windVecX + toAnimalZ * windVecZ;
        const smellDist = a.spec.smellRange * scentFactor * (0.6 + this.weather.windSpeedMs * 0.08);
        const smelledPlayer = downwindDot > 0.55 && distToPlayer < smellDist;

        const sawPlayer = distToPlayer < a.spec.sightRange * visMult;

        if (smelledPlayer || (moveNoise && distToPlayer < 26) || (sawPlayer && !this.isCrouching && distToPlayer < 32)) {
          a.suspicion = Math.min(1, a.suspicion + dt * (smelledPlayer ? 0.85 : 0.45));
        } else {
          a.suspicion = Math.max(0, a.suspicion - dt * 0.14);
        }

        if (a.suspicion >= 0.92 && a.alertState !== 'spooked') {
          a.alertState = 'spooked';
          this.makeAnimalFleeFrom(a, this.playerPos);
          if (Math.random() < 0.35 && distToPlayer < 160) {
            audioEngine.playDistantAnimalCall(a.spec.id, distToPlayer);
          }
        } else if (a.suspicion >= 0.4 && a.alertState === 'calm') {
          a.alertState = 'suspicious';
          a.behavior = 'alert';
          a.stateTimer = 4.5;
        } else if (a.suspicion < 0.15 && a.alertState !== 'calm' && a.behavior !== 'flee' && a.behavior !== 'fly') {
          a.alertState = 'calm';
        }
      }

      // Behavior State Machine Transitions
      if (a.stateTimer <= 0 && !a.skyPatrol) {
        if (a.alertState === 'spooked') {
          a.alertState = 'calm';
          a.suspicion = 0.1;
        }
        const roll = Math.random();
        if (a.spec.category === 'bird' && a.spec.canSwim && isWaterAt(a.pos.x, a.pos.z)) {
          a.behavior = roll < 0.65 ? 'swim' : 'idle';
          a.stateTimer = 5 + Math.random() * 6;
          a.targetPos.set(
            a.homePos.x + (Math.random() - 0.5) * 32,
            WATER_LEVEL,
            a.homePos.z + (Math.random() - 0.5) * 32
          );
        } else if (roll < 0.36) {
          a.behavior = 'walk';
          a.stateTimer = 5 + Math.random() * 7;
          if (!a.spec.canSwim) {
            this.pickDryTarget(
              a.homePos.x,
              a.homePos.z,
              Math.random() - 0.5,
              Math.random() - 0.5,
              14 + Math.random() * 24,
              a.targetPos
            );
          } else {
            a.targetPos.set(
              THREE.MathUtils.clamp(a.homePos.x + (Math.random() - 0.5) * 58, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20),
              0,
              THREE.MathUtils.clamp(a.homePos.z + (Math.random() - 0.5) * 58, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20)
            );
          }
        } else if (roll < 0.65) {
          a.behavior = 'eat';
          a.stateTimer = 4 + Math.random() * 6;
          if (Math.random() < 0.25) {
            this.createTrackEvidence('feeding', a.spec.id, a.gender, a.id, a.pos.x, a.pos.z, a.headingRad);
          }
        } else if (roll < 0.8) {
          a.behavior = 'groom';
          a.stateTimer = 3.5 + Math.random() * 4;
        } else if (roll < 0.9) {
          a.behavior = 'sleep';
          a.stateTimer = 6 + Math.random() * 8;
          this.createTrackEvidence('resting', a.spec.id, a.gender, a.id, a.pos.x, a.pos.z, a.headingRad);
        } else {
          a.behavior = 'idle';
          a.stateTimer = 3 + Math.random() * 4;
        }
      }

      // Movement (with proactive shoreline & water avoidance for terrestrial species)
      let speed = 0;
      if (a.behavior === 'walk' || a.behavior === 'investigate') speed = a.spec.walkSpeed;
      else if (a.behavior === 'swim') speed = a.spec.swimSpeed || 2.0;
      else if (a.behavior === 'flee' || a.behavior === 'run') speed = a.spec.runSpeed * (a.health < 50 ? 0.65 : 1);
      else if (a.behavior === 'fly') speed = a.spec.flySpeed || 15;

      if (speed > 0) {
        const dx = a.targetPos.x - a.pos.x;
        const dz = a.targetPos.z - a.pos.z;
        const distT = Math.hypot(dx, dz);
        if (distT > (a.skyPatrol ? 0.5 : 1.2)) {
          const desiredHeading = Math.atan2(dx, dz);
          let diff = desiredHeading - a.headingRad;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          a.headingRad += diff * Math.min(1, dt * (a.skyPatrol ? 3.2 : 4.5));

          // Smart lookahead water avoidance so deer/boar/fox/wolves steer cleanly around lakes & rivers
          if (a.behavior !== 'fly' && !a.spec.canSwim) {
            const lookNear = Math.max(1.8, speed * dt * 3.5);
            const lookFar = Math.max(5.5, speed * 1.1);
            const nearX = a.pos.x + Math.sin(a.headingRad) * lookNear;
            const nearZ = a.pos.z + Math.cos(a.headingRad) * lookNear;
            const farX = a.pos.x + Math.sin(a.headingRad) * lookFar;
            const farZ = a.pos.z + Math.cos(a.headingRad) * lookFar;

            if (!this.isDryLand(nearX, nearZ) || !this.isDryLand(farX, farZ)) {
              const turnOffsets = [0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.85, -1.85, 2.45, -2.45, Math.PI];
              for (const off of turnOffsets) {
                const cand = a.headingRad + off;
                const cx1 = a.pos.x + Math.sin(cand) * lookNear;
                const cz1 = a.pos.z + Math.cos(cand) * lookNear;
                const cx2 = a.pos.x + Math.sin(cand) * lookFar;
                const cz2 = a.pos.z + Math.cos(cand) * lookFar;
                if (this.isDryLand(cx1, cz1) && this.isDryLand(cx2, cz2)) {
                  a.headingRad = cand;
                  a.targetPos.set(
                    THREE.MathUtils.clamp(a.pos.x + Math.sin(cand) * 28, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20),
                    0,
                    THREE.MathUtils.clamp(a.pos.z + Math.cos(cand) * 28, -PLAYABLE_RADIUS + 20, PLAYABLE_RADIUS - 20)
                  );
                  break;
                }
              }
            }
          }

          const moveStep = a.skyPatrol ? Math.min(distT, (speed + 2.5) * dt) : speed * dt;
          const nx = a.pos.x + Math.sin(a.headingRad) * moveStep;
          const nz = a.pos.z + Math.cos(a.headingRad) * moveStep;

          if (a.behavior === 'fly' || a.spec.canSwim || this.isDryLand(nx, nz)) {
            a.pos.x = THREE.MathUtils.clamp(nx, -PLAYABLE_RADIUS + 15, PLAYABLE_RADIUS - 15);
            a.pos.z = THREE.MathUtils.clamp(nz, -PLAYABLE_RADIUS + 15, PLAYABLE_RADIUS - 15);
          } else {
            // Hard safety backup if right against a steep shoreline
            a.headingRad += Math.PI * 0.72;
            this.pickDryTarget(
              a.pos.x,
              a.pos.z,
              Math.sin(a.headingRad),
              Math.cos(a.headingRad),
              26,
              a.targetPos
            );
          }
        } else if (a.behavior === 'fly') {
          if (!a.skyPatrol) {
            a.behavior = 'idle';
            a.flyAltitude = 0;
            a.alertState = 'calm';
          }
        } else {
          a.stateTimer = 0;
        }

        // Stamp physical footprints as animal travels!
        if (a.behavior !== 'fly' && a.behavior !== 'swim' && a.pos.distanceTo(a.lastTrackPos) > 5.5) {
          a.lastTrackPos.copy(a.pos);
          this.createTrackEvidence('footprint', a.spec.id, a.gender, a.id, a.pos.x, a.pos.z, a.headingRad);
          if (Math.random() < 0.14) {
            this.createTrackEvidence('dropping', a.spec.id, a.gender, a.id, a.pos.x + 0.25, a.pos.z, a.headingRad);
          }
        }
      }

      if (a.behavior === 'fly') {
        const goalAlt = a.skyPatrol ? a.flyTargetAlt : 18;
        a.flyAltitude = THREE.MathUtils.lerp(a.flyAltitude, goalAlt, Math.min(1, dt * 1.4));
      } else {
        a.flyAltitude = Math.max(0, a.flyAltitude - dt * 6);
      }

      const gy = groundHeightAt(a.pos.x, a.pos.z);
      a.pos.y = (isWaterAt(a.pos.x, a.pos.z) && a.spec.canSwim && !a.skyPatrol ? WATER_LEVEL : gy) + a.flyAltitude;

      a.rig.root.position.copy(a.pos);
      a.rig.root.rotation.set(0, a.headingRad, 0);

      // Smart GPU/CPU culling: hide animals past view limit or well behind camera, & disable distant shadow casters
      const dirDot =
        ((a.pos.x - this.playerPos.x) * this._dirFwd.x + (a.pos.z - this.playerPos.z) * this._dirFwd.z) /
        Math.max(1, distToPlayer);
      const isVisibleToCam = distToPlayer < drawLimit && (distToPlayer < 45 || dirDot > -0.35);
      a.rig.root.visible = isVisibleToCam;
      a.rig.setCastShadow(shadowsEnabled && isVisibleToCam && distToPlayer < 52);

      a.shadowPlane.position.set(a.pos.x, gy + 0.04, a.pos.z);
      a.shadowPlane.visible = isVisibleToCam && a.flyAltitude < 8 && distToPlayer < 110;

      // Distance-based skeletal animation LOD for higher FPS without sacrificing foreground fluidity
      if (!isVisibleToCam) continue;
      const isFar = distToPlayer > 95 && a.behavior !== 'fly' && a.hits.length === 0 && a.alertState === 'calm';
      const isVeryFar = distToPlayer > 165;
      const shouldAnimate =
        !isFar || (isVeryFar ? (this._frameTick + idx) % 4 === 0 : (this._frameTick + idx) % 2 === 0);

      if (shouldAnimate) {
        const animDt = isVeryFar ? dt * 4 : isFar ? dt * 2 : dt;
        const headLookYaw =
          a.behavior === 'alert' ? Math.sin(a.animPhase * 1.4) * 0.35 : Math.sin(a.animPhase * 0.6) * 0.15;
        const isWounded = a.hits.length > 0;
        a.rig.applyAnimation(a.behavior, a.animPhase, animDt, headLookYaw, 0, isWounded);
      }
    }
  }

  private updateInteractionsAndTracking() {
    // 1. Update pooled tracking highlight rings when TAB is active (zero per-frame allocations)
    for (const r of this.trackingRingPool) {
      r.visible = false;
    }
    this.currentInspectedTrack = null;
    this.currentInteractAction = null;
    this.currentInteractPrompt = null;

    if (this.trackingActive) {
      let bestTrack: TrackEvidence | null = null;
      let bestScore = 0.94;
      let poolIdx = 0;
      this._dirFwd.set(0, 0, -1).applyEuler(this.camera.rotation);

      for (const tr of this.tracks) {
        const d = Math.hypot(tr.x - this.playerPos.x, tr.z - this.playerPos.z);
        if (d > 48) continue;

        let ring = this.trackingRingPool[poolIdx];
        if (!ring) {
          ring = new THREE.Mesh(this.trackingRingGeo, this.trackingRingMats.fresh);
          ring.rotation.x = -Math.PI / 2;
          this.trackingBeamGroup.add(ring);
          this.trackingRingPool.push(ring);
        }
        ring.material =
          tr.type === 'blood'
            ? this.trackingRingMats.blood
            : tr.inspected
            ? this.trackingRingMats.inspected
            : this.trackingRingMats.fresh;
        ring.position.set(tr.x, tr.y + 0.04, tr.z);
        ring.visible = true;
        poolIdx++;

        if (d < 9.5) {
          this._v2.set(tr.x, tr.y, tr.z).sub(this.camera.position).normalize();
          const dot = this._dirFwd.dot(this._v2);
          if (dot > bestScore) {
            bestScore = dot;
            bestTrack = tr;
          }
        }
      }

      if (bestTrack) {
        const ageDiff = Math.max(0, this.savedState.timeOfDayMinutes - bestTrack.createdAtGameMinutes);
        bestTrack.ageCategory = ageDiff < 5 ? 'Just Now' : ageDiff < 25 ? 'Fresh' : ageDiff < 90 ? 'Old' : 'Very Old';
        this.currentInspectedTrack = bestTrack;
        this.currentInteractPrompt = `[E] Inspect ${SPECIES_MAP[bestTrack.speciesId].name} ${bestTrack.type}`;
        this.currentInteractAction = () => {
          if (!bestTrack.inspected) {
            bestTrack.inspected = true;
            this.callbacks.onMissionEvent({ type: 'inspect_tracks' });
          }
          const dirDeg = Math.round(((bestTrack.headingRad * 180) / Math.PI + 360) % 360);
          this.callbacks.onNotify(
            `Inspected ${SPECIES_MAP[bestTrack.speciesId].name} (${bestTrack.gender}) — ${bestTrack.ageCategory}, heading ${dirDeg}°`,
            'success'
          );
        };
      }
    }

    // 2. Harvestable Dead Animals nearby ([E] HARVEST ANIMAL)
    for (const a of this.animals) {
      if (a.harvested || a.health > 0) continue;
      const dist = a.pos.distanceTo(this.playerPos);
      if (dist < 3.6) {
        this.currentInteractPrompt = `[E] HARVEST ${a.spec.name.toUpperCase()}`;
        this.currentInteractAction = () => {
          const payload = this.buildHarvestPayload(a);
          this.callbacks.onHarvestInteract(payload, a.id);
        };
        break;
      }
    }

    // 3. Lodge & Regional Outpost Interactive Objects (Shop, Taxidermy Stands & Plaques, Sleep)
    if (!this.currentInteractAction) {
      let bestDist = 3.2;
      if (this.lodge.isInsideLodge(this.playerPos.x, this.playerPos.z)) {
        for (const t of this.lodge.interactTargets) {
          const d = t.position.distanceTo(this.playerPos);
          if (d < bestDist) {
            bestDist = d;
            this.currentInteractPrompt = `[E] ${t.label}`;
            this.currentInteractAction = () => {
              if (t.type === 'shop') this.callbacks.onOpenShop();
              else if (t.type === 'taxidermy_slot') this.callbacks.onOpenTaxidermy(t.slotId);
              else if (t.type === 'sleep') this.callbacks.onSleepAdvance();
            };
          }
        }
      }
      for (const t of this.world.outpostInteractTargets) {
        const d = t.position.distanceTo(this.playerPos);
        if (d < bestDist) {
          bestDist = d;
          this.currentInteractPrompt = `[E] ${t.label}`;
          this.currentInteractAction = () => {
            if (t.type === 'shop') this.callbacks.onOpenShop();
            else if (t.type === 'sleep') this.callbacks.onSleepAdvance();
          };
        }
      }
    }

    // 4. Water depth boundary prompt when no higher-priority prompt is active
    if (!this.currentInteractPrompt && this.waterDepthWarn) {
      this.currentInteractPrompt = 'Water too deep to wade further';
    }

    // 5. Target Scan (Weapons: strictly direct aim within 70m max; Binoculars/Camera: tight reticle up to 120m)
    this.currentSpottedInfo = null;
    const item = this.getActiveItem();
    const isScopeWeapon = item?.category === 'weapon';
    const isOpticTool = item?.id === 'equip_binoculars' || item?.id === 'equip_camera';
    if (this.isAiming && this.weaponRig.getAdsBlend() > 0.25 && (isScopeWeapon || isOpticTool)) {
      const spotted = isScopeWeapon
        ? this.findAnimalInCrosshair(70, true)
        : this.findAnimalInCrosshair(120, false);
      if (spotted) {
        const distM = Math.round(spotted.pos.distanceTo(this.playerPos));
        this.currentSpottedInfo = {
          name: spotted.spec.name,
          gender: spotted.gender,
          distanceM: distM,
          alertState: spotted.alertState,
          weightEst: `${Math.round(spotted.weightKg * 0.9)}–${Math.round(spotted.weightKg * 1.1)} kg`,
        };
        if (!spotted.spotted) {
          spotted.spotted = true;
          const region = getRegionAt(spotted.pos.x, spotted.pos.z)?.name || 'Wilderness';
          this.callbacks.onSightingLogged({
            id: `spot_${Date.now()}`,
            speciesId: spotted.spec.id,
            x: spotted.pos.x,
            z: spotted.pos.z,
            timestamp: this.formatTime(this.savedState.timeOfDayMinutes),
            regionName: region,
          });
        }
      }
    }
  }

  private startLoop() {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(this.clock.getDelta(), 0.05);

      // While in Menu / Pause / Settings / Modals: pause heavy AI/physics & throttle background canvas to eliminate UI stutter
      if (this.uiBlocked) {
        this._menuRenderAccum += dt;
        if (this._menuRenderAccum >= 0.05) {
          const mDt = this._menuRenderAccum;
          this._menuRenderAccum = 0;
          this.lodge.update(this.world.timeUniform.value);
          this.world.updateEnvironment(
            this.savedState.timeOfDayMinutes,
            this.weather,
            mDt,
            this.playerPos,
            this.lightningFlash
          );
          this.renderer.render(this.world.scene, this.camera);
        }
        if (this.isSoftwareGl) afterDraw(tick);
        else this.frameId = requestAnimationFrame(tick);
        return;
      }

      // Advance dynamic weather
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = 85 + Math.random() * 90;
        const conditions: WeatherCondition[] = ['clear', 'cloudy', 'fog', 'rain', 'storm'];
        const next = conditions[Math.floor(Math.random() * conditions.length)];
        this.applyWeatherCondition(next);
      }

      if (this.weather.condition === 'storm') {
        this.lightningCooldown -= dt;
        if (this.lightningCooldown <= 0) {
          this.lightningCooldown = 8 + Math.random() * 14;
          this.lightningFlash = 1.0;
          audioEngine.playThunder();
        }
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);

      // Advance game time (~1 game minute per 2.2 real seconds)
      this.savedState.timeOfDayMinutes = (this.savedState.timeOfDayMinutes + dt * 0.45) % 1440;
      this.lastTimeSavedTick += dt;
      if (this.lastTimeSavedTick > 2.5) {
        this.lastTimeSavedTick = 0;
        this.callbacks.onTimeTick(this.savedState.timeOfDayMinutes, this.distSinceLastSave);
        this.distSinceLastSave = 0;
      }

      this.updatePlayer(dt);
      this.updateAnimals(dt);
      this.updateInteractionsAndTracking();

      const insideLodge = this.lodge.isInsideLodge(this.playerPos.x, this.playerPos.z);
      const hour = this.savedState.timeOfDayMinutes / 60;
      const isNight = hour < 5.5 || hour > 20.5;
      audioEngine.updateAmbience(this.weather.windSpeedMs, this.weather.condition, isNight, insideLodge);

      this.lodge.update(this.world.timeUniform.value);
      this.world.updateEnvironment(
        this.savedState.timeOfDayMinutes,
        this.weather,
        dt,
        this.playerPos,
        this.lightningFlash
      );

      // Emit HUD snapshot at 15Hz so React UI stays crisp without extra re-render overhead
      this._hudTimer += dt;
      if (this._hudTimer >= 0.065) {
        this._hudTimer = 0;
        this.emitHudSnapshot(insideLodge);
      }

      // Smart shadow cadence: update directional shadow map every 2nd active frame for big Ultra FPS boost
      if (this.renderer.shadowMap.enabled && this._shadowFrameCount++ % 2 === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }

      this.renderer.render(this.world.scene, this.camera);

      if (this.isSoftwareGl) afterDraw(tick);
      else this.frameId = requestAnimationFrame(tick);
    };

    if (this.isSoftwareGl) afterDraw(tick);
    else this.frameId = requestAnimationFrame(tick);
  }

  private emitHudSnapshot(insideLodge: boolean) {
    const item = this.getActiveItem();
    let activeToolType: HudSnapshot['activeToolType'] = 'none';
    let ammoInMag = 0;
    let magSize = 0;
    let reserveAmmo = 0;
    let ammoName = '';
    const scopeName = ITEM_MAP[this.savedState.equippedRifleScopeId]?.name || 'Iron Sights';

    if (item) {
      if (item.category === 'weapon') {
        const isShotgun = item.caliber === '12 Gauge';
        activeToolType = isShotgun ? 'shotgun' : 'rifle';
        magSize = item.magSize || 4;
        ammoInMag = this.magCounts[item.id] ?? magSize;
        const ammoId = isShotgun
          ? this.savedState.equippedShotgunAmmoId
          : this.savedState.equippedRifleAmmoId;
        reserveAmmo = this.getInventoryQty(ammoId);
        ammoName = ITEM_MAP[ammoId]?.name || '';
      } else if (item.id === 'equip_binoculars') {
        activeToolType = 'binoculars';
      } else if (item.category === 'caller') {
        activeToolType = 'caller';
      } else if (item.id === 'equip_camera') {
        activeToolType = 'camera';
      } else if (item.category === 'consumable') {
        activeToolType = 'consumable';
      }
    }

    const headingDeg = Math.round((((-this.yaw * 180) / Math.PI) % 360 + 360) % 360);
    const region = getRegionAt(this.playerPos.x, this.playerPos.z)?.name || 'Wilderness Frontier';

    this.callbacks.onHudUpdate({
      stamina: this.stamina,
      isCrouching: this.isCrouching,
      isSprinting: this.isSprinting,
      isAiming: this.isAiming,
      isScopeReady: this.isAiming && this.weaponRig.getAdsBlend() > 0.22 && this.reloadLockTimer <= 0,
      isReloading: this.reloadLockTimer > 0,
      aimZoom: this.aimZoom,
      activeToolType,
      activeItemName: item?.name || 'Empty Hands',
      ammoInMag,
      magSize,
      reserveAmmo,
      ammoName,
      scopeName,
      weather: this.weather,
      headingDeg,
      regionName: region,
      insideLodge,
      trackingActive: this.trackingActive,
      scentMaskedTimer: this.scentMaskedTimer,
      staminaBoostTimer: this.staminaBoostTimer,
      interactPrompt: this.currentInteractPrompt,
      inspectedTrack: this.currentInspectedTrack,
      spottedAnimalInfo: this.currentSpottedInfo,
      pointerLocked: this.pointerLocked,
    });
  }

  public fastTravelTo(outpostId: string): boolean {
    const op = OUTPOST_LOCATIONS.find((o) => o.id === outpostId);
    if (!op) return false;
    const baseGround = Math.max(WATER_LEVEL + 0.55, groundHeightAt(op.spawnX, op.spawnZ));
    this.playerPos.set(op.spawnX, baseGround + 1.68, op.spawnZ);
    this.playerVel.set(0, 0, 0);
    this.isGrounded = true;
    this.yaw = 0;
    this.pitch = 0;
    this.keys.clear();
    this.lastFootstepPos.copy(this.playerPos);
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    if (!this.savedState.discoveredRegions.includes(op.regionId)) {
      this.callbacks.onMissionEvent({ type: 'discover_region', regionId: op.regionId });
    }
    this.callbacks.onNotify(`Fast-traveled to ${op.name}`, 'success');
    return true;
  }

  public getPlayerPosition(): { x: number; z: number; yaw: number } {
    return { x: this.playerPos.x, z: this.playerPos.z, yaw: this.yaw };
  }

  public getActiveAnimalsSummary(): { id: string; speciesId: SpeciesId; x: number; z: number }[] {
    return this.animals
      .filter((a) => a.health > 0)
      .map((a) => ({ id: a.id, speciesId: a.spec.id, x: a.pos.x, z: a.pos.z }));
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.world.dispose();
    this.textures.dispose();
    this.trackingRingGeo.dispose();
    this.trackingRingMats.blood.dispose();
    this.trackingRingMats.inspected.dispose();
    this.trackingRingMats.fresh.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
