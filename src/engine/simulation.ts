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
  MultiplayerPlayerState,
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
  setAnimalPbrTextures,
} from './animals';
import { audioEngine } from './audio';
import {
  buildFullBodyAvatar,
  disposeFullBodyAvatar,
  FullBodyAvatarRig,
  getAppearanceKey,
  replaceAvatarTool,
  updateFullBodyAvatarAnimation,
} from './avatar';
import { detectDeviceProfile, detectSoftwareGl, DeviceProfile } from './deviceProfile';
import { buildMiniHarbour, HarbourHandles } from './harbour';
import { buildHuntingLodge, LodgeHandles } from './lodge';
import { RemoteShotEvent } from './multiplayer';
import {
  getBridgeDeckYAt,
  getHabitatAt,
  getRegionAt,
  getSurfaceTypeAt,
  groundHeightAt,
  isTrainingBayArea,
  isTrainingRangeArea,
  isWaterAt,
  LODGE_GROUND_Y,
  DRINKING_PONDS,
  PLAYABLE_RADIUS,
  WATER_LEVEL,
} from './terrain';
import { buildTexturePack, ProceduralTexturePack } from './textures';
import { buildTrainingRange, TrainingRangeHandles, TrainingStats } from './training';
import { AtvRig, AtvVariant, BoatRig, BoatVariant, buildAtvMesh, buildBoatMesh } from './vehicles';
import { ActiveEquipmentVisual, createFirstPersonWeaponRig, ReloadAnimKind, WeaponRigHandles } from './weapons';
import { buildWildernessWorld, TreeObstacle, WorldHandles } from './world';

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
  calmSpeed: number;
  panicSpeed: number;
  spookTimer: number;
}

export interface HudSnapshot {
  stamina: number;
  isCrouching: boolean;
  isSprinting: boolean;
  isAiming: boolean;
  isScopeReady: boolean;
  isReloading: boolean;
  aimZoom: number;
  activeToolType: 'rifle' | 'shotgun' | 'bow' | 'binoculars' | 'caller' | 'camera' | 'consumable' | 'none';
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
  inTrainingRange: boolean;
  trainingStats: TrainingStats | null;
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
  activeVehicle: { kind: 'atv' | 'boat'; label: string; speedKmh: number } | null;
  hasAtv: boolean;
}

export interface SimulationCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warn') => void;
  onHarvestInteract: (harvest: HarvestData, animalId: string) => void;
  onOpenShop: () => void;
  onOpenVehicleShop?: () => void;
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
  onEmitPlayerState?: (state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouching: boolean;
    aiming: boolean;
    grounded?: boolean;
    reloading?: boolean;
    moveSpeed?: number;
    equippedTool: string;
    hatId?: string;
    jacketId?: string;
    trousersId?: string;
    bootsId?: string;
    glovesId?: string;
    backpackId?: string;
    headShape?: 'round' | 'oval' | 'square';
    skinTone?: string;
  }) => void;
  onEmitPlayerShot?: (shot: {
    x: number;
    y: number;
    z: number;
    dx: number;
    dy: number;
    dz: number;
    weaponMode: string;
  }) => void;
  onEmitAnimalHarvested?: (animalId: string) => void;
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
  private harbour: HarbourHandles;
  private trainingRange: TrainingRangeHandles;
  private weaponRig: WeaponRigHandles;
  private isSoftwareGl: boolean;
  private deviceProfile: DeviceProfile;
  private callbacks: SimulationCallbacks;

  private treeGrid = new Map<number, TreeObstacle[]>();
  private readonly treeCellSize = 16;
  private inTrainingRange = false;
  private savedMagCountsSnapshot: Record<string, number> | null = null;

  private animals: AnimalInstance[] = [];
  private skyFlocks: SkyFlockGroup[] = [];
  private skyFlockMap = new Map<string, SkyFlockGroup>();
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
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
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
  private _camFrustum = new THREE.Frustum();
  private _projScreenMatrix = new THREE.Matrix4();
  private _cullSphere = new THREE.Sphere();
  private _dirRight = new THREE.Vector3();
  private _dirUp = new THREE.Vector3();
  private _raycaster = new THREE.Raycaster();
  private _hudTimer = 0;
  private _frameTick = 0;
  private _shadowFrameCount = 0;
  private _lastShadowX = 99999;
  private _lastShadowZ = 99999;
  private _avgFrameMs = 16;
  private _dynResScale = 1.0;
  private _lastAppliedDpr = 0;
  private _dprCooldown = 0;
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
  private sharedUnitPlaneGeo = new THREE.PlaneGeometry(1, 1);
  private sharedAnimalShadowMat: THREE.MeshBasicMaterial | null = null;
  private sharedTrackMats: {
    hoof: THREE.MeshBasicMaterial;
    paw: THREE.MeshBasicMaterial;
    bloodVital: THREE.MeshBasicMaterial;
    bloodMed: THREE.MeshBasicMaterial;
    bloodLight: THREE.MeshBasicMaterial;
  } | null = null;
  private currentInteractAction: (() => void) | null = null;
  private currentInteractPrompt: string | null = null;
  private currentInspectedTrack: TrackEvidence | null = null;
  private currentSpottedInfo: HudSnapshot['spottedAnimalInfo'] = null;
  private currentVisualMode: ActiveEquipmentVisual = 'none';
  private remoteAvatars = new Map<
    string,
    {
      rig: FullBodyAvatarRig;
      appearanceKey: string;
      targetPos: THREE.Vector3;
      targetYaw: number;
      targetPitch: number;
      crouching: boolean;
      aiming: boolean;
      grounded: boolean;
      reloading: boolean;
      moveSpeed: number;
      equippedTool: string;
    }
  >();
  private remoteTracers: { mesh: THREE.Mesh; age: number; maxAge: number }[] = [];

  // Drivable ATV & Boats runtime state
  private atvEntry: { rig: AtvRig; variant: AtvVariant; pos: THREE.Vector3; yaw: number; speed: number; steerAngle: number } | null = null;
  private boatEntries: { rig: BoatRig; variant: BoatVariant; label: string; pos: THREE.Vector3; yaw: number; speed: number; phase: number }[] = [];
  private activeVehicle: { kind: 'atv' | 'boat'; index: number } | null = null;

  constructor(
    container: HTMLElement,
    initialState: SavedGameState,
    callbacks: SimulationCallbacks
  ) {
    this.container = container;
    this.savedState = initialState;
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareGl();
    this.deviceProfile = detectDeviceProfile(this.isSoftwareGl);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.deviceProfile.isLowEnd,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this._lastAppliedDpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, this.deviceProfile.maxDpr);
    this.renderer.setPixelRatio(this._lastAppliedDpr);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && initialState.settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      initialState.settings.fov,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.08,
      Math.max(initialState.settings.drawDistance + 65, 225)
    );

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = buildTexturePack(maxAniso, this.deviceProfile.textureScale);
    setAnimalPbrTextures(this.textures);
    this.sharedAnimalShadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.radialShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.42,
    });
    this.sharedTrackMats = {
      hoof: new THREE.MeshBasicMaterial({
        map: this.textures.footprintHoof,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      paw: new THREE.MeshBasicMaterial({
        map: this.textures.footprintPaw,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      bloodVital: new THREE.MeshBasicMaterial({
        map: this.textures.bloodSplatter,
        color: 0xdc2626,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      bloodMed: new THREE.MeshBasicMaterial({
        map: this.textures.bloodSplatter,
        color: 0xb91c1c,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      bloodLight: new THREE.MeshBasicMaterial({
        map: this.textures.bloodSplatter,
        color: 0x991b1b,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    };

    this.world = buildWildernessWorld(this.renderer, this.textures, this.isSoftwareGl, this.deviceProfile);
    this.world.applyGraphicsSettings(initialState.settings, this.renderer, this.isSoftwareGl, this.camera);
    this.lodge = buildHuntingLodge(this.textures, this.isSoftwareGl);
    this.world.scene.add(this.lodge.group);
    this.lodge.syncMounts(initialState.taxidermyMounts, initialState.level);

    this.harbour = buildMiniHarbour(this.textures, this.isSoftwareGl);
    this.world.scene.add(this.harbour.group);

    this.trainingRange = buildTrainingRange(this.textures);
    this.world.scene.add(this.trainingRange.group);

    // Index all static tree obstacles into a 2D spatial hash grid for O(1) collision queries
    for (const tree of this.world.treeObstacles) {
      const cx = Math.floor(tree.x / this.treeCellSize);
      const cz = Math.floor(tree.z / this.treeCellSize);
      const key = ((cx + 512) << 12) | (cz + 512);
      let bucket = this.treeGrid.get(key);
      if (!bucket) {
        bucket = [];
        this.treeGrid.set(key, bucket);
      }
      bucket.push(tree);
    }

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
    this.magCounts['shotgun_semi_12g'] = 5;
    this.magCounts['rifle_lever_4570'] = 6;
    this.magCounts['rifle_sako_338'] = 5;
    this.magCounts['rifle_safari_375'] = 4;
    this.magCounts['rifle_varmint_223'] = 6;
    this.magCounts['shotgun_pump_12g'] = 5;
    this.magCounts['bow_apex_compound'] = 1;

    // Spawn boats at Heron Lake pier, Duck Island Bay & Training Island dock (+ ATV if owned)
    this.initVehicles();

    // Spawn all wildlife species across the expanded 2.08km reserve habitats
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
    this.syncOwnedVehicles();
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
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchSprint = false;
      this.isAiming = false;
      this.weaponRig.setAiming(false);
      audioEngine.stopVehicleAudio();
      this.exitPointerLock();
    }
  }

  public requestPointerLock() {
    if (this.savedState.settings.mobileControls) return;
    if (!this.uiBlocked && !this.phoneOpen && document.pointerLockElement !== this.renderer.domElement) {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public setTouchMove(strafe: number, forward: number, sprint: boolean) {
    this.touchMoveX = THREE.MathUtils.clamp(strafe, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(forward, -1, 1);
    this.touchSprint = sprint;
  }

  public addTouchLook(dxPx: number, dyPx: number) {
    if (this.uiBlocked) return;
    const zoomFactor = this.isAiming
      ? Math.max(0.16, 1 / (this.aimZoom * 0.45)) * (this.savedState.settings.adsSensitivity ?? 0.65)
      : 1.0;
    const sens = 0.0034 * this.savedState.settings.mouseSensitivity * zoomFactor;
    this.yaw -= dxPx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dyPx * sens, -1.42, 1.42);
  }

  public setTouchAim(aiming: boolean) {
    if (this.uiBlocked) return;
    audioEngine.init();
    if (aiming && this.isItemBlockedOnBoat(this.getActiveItem())) {
      this.isAiming = false;
      this.weaponRig.setAiming(false);
      return;
    }
    this.isAiming = aiming;
    this.weaponRig.setAiming(aiming);
  }

  public triggerTouchPrimary() {
    if (this.uiBlocked) return;
    audioEngine.init();
    this.usePrimaryAction();
  }

  public triggerTouchReload() {
    if (this.uiBlocked) return;
    audioEngine.init();
    this.triggerManualReload();
  }

  public toggleTouchCrouch() {
    if (this.uiBlocked) return;
    this.isCrouching = !this.isCrouching;
  }

  public triggerTouchJump() {
    if (this.uiBlocked) return;
    if (this.isGrounded) {
      this.playerVel.y = 6.2;
      this.isGrounded = false;
    }
  }

  public toggleTouchTrack() {
    if (this.uiBlocked) return;
    this.trackingActive = !this.trackingActive;
    audioEngine.playUiClick();
    this.callbacks.onNotify(
      this.trackingActive ? 'Tracking View Enabled — Look at ground signs to inspect' : 'Tracking View Disabled',
      'info'
    );
  }

  public triggerTouchInteract() {
    if (this.uiBlocked) return;
    if (this.currentInteractAction) {
      audioEngine.playUiClick();
      this.currentInteractAction();
    }
  }

  public launchTrainingClay(doublePair = false) {
    if (this.uiBlocked || !this.inTrainingRange) return;
    audioEngine.init();
    this.trainingRange.launchClay(doublePair);
    this.callbacks.onNotify(
      doublePair ? 'Double Skeet Pair Launched!' : 'Clay Pigeon Launched!',
      'info'
    );
  }

  public adjustTouchZoom(delta: number) {
    if (this.uiBlocked || this.phoneOpen) return;
    const item = this.getActiveItem();
    let minZ = 4;
    let maxZ = 8;
    if (item?.category === 'weapon' && item.caliber !== '12 Gauge' && item.fireMode !== 'bow') {
      const scope = ITEM_MAP[this.savedState.equippedRifleScopeId];
      if (scope?.magnificationRange) [minZ, maxZ] = scope.magnificationRange;
    } else if (item?.id === 'equip_binoculars' || item?.id === 'equip_camera') {
      minZ = 4;
      maxZ = 12;
    } else {
      return;
    }
    this.aimZoom = THREE.MathUtils.clamp(this.aimZoom + delta, minZ, maxZ);
  }

  public exitPointerLock() {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  public setWeatherPreset(condition: WeatherCondition) {
    this.applyWeatherCondition(condition);
  }

  public setTimeOfDay(minutes: number) {
    this.savedState.timeOfDayMinutes = ((minutes % 1440) + 1440) % 1440;
    this.callbacks.onTimeTick(this.savedState.timeOfDayMinutes, 0);
  }

  private ownsItem(itemId: string): boolean {
    return this.savedState.inventory.some((i) => i.itemId === itemId && i.quantity > 0);
  }

  private getPreferredAtvVariant(): AtvVariant | null {
    if (this.ownsItem('vehicle_atv_pro')) return 'pro';
    if (this.ownsItem('vehicle_atv_ranger')) return 'ranger';
    return null;
  }

  private getPreferredBoatVariant(): BoatVariant {
    if (this.ownsItem('vehicle_boat_duck')) return 'duck';
    if (this.ownsItem('vehicle_boat_skiff')) return 'skiff';
    return 'row';
  }

  private initVehicles() {
    const lakeBoatVar = this.getPreferredBoatVariant();
    const spots: { x: number; z: number; yaw: number; variant: BoatVariant; label: string }[] = [
      {
        x: 112,
        z: -98,
        yaw: 0.9,
        variant: lakeBoatVar,
        label: lakeBoatVar === 'duck' ? 'Marsh Duck Boat' : lakeBoatVar === 'skiff' ? 'Aluminum Skiff' : 'Wooden Rowboat',
      },
      {
        x: 151,
        z: -138,
        yaw: -0.9,
        variant: lakeBoatVar === 'row' ? 'duck' : lakeBoatVar,
        label: 'Duck Bay Boat',
      },
      {
        x: 572,
        z: 853,
        yaw: 0.25,
        variant: 'skiff',
        label: 'Training Bay Skiff',
      },
      {
        x: 13.0,
        z: 114.0,
        yaw: Math.PI,
        variant: lakeBoatVar,
        label:
          lakeBoatVar === 'duck'
            ? 'Harbour Duck Boat'
            : lakeBoatVar === 'skiff'
            ? 'Harbour Aluminum Skiff'
            : 'Harbour Wooden Rowboat',
      },
      {
        x: 20.0,
        z: 114.0,
        yaw: Math.PI,
        variant: lakeBoatVar === 'duck' ? 'duck' : 'skiff',
        label: lakeBoatVar === 'duck' ? 'Harbour Duck Blind Boat' : 'Harbour 15HP Skiff',
      },
    ];
    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i];
      const rig = buildBoatMesh(sp.variant);
      rig.group.position.set(sp.x, WATER_LEVEL + 0.04, sp.z);
      rig.group.rotation.y = sp.yaw;
      this.world.scene.add(rig.group);
      this.boatEntries.push({
        rig,
        variant: sp.variant,
        label: sp.label,
        pos: new THREE.Vector3(sp.x, WATER_LEVEL + 0.04, sp.z),
        yaw: sp.yaw,
        speed: 0,
        phase: i * 1.9,
      });
    }
    this.syncOwnedVehicles();
  }

  private syncOwnedVehicles() {
    const wantAtv = this.getPreferredAtvVariant();
    if (wantAtv && (!this.atvEntry || this.atvEntry.variant !== wantAtv)) {
      const spawnX = this.atvEntry ? this.atvEntry.pos.x : -2.2;
      const spawnZ = this.atvEntry ? this.atvEntry.pos.z : 90.0;
      const spawnYaw = this.atvEntry ? this.atvEntry.yaw : -Math.PI * 0.85;
      if (this.atvEntry) {
        this.world.scene.remove(this.atvEntry.rig.group);
      }
      const rig = buildAtvMesh(wantAtv, !this.isSoftwareGl);
      const gy = groundHeightAt(spawnX, spawnZ);
      rig.group.position.set(spawnX, gy, spawnZ);
      rig.group.rotation.y = spawnYaw;
      this.world.scene.add(rig.group);
      this.atvEntry = {
        rig,
        variant: wantAtv,
        pos: new THREE.Vector3(spawnX, gy, spawnZ),
        yaw: spawnYaw,
        speed: 0,
        steerAngle: 0,
      };
    }

    // Upgrade Heron Lake & Harbour Slip 1 boat visuals live when player buys a Skiff or Duck Boat
    const wantBoat = this.getPreferredBoatVariant();
    for (const idx of [0, 3]) {
      const boat = this.boatEntries[idx];
      if (
        boat &&
        boat.variant !== wantBoat &&
        !(this.activeVehicle?.kind === 'boat' && this.activeVehicle.index === idx)
      ) {
        this.world.scene.remove(boat.rig.group);
        const rig = buildBoatMesh(wantBoat);
        rig.group.position.copy(boat.pos);
        rig.group.rotation.y = boat.yaw;
        this.world.scene.add(rig.group);
        boat.rig = rig;
        boat.variant = wantBoat;
        boat.label =
          idx === 3
            ? wantBoat === 'duck'
              ? 'Harbour Duck Boat'
              : wantBoat === 'skiff'
              ? 'Harbour Aluminum Skiff'
              : 'Harbour Wooden Rowboat'
            : wantBoat === 'duck'
            ? 'Marsh Duck Boat'
            : wantBoat === 'skiff'
            ? 'Aluminum Skiff'
            : 'Wooden Rowboat';
      }
    }
  }

  public summonBoat() {
    if (this.lodge.isInsideLodge(this.playerPos.x, this.playerPos.z)) {
      this.callbacks.onNotify('Step outside the lodge to spawn your boat', 'warn');
      return;
    }
    if (this.activeVehicle?.kind === 'boat') {
      this.callbacks.onNotify('Already inside your boat', 'info');
      return;
    }
    const wantBoat = this.getPreferredBoatVariant();
    const boatLabel =
      wantBoat === 'duck' ? 'Marsh Duck Boat' : wantBoat === 'skiff' ? 'Aluminum Skiff' : 'Wooden Rowboat';
    const sx = this.playerPos.x - Math.sin(this.yaw) * 4.2;
    const sz = this.playerPos.z - Math.cos(this.yaw) * 4.2;
    const groundY = groundHeightAt(sx, sz);
    const sy = Math.max(WATER_LEVEL + 0.04, groundY + 0.06);
    const spawnYaw = this.yaw + Math.PI * 0.5;

    let entry = this.boatEntries[0];
    if (!entry || entry.variant !== wantBoat) {
      if (entry) this.world.scene.remove(entry.rig.group);
      const rig = buildBoatMesh(wantBoat);
      this.world.scene.add(rig.group);
      if (entry) {
        entry.rig = rig;
        entry.variant = wantBoat;
        entry.label = boatLabel;
      } else {
        entry = {
          rig,
          variant: wantBoat,
          label: boatLabel,
          pos: new THREE.Vector3(sx, sy, sz),
          yaw: spawnYaw,
          speed: 0,
          phase: 0,
        };
        this.boatEntries.push(entry);
      }
    }
    entry.pos.set(sx, sy, sz);
    entry.yaw = spawnYaw;
    entry.speed = 0;
    entry.rig.group.position.copy(entry.pos);
    entry.rig.group.rotation.set(0, entry.yaw, 0);
    this.callbacks.onNotify(`${boatLabel} spawned ahead — press [E] to board`, 'success');
  }

  public summonAtv() {
    const wantAtv = this.getPreferredAtvVariant();
    if (!wantAtv) {
      this.callbacks.onNotify('Purchase an ATV at the Outfitter Shop first (ATV & Boats tab)', 'warn');
      return;
    }
    if (this.lodge.isInsideLodge(this.playerPos.x, this.playerPos.z)) {
      this.callbacks.onNotify('Step outside the lodge to summon your ATV', 'warn');
      return;
    }
    if (this.activeVehicle?.kind === 'atv') {
      this.callbacks.onNotify('Already riding your ATV', 'info');
      return;
    }
    const sx = this.playerPos.x - Math.sin(this.yaw) * 3.8;
    const sz = this.playerPos.z - Math.cos(this.yaw) * 3.8;
    const sy = groundHeightAt(sx, sz);
    if (sy < WATER_LEVEL - 0.15) {
      this.callbacks.onNotify('Move to dry land to summon your ATV', 'warn');
      return;
    }
    this.syncOwnedVehicles();
    if (this.atvEntry) {
      this.atvEntry.pos.set(sx, sy, sz);
      this.atvEntry.yaw = this.yaw + Math.PI * 0.5;
      this.atvEntry.speed = 0;
      this.atvEntry.rig.group.position.copy(this.atvEntry.pos);
      this.atvEntry.rig.group.rotation.set(0, this.atvEntry.yaw, 0);
      this.callbacks.onNotify('ATV summoned nearby — press [E] to ride', 'success');
    }
  }

  private exitActiveVehicle() {
    if (!this.activeVehicle) return;
    if (this.activeVehicle.kind === 'atv' && this.atvEntry) {
      const sideX = this.atvEntry.pos.x + Math.cos(this.atvEntry.yaw) * 1.45;
      const sideZ = this.atvEntry.pos.z - Math.sin(this.atvEntry.yaw) * 1.45;
      this.playerPos.set(sideX, groundHeightAt(sideX, sideZ) + 1.68, sideZ);
      this.atvEntry.speed = 0;
      this.callbacks.onNotify('Dismounted ATV', 'info');
    } else if (this.activeVehicle.kind === 'boat') {
      const b = this.boatEntries[this.activeVehicle.index];
      if (b) {
        // Place player on nearest reachable shallow/dry bank or gently beside boat deck
        const shore = this.findNearestReachableShore(b.pos.x, b.pos.z);
        if (shore && Math.hypot(shore.x - b.pos.x, shore.z - b.pos.z) < 7.5) {
          this.playerPos.set(shore.x, Math.max(WATER_LEVEL, groundHeightAt(shore.x, shore.z)) + 1.68, shore.z);
        } else {
          const wx = b.pos.x + Math.cos(b.yaw) * 1.3;
          const wz = b.pos.z - Math.sin(b.yaw) * 1.3;
          this.playerPos.set(wx, Math.max(WATER_LEVEL - 0.15, groundHeightAt(wx, wz)) + 1.68, wz);
        }
        b.speed = 0;
        this.callbacks.onNotify(`Exited ${b.label}`, 'info');
      }
    }
    this.activeVehicle = null;
    this.isGrounded = true;
    audioEngine.stopVehicleAudio();
    this.syncEquippedVisual();
  }

  private updateVehicles(dt: number) {
    const t = this.world.timeUniform.value;
    // Animate gentle bobbing on parked boats when floating on water; sit flat on dry land
    for (let i = 0; i < this.boatEntries.length; i++) {
      const b = this.boatEntries[i];
      if (this.activeVehicle?.kind === 'boat' && this.activeVehicle.index === i) continue;
      const gY = groundHeightAt(b.pos.x, b.pos.z);
      if (gY < WATER_LEVEL - 0.08) {
        b.rig.group.position.y = WATER_LEVEL + 0.04 + Math.sin(t * 1.25 + b.phase) * 0.028;
        b.rig.group.rotation.z = Math.sin(t * 0.95 + b.phase) * 0.022;
        b.rig.group.rotation.x = Math.cos(t * 0.8 + b.phase) * 0.012;
      } else {
        b.rig.group.position.y = gY + 0.06;
        b.rig.group.rotation.z = 0;
        b.rig.group.rotation.x = 0;
      }
    }

    if (!this.activeVehicle) {
      audioEngine.stopVehicleAudio();
      return;
    }

    const kbFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const kbTurn = (this.keys.has('KeyA') ? 1 : 0) - (this.keys.has('KeyD') ? 1 : 0);
    const throttle = kbFwd !== 0 ? kbFwd : this.touchMoveY;
    const steer = kbTurn !== 0 ? kbTurn : -this.touchMoveX;

    if (this.activeVehicle.kind === 'atv' && this.atvEntry) {
      const a = this.atvEntry;
      const atvUpgradeMult = this.ownsItem('vehicle_atv_winch_kit') ? 1.24 : 1.0;
      const maxFwd = (a.variant === 'pro' ? 23.0 : 18.0) * atvUpgradeMult;
      const maxRev = -7.5;
      const braking = this.keys.has('Space');
      if (braking) {
        a.speed = THREE.MathUtils.lerp(a.speed, 0, Math.min(1, dt * 11));
      } else if (Math.abs(throttle) > 0.05) {
        a.speed = THREE.MathUtils.clamp(
          a.speed + throttle * (a.variant === 'pro' ? 17.0 : 13.5) * atvUpgradeMult * dt,
          maxRev,
          maxFwd
        );
      } else {
        a.speed *= Math.exp(-2.6 * dt);
      }

      const steerFactor = Math.min(1, Math.abs(a.speed) / 3.0 + 0.18) * (a.speed >= -0.2 ? 1 : -1);
      const highSpeedDamp = THREE.MathUtils.lerp(1.0, 0.58, Math.min(1, Math.abs(a.speed) / 22));
      a.yaw += steer * 1.68 * steerFactor * highSpeedDamp * dt;
      a.steerAngle = THREE.MathUtils.lerp(a.steerAngle, steer * 0.34, Math.min(1, dt * 10));

      const fwdX = -Math.sin(a.yaw);
      const fwdZ = -Math.cos(a.yaw);
      const nx = a.pos.x + fwdX * a.speed * dt;
      const nz = a.pos.z + fwdZ * a.speed * dt;
      const nh = groundHeightAt(nx, nz);
      const bridgeYAtNext = getBridgeDeckYAt(nx, nz);
      const blockedByWater = bridgeYAtNext === null && nh < WATER_LEVEL - 0.55;
      const blockedByEdge = Math.hypot(nx, nz) >= PLAYABLE_RADIUS - 12 && !isTrainingRangeArea(nx, nz);
      if (!blockedByWater && !blockedByEdge) {
        a.pos.x = nx;
        a.pos.z = nz;
        this.distSinceLastSave += Math.abs(a.speed) * dt;
      } else {
        a.speed *= -0.2;
      }
      const curBridgeY = getBridgeDeckYAt(a.pos.x, a.pos.z);
      a.pos.y = curBridgeY !== null ? curBridgeY : groundHeightAt(a.pos.x, a.pos.z);

      // Terrain pitch & roll alignment
      const hFwd = groundHeightAt(a.pos.x + fwdX * 0.9, a.pos.z + fwdZ * 0.9);
      const hBack = groundHeightAt(a.pos.x - fwdX * 0.9, a.pos.z - fwdZ * 0.9);
      const hRight = groundHeightAt(a.pos.x + Math.cos(a.yaw) * 0.65, a.pos.z - Math.sin(a.yaw) * 0.65);
      const hLeft = groundHeightAt(a.pos.x - Math.cos(a.yaw) * 0.65, a.pos.z + Math.sin(a.yaw) * 0.65);
      const pitchSlope = Math.atan2(hFwd - hBack, 1.8);
      const rollSlope = Math.atan2(hLeft - hRight, 1.3);

      a.rig.group.position.copy(a.pos);
      a.rig.group.rotation.order = 'YXZ';
      a.rig.group.rotation.y = a.yaw;
      a.rig.group.rotation.x = THREE.MathUtils.lerp(a.rig.group.rotation.x, pitchSlope, Math.min(1, dt * 8));
      a.rig.group.rotation.z = THREE.MathUtils.lerp(a.rig.group.rotation.z, rollSlope, Math.min(1, dt * 8));

      // Wheel spin & front wheel pivot visuals
      const wheelSpin = -(a.speed / 0.34) * dt;
      for (const w of a.rig.wheels) w.rotation.x += wheelSpin;
      for (const fp of a.rig.frontPivots) fp.rotation.y = a.steerAngle;

      // Seat camera cleanly above ATV rider position
      this.playerPos.set(a.pos.x, a.pos.y + 1.56 + Math.sin(t * 14) * Math.min(0.032, Math.abs(a.speed) * 0.0014), a.pos.z);
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      this.weaponRig.root.visible = false;
      const atvMax = maxFwd;
      audioEngine.updateVehicleAudio(
        'atv',
        Math.abs(a.speed) / atvMax,
        Math.abs(throttle),
        false
      );
      return;
    }

    if (this.activeVehicle.kind === 'boat') {
      const b = this.boatEntries[this.activeVehicle.index];
      if (!b) {
        this.activeVehicle = null;
        return;
      }
      const curGroundY = groundHeightAt(b.pos.x, b.pos.z);
      const onWater = curGroundY < WATER_LEVEL - 0.08;
      const boosting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint;
      const motorMult = this.ownsItem('vehicle_motor_twin_40')
        ? 1.6
        : this.ownsItem('vehicle_motor_outboard_15')
        ? 1.3
        : 1.0;
      const baseWaterMax = (b.variant === 'duck' ? 5.2 : b.variant === 'skiff' ? 4.6 : 3.2) * motorMult;
      const boostMult = boosting ? 1.68 : 1.0;
      const waterMax = baseWaterMax * boostMult;
      const maxSpeed = onWater ? waterMax : waterMax * 0.65;
      const accel = (onWater ? 3.8 : 2.8) * motorMult * (boosting ? 1.55 : 1.0);
      if (Math.abs(throttle) > 0.05) {
        b.speed = THREE.MathUtils.clamp(b.speed + throttle * accel * dt, -2.4, maxSpeed);
      } else {
        b.speed *= Math.exp(-(onWater ? 1.85 : 3.2) * dt);
      }
      b.yaw += steer * (b.variant === 'row' ? 1.0 : 1.18) * dt;

      const fwdX = -Math.sin(b.yaw);
      const fwdZ = -Math.cos(b.yaw);
      const nx = b.pos.x + fwdX * b.speed * dt;
      const nz = b.pos.z + fwdZ * b.speed * dt;
      const insideWorld = Math.hypot(nx, nz) < PLAYABLE_RADIUS || isTrainingBayArea(nx, nz) || isTrainingRangeArea(nx, nz);
      const insideLodge = this.lodge.isInsideLodge(nx, nz);
      const insideHarbourShop = nx > 2.0 && nx < 11.9 && nz > 85.6 && nz < 92.5;
      // Boats glide smoothly on water (including right under the arched river bridge) and across land/shore
      if (insideWorld && !insideLodge && !insideHarbourShop) {
        b.pos.x = nx;
        b.pos.z = nz;
        this.distSinceLastSave += Math.abs(b.speed) * dt;
      } else {
        b.speed *= -0.18;
      }
      const nextGroundY = groundHeightAt(b.pos.x, b.pos.z);
      const floating = nextGroundY < WATER_LEVEL - 0.08;
      b.rig.group.rotation.order = 'YXZ';
      b.rig.group.rotation.y = b.yaw;
      if (floating) {
        b.pos.y = WATER_LEVEL + 0.04 + Math.sin(t * 1.4 + b.phase) * 0.03;
        b.rig.group.rotation.x = THREE.MathUtils.lerp(b.rig.group.rotation.x, Math.cos(t * 1.0 + b.phase) * 0.015 + b.speed * 0.005, Math.min(1, dt * 8));
        b.rig.group.rotation.z = THREE.MathUtils.lerp(b.rig.group.rotation.z, Math.sin(t * 1.15 + b.phase) * 0.024 - steer * 0.022, Math.min(1, dt * 8));
      } else {
        b.pos.y = nextGroundY + 0.06;
        const hFwd = groundHeightAt(b.pos.x + fwdX * 1.1, b.pos.z + fwdZ * 1.1);
        const hBack = groundHeightAt(b.pos.x - fwdX * 1.1, b.pos.z - fwdZ * 1.1);
        const hRight = groundHeightAt(b.pos.x + Math.cos(b.yaw) * 0.65, b.pos.z - Math.sin(b.yaw) * 0.65);
        const hLeft = groundHeightAt(b.pos.x - Math.cos(b.yaw) * 0.65, b.pos.z + Math.sin(b.yaw) * 0.65);
        b.rig.group.rotation.x = THREE.MathUtils.lerp(b.rig.group.rotation.x, Math.atan2(hFwd - hBack, 2.2), Math.min(1, dt * 8));
        b.rig.group.rotation.z = THREE.MathUtils.lerp(b.rig.group.rotation.z, Math.atan2(hLeft - hRight, 1.3), Math.min(1, dt * 8));
      }
      b.rig.group.position.copy(b.pos);

      if (b.rig.motorPivot) {
        b.rig.motorPivot.rotation.y = THREE.MathUtils.lerp(b.rig.motorPivot.rotation.y, -steer * 0.42, Math.min(1, dt * 8));
      }
      if (b.rig.propeller) {
        b.rig.propeller.rotation.z += (0.8 + Math.abs(b.speed) * (boosting ? 3.5 : 2.6)) * dt;
      }
      if (b.rig.oars.length > 0) {
        const stroke = Math.abs(b.speed) > 0.2 ? Math.sin(t * (boosting ? 4.4 : 2.8)) * 0.38 : 0;
        for (const o of b.rig.oars) o.rotation.y = stroke;
      }

      // Seated viewpoint on boat (callers, binoculars & phone allowed; guns stowed)
      const seatOffset = -0.35;
      this.playerPos.set(
        b.pos.x - fwdX * seatOffset,
        b.pos.y + 1.48,
        b.pos.z - fwdZ * seatOffset
      );
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      this.weaponRig.update(dt, 0, false, true, this.swayPhase);
      audioEngine.updateVehicleAudio(
        b.variant === 'row' ? 'boat_row' : 'boat_motor',
        Math.min(1.4, Math.abs(b.speed) / Math.max(0.5, baseWaterMax)),
        boosting ? Math.max(Math.abs(throttle), 0.9) : Math.abs(throttle),
        floating
      );
    }
  }

  private removeAnimalByIdQuiet(animalId: string) {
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

  public removeAnimalAfterHarvest(animalId: string) {
    this.removeAnimalByIdQuiet(animalId);
    this.callbacks.onEmitAnimalHarvested?.(animalId);
  }

  public applyRemoteHarvestIds(ids: string[]) {
    for (const id of ids) {
      this.removeAnimalByIdQuiet(id);
    }
  }

  private buildRemoteHunterAvatar(player: MultiplayerPlayerState) {
    const appearance = {
      hatId: player.hatId,
      jacketId: player.jacketId,
      trousersId: player.trousersId,
      bootsId: player.bootsId,
      glovesId: player.glovesId,
      backpackId: player.backpackId,
      headShape: player.headShape || 'round',
      skinTone: player.skinTone || '#d8a67d',
      fallbackColor: player.color || '#3f6e49',
      equippedTool: player.equippedTool || 'rifle_walnut',
    };
    const rig = buildFullBodyAvatar(appearance, {
      castShadow: !this.isSoftwareGl,
      labelName: player.name,
    });
    const footY = Math.max(WATER_LEVEL - 0.15, player.y - (player.crouching ? 1.05 : 1.68));
    rig.root.position.set(player.x, footY, player.z);
    rig.root.rotation.y = player.yaw;
    rig.lastWorldPos.copy(rig.root.position);
    this.world.scene.add(rig.root);

    return {
      rig,
      appearanceKey: getAppearanceKey(appearance),
      targetPos: new THREE.Vector3(player.x, footY, player.z),
      targetYaw: player.yaw,
      targetPitch: player.pitch,
      crouching: player.crouching,
      aiming: player.aiming,
      grounded: player.grounded !== false,
      reloading: Boolean(player.reloading),
      moveSpeed: player.moveSpeed || 0,
      equippedTool: player.equippedTool || 'rifle_walnut',
    };
  }

  public forceSendPlayerState() {
    this.callbacks.onEmitPlayerState?.({
      x: this.playerPos.x,
      y: this.playerPos.y,
      z: this.playerPos.z,
      yaw: this.yaw,
      pitch: this.pitch,
      crouching: this.isCrouching,
      aiming: this.isAiming,
      grounded: this.isGrounded,
      reloading: this.reloadLockTimer > 0,
      moveSpeed: Math.hypot(this.playerVel.x, this.playerVel.z),
      equippedTool: this.currentVisualMode,
      hatId: this.savedState.equippedHat,
      jacketId: this.savedState.equippedJacket,
      trousersId: this.savedState.equippedTrousers,
      bootsId: this.savedState.equippedBoots,
      glovesId: this.savedState.equippedGloves,
      backpackId: this.savedState.equippedBackpack,
      headShape: this.savedState.avatarHeadShape || 'round',
      skinTone: this.savedState.avatarSkinTone || '#d8a67d',
    });
  }

  private disposeAvatarEntry(entry: { rig: FullBodyAvatarRig }) {
    this.world.scene.remove(entry.rig.root);
    disposeFullBodyAvatar(entry.rig);
  }

  public syncRemotePlayers(players: MultiplayerPlayerState[]) {
    const activeIds = new Set(players.map((p) => p.id));
    for (const [id, entry] of this.remoteAvatars.entries()) {
      if (!activeIds.has(id)) {
        this.disposeAvatarEntry(entry);
        this.remoteAvatars.delete(id);
      }
    }
    for (const p of players) {
      const footY = Math.max(WATER_LEVEL - 0.15, p.y - (p.crouching ? 1.05 : 1.68));
      const nextAppearanceKey = getAppearanceKey({
        hatId: p.hatId,
        jacketId: p.jacketId,
        trousersId: p.trousersId,
        bootsId: p.bootsId,
        glovesId: p.glovesId,
        backpackId: p.backpackId,
        headShape: p.headShape || 'round',
        skinTone: p.skinTone || '#d8a67d',
        fallbackColor: p.color || '#3f6e49',
      });
      const existing = this.remoteAvatars.get(p.id);
      if (existing && existing.appearanceKey !== nextAppearanceKey) {
        this.disposeAvatarEntry(existing);
        this.remoteAvatars.set(p.id, this.buildRemoteHunterAvatar(p));
      } else if (existing) {
        existing.targetPos.set(p.x, footY, p.z);
        existing.targetYaw = p.yaw;
        existing.targetPitch = p.pitch;
        existing.crouching = p.crouching;
        existing.aiming = p.aiming;
        existing.grounded = p.grounded !== false;
        existing.reloading = Boolean(p.reloading);
        existing.moveSpeed = p.moveSpeed || 0;
        const tool = p.equippedTool || 'none';
        if (existing.equippedTool !== tool) {
          existing.equippedTool = tool;
          replaceAvatarTool(existing.rig, tool);
        }
      } else {
        this.remoteAvatars.set(p.id, this.buildRemoteHunterAvatar(p));
      }
    }
  }

  public triggerRemoteShot(ev: RemoteShotEvent) {
    const isBow = ev.weaponMode === 'bow_compound';
    const isShotgun = ev.weaponMode === 'shotgun' || ev.weaponMode === 'shotgun_pump';
    if (isBow) {
      audioEngine.playBowRelease();
    } else {
      audioEngine.playGunshot(isShotgun ? 'shotgun' : 'rifle');
    }

    const origin = new THREE.Vector3(ev.x, ev.y, ev.z);
    const dir = new THREE.Vector3(ev.dx, ev.dy, ev.dz).normalize();
    const len = isBow ? 36 : 75;
    const tracerGeo = new THREE.CylinderGeometry(0.012, 0.018, len, 5);
    tracerGeo.rotateX(Math.PI / 2);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: isBow ? 0x38bdf8 : 0xfbbf24,
      transparent: true,
      opacity: 0.72,
    });
    const tracer = new THREE.Mesh(tracerGeo, tracerMat);
    tracer.position.copy(origin).addScaledVector(dir, len * 0.5);
    tracer.lookAt(origin.clone().addScaledVector(dir, len));
    this.world.scene.add(tracer);
    this.remoteTracers.push({ mesh: tracer, age: 0, maxAge: 0.18 });
  }

  private updateRemoteAvatars(dt: number) {
    const alpha = Math.min(1, dt * 12);
    for (const entry of this.remoteAvatars.values()) {
      const prevX = entry.rig.root.position.x;
      const prevZ = entry.rig.root.position.z;
      entry.rig.root.position.lerp(entry.targetPos, alpha);
      const movedSpeed = Math.hypot(
        entry.rig.root.position.x - prevX,
        entry.rig.root.position.z - prevZ
      ) / Math.max(0.001, dt);
      let diff = entry.targetYaw - entry.rig.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      entry.rig.root.rotation.y += diff * alpha;

      updateFullBodyAvatarAnimation(entry.rig, {
        dt,
        moveSpeed: Math.max(entry.moveSpeed, movedSpeed * 0.85),
        crouching: entry.crouching,
        aiming: entry.aiming,
        grounded: entry.grounded,
        reloading: entry.reloading,
        pitch: entry.targetPitch,
        equippedTool: entry.equippedTool,
      });
    }

    for (let i = this.remoteTracers.length - 1; i >= 0; i--) {
      const tr = this.remoteTracers[i];
      tr.age += dt;
      const mat = tr.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.72 * (1 - tr.age / tr.maxAge));
      if (tr.age >= tr.maxAge) {
        this.world.scene.remove(tr.mesh);
        tr.mesh.geometry.dispose();
        mat.dispose();
        this.remoteTracers.splice(i, 1);
      }
    }
  }

  private getActiveItem(): GameItem | null {
    const id = this.savedState.hotbar[this.savedState.activeHotbarIndex];
    if (!id) return null;
    return ITEM_MAP[id] || null;
  }

  private getAmmoIdForWeapon(item: GameItem): string {
    const cal = item.caliber || '.243 / .308';
    const byCal = this.savedState.equippedAmmoByCaliber?.[cal];
    if (byCal) return byCal;
    if (cal === '12 Gauge') return this.savedState.equippedShotgunAmmoId;
    if (cal === ".45-70 Gov't") return 'ammo_4570_flatnose';
    if (cal === '.338 Win Mag') return 'ammo_338_magnum';
    if (cal === 'Carbon Arrow') return 'ammo_arrow_broadhead';
    return this.savedState.equippedRifleAmmoId;
  }

  private isItemBlockedOnBoat(item: GameItem | null): boolean {
    if (this.activeVehicle?.kind !== 'boat' || !item) return false;
    return item.category !== 'caller' && item.id !== 'equip_binoculars';
  }

  private syncEquippedVisual() {
    if (this.phoneOpen) {
      this.currentVisualMode = 'phone';
      this.weaponRig.setVisual('phone');
      return;
    }
    const item = this.getActiveItem();
    if (!item || this.isItemBlockedOnBoat(item)) {
      this.currentVisualMode = 'none';
      this.weaponRig.setVisual('none');
      return;
    }
    let visual: ActiveEquipmentVisual = 'none';
    if (item.category === 'weapon') {
      if (item.weaponType === 'bow_compound' || item.fireMode === 'bow') {
        visual = 'bow_compound';
      } else if (item.weaponType === 'shotgun_pump' || item.weaponType === 'shotgun_semi') {
        visual = 'shotgun_pump';
      } else if (item.caliber === '12 Gauge') {
        visual = 'shotgun';
      } else if (item.weaponType === 'rifle_lever') {
        visual = 'rifle_lever';
      } else if (item.weaponType === 'rifle_338' || item.weaponType === 'rifle_375' || item.weaponType === 'rifle_223') {
        visual = 'rifle_338';
      } else {
        const fin = this.savedState.equippedRifleFinish;
        if (fin === 'camo') visual = 'rifle_camo';
        else if (fin === 'blued') visual = 'rifle_blued';
        else if (fin === 'synthetic' || item.id === 'rifle_tikka_synthetic') visual = 'rifle_synthetic';
        else visual = 'rifle_walnut';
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
    this.currentVisualMode = visual;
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
      pine_marten: [
        { x: -195, z: -125, r: 105 },
        { x: -580, z: -420, r: 130 },
      ],
      moose: [
        { x: 25, z: -315, r: 95 },
        { x: 195, z: -195, r: 65 },
        { x: -640, z: -475, r: 145 },
      ],
      elk: [
        { x: 185, z: 185, r: 115 },
        { x: -535, z: 515, r: 140 },
      ],
      sika_deer: [
        { x: 20, z: -285, r: 90 },
        { x: 125, z: -145, r: 65 },
      ],
      muntjac: [
        { x: -62, z: -60, r: 42 },
        { x: 15, z: -265, r: 75 },
      ],
      white_tailed_deer: [
        { x: 495, z: -485, r: 185 },
        { x: 105, z: 65, r: 115 },
      ],
      bison: [
        { x: 585, z: 25, r: 175 },
      ],
      mountain_lion: [
        { x: -535, z: 525, r: 165 },
        { x: 245, z: 235, r: 115 },
      ],
      brown_bear: [
        { x: -640, z: -480, r: 180 },
        { x: -205, z: -140, r: 105 },
      ],
      bighorn_sheep: [
        { x: 230, z: 225, r: 120 },
        { x: -555, z: 495, r: 130 },
        { x: -290, z: -290, r: 95 },
      ],
      golden_eagle: [
        { x: -530, z: 515, r: 145 },
        { x: 225, z: 220, r: 130 },
      ],
      axis_deer: [
        { x: 470, z: -240, r: 155 },
        { x: 515, z: -480, r: 140 },
      ],
      mule_deer: [
        { x: -495, z: 485, r: 150 },
        { x: 205, z: 195, r: 130 },
      ],
      black_bear: [
        { x: -200, z: -130, r: 120 },
        { x: 495, z: -530, r: 135 },
      ],
      coyote: [
        { x: 545, z: 85, r: 165 },
        { x: -115, z: 125, r: 110 },
      ],
      bobcat: [
        { x: -520, z: 515, r: 150 },
        { x: -180, z: -110, r: 115 },
      ],
      mountain_goat: [
        { x: -285, z: -285, r: 105 },
        { x: 235, z: 230, r: 105 },
      ],
      pronghorn: [
        { x: 600, z: 35, r: 175 },
        { x: 525, z: -55, r: 145 },
      ],
      wild_turkey: [
        { x: 490, z: -510, r: 140 },
        { x: -95, z: -45, r: 95 },
      ],
      snow_goose: [
        { x: 175, z: -145, r: 62 },
        { x: 610, z: -140, r: 38 },
        { x: 25, z: -315, r: 58 },
      ],
      ptarmigan: [
        { x: -275, z: -275, r: 100 },
        { x: 225, z: 220, r: 95 },
      ],
      banteng: [
        { x: 1030, z: -120, r: 195 },
        { x: 1125, z: -175, r: 120 },
      ],
      african_lion: [
        { x: 1080, z: -85, r: 185 },
        { x: 1160, z: -210, r: 150 },
      ],
      plains_zebra: [
        { x: 1085, z: -165, r: 150 },
        { x: 995, z: -210, r: 140 },
      ],
      alpine_ibex: [
        { x: -755, z: -1010, r: 180 },
        { x: -690, z: -960, r: 140 },
      ],
      snow_leopard: [
        { x: -805, z: -1075, r: 170 },
        { x: -725, z: -1005, r: 150 },
      ],
      himalayan_yak: [
        { x: -715, z: -935, r: 160 },
        { x: -780, z: -990, r: 140 },
      ],
      alligator: [
        { x: -320, z: 1060, r: 240 },
        { x: -250, z: 980, r: 180 },
        { x: -410, z: 1120, r: 180 },
      ],
      florida_panther: [
        { x: -280, z: 980, r: 190 },
        { x: -380, z: 1110, r: 170 },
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
        if (isTrainingBayArea(x, z)) continue;
        const y = groundHeightAt(x, z);
        if (spec.id === 'alligator' && y < WATER_LEVEL - 0.1) return new THREE.Vector3(x, WATER_LEVEL, z);
        if (y > WATER_LEVEL + 0.2) return new THREE.Vector3(x, y, z);
      }
      const fb = anchors[0];
      return new THREE.Vector3(
        fb.x,
        spec.id === 'alligator' ? WATER_LEVEL : Math.max(WATER_LEVEL + 0.3, groundHeightAt(fb.x, fb.z)),
        fb.z
      );
    }

    for (let attempt = 0; attempt < 42; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 42 + Math.random() * (PLAYABLE_RADIUS - 90);
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      if (isTrainingBayArea(x, z)) continue;
      const hab = getHabitatAt(x, z);
      const y = groundHeightAt(x, z);
      if (spec.canSwim && spec.category === 'bird' && (hab === 'lake' || hab === 'marsh')) {
        if (y < WATER_LEVEL - 0.1) return new THREE.Vector3(x, WATER_LEVEL, z);
      }
      if (!spec.habitats.includes(hab) && attempt < 28) continue;
      if (y < WATER_LEVEL + 0.15) continue;
      return new THREE.Vector3(x, y, z);
    }
    const rx = (Math.random() - 0.5) * 320;
    const rz = (Math.random() - 0.5) * 320;
    return new THREE.Vector3(rx, Math.max(WATER_LEVEL + 0.3, groundHeightAt(rx, rz)), rz);
  }

  private isAquaticSpecies(spec: SpeciesSpec): boolean {
    return spec.id === 'alligator' || spec.id === 'mallard_duck' || spec.id === 'canada_goose' || spec.id === 'snow_goose';
  }

  private isDryLand(x: number, z: number): boolean {
    return !isTrainingBayArea(x, z) && groundHeightAt(x, z) > WATER_LEVEL + 0.44 && !isWaterAt(x, z);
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
      if (!skyFlockOpts && !this.isAquaticSpecies(spec) && !this.isDryLand(spawn.x, spawn.z)) {
        this.pickDryTarget(anchorPos.x, anchorPos.z, Math.random() - 0.5, Math.random() - 0.5, 16, spawn);
      }
    } else {
      spawn = this.findSpawnPointForHabitat(spec);
    }

    const isAquatic = this.isAquaticSpecies(spec);
    const inWater = !skyFlockOpts && isAquatic && isWaterAt(spawn.x, spawn.z);
    const flyAltitude = skyFlockOpts ? skyFlockOpts.altitude : 0;
    spawn.y = (inWater ? WATER_LEVEL : Math.max(WATER_LEVEL + 0.12, groundHeightAt(spawn.x, spawn.z))) + flyAltitude;

    rig.root.position.copy(spawn);
    const headingRad = skyFlockOpts
      ? Math.atan2(skyFlockOpts.targetX - spawn.x, skyFlockOpts.targetZ - spawn.z)
      : Math.random() * Math.PI * 2;
    rig.root.rotation.y = headingRad;
    this.world.scene.add(rig.root);

    // Soft contact shadow directly under animal (shared geometry & material for zero overhead)
    const shadowSize = Math.max(0.7, spec.bodyScale * 1.4);
    const shadowPlane = new THREE.Mesh(this.sharedUnitPlaneGeo, this.sharedAnimalShadowMat!);
    shadowPlane.scale.set(shadowSize, shadowSize, 1);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(spawn.x, groundHeightAt(spawn.x, spawn.z) + 0.03, spawn.z);
    shadowPlane.visible = flyAltitude < 8;
    this.world.scene.add(shadowPlane);

    const initialBehavior: AnimalBehaviorState = skyFlockOpts
      ? 'fly'
      : inWater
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

    // Scenic common & new species herds across trails, meadows, prairie & alpine regions (balanced for crisp FPS)
    const extraCommonHerds: { id: SpeciesId; x: number; z: number; count: number }[] = [
      { id: 'roe_deer', x: -34, z: -42, count: 3 },
      { id: 'roe_deer', x: 56, z: 46, count: 3 },
      { id: 'roe_deer', x: -115, z: 86, count: 3 },
      { id: 'roe_deer', x: 28, z: -78, count: 2 },
      { id: 'fallow_deer', x: -88, z: 112, count: 3 },
      { id: 'fallow_deer', x: 96, z: -28, count: 3 },
      { id: 'red_deer', x: -135, z: -68, count: 3 },
      { id: 'red_deer', x: 128, z: 98, count: 3 },
      { id: 'elk', x: 170, z: 165, count: 2 },
      { id: 'moose', x: 35, z: -275, count: 2 },
      { id: 'wild_boar', x: -155, z: -125, count: 3 },
      { id: 'wild_boar', x: 42, z: -205, count: 2 },
      { id: 'red_fox', x: 42, z: -34, count: 2 },
      { id: 'red_fox', x: -24, z: 88, count: 2 },
      { id: 'rabbit', x: 30, z: 28, count: 3 },
      { id: 'rabbit', x: -32, z: 38, count: 3 },
      { id: 'european_hare', x: -118, z: 138, count: 3 },
      { id: 'pheasant', x: -48, z: 42, count: 3 },
      { id: 'pheasant', x: 78, z: 22, count: 3 },
      { id: 'wood_pigeon', x: 58, z: -38, count: 3 },
      { id: 'mallard_duck', x: 175, z: -145, count: 4 },
      { id: 'mallard_duck', x: -58, z: -58, count: 3 },
      { id: 'canada_goose', x: 58, z: 52, count: 3 },
      { id: 'canada_goose', x: 25, z: -315, count: 3 },
      { id: 'white_tailed_deer', x: 510, z: -515, count: 3 },
      { id: 'white_tailed_deer', x: 108, z: 72, count: 3 },
      { id: 'axis_deer', x: 490, z: -220, count: 3 },
      { id: 'mule_deer', x: -485, z: 495, count: 3 },
      { id: 'mule_deer', x: 205, z: 190, count: 3 },
      { id: 'black_bear', x: -185, z: -125, count: 2 },
      { id: 'coyote', x: 525, z: 68, count: 2 },
      { id: 'coyote', x: -95, z: 120, count: 2 },
      { id: 'bobcat', x: -515, z: 515, count: 2 },
      { id: 'mountain_goat', x: -275, z: -275, count: 3 },
      { id: 'pronghorn', x: 590, z: 42, count: 3 },
      { id: 'wild_turkey', x: 48, z: -48, count: 3 },
      { id: 'wild_turkey', x: 495, z: -515, count: 3 },
      { id: 'snow_goose', x: 165, z: -150, count: 3 },
      { id: 'ptarmigan', x: -268, z: -268, count: 3 },
      { id: 'bison', x: 585, z: 36, count: 4 },
      { id: 'mountain_lion', x: -530, z: 520, count: 2 },
      { id: 'brown_bear', x: -640, z: -480, count: 2 },
      { id: 'bighorn_sheep', x: 235, z: 225, count: 3 },
      { id: 'mallard_duck', x: 610, z: -140, count: 3 },
      { id: 'canada_goose', x: 590, z: -158, count: 3 },
      // ===== Golden Savanna (immediately visible near Outpost (960,-110) & Oasis (1085,-165)) =====
      { id: 'plains_zebra', x: 998, z: -128, count: 5 },
      { id: 'plains_zebra', x: 1098, z: -135, count: 4 },
      { id: 'banteng', x: 1038, z: -102, count: 4 },
      { id: 'banteng', x: 1142, z: -158, count: 3 },
      { id: 'african_lion', x: 1068, z: -64, count: 2 },
      { id: 'african_lion', x: 1165, z: -195, count: 2 },
      { id: 'pronghorn', x: 942, z: -165, count: 3 },
      // ===== High Alps (immediately visible around Outpost (-610,-860) & Glacial Tarn (-715,-925)) =====
      { id: 'alpine_ibex', x: -648, z: -892, count: 4 },
      { id: 'alpine_ibex', x: -755, z: -965, count: 4 },
      { id: 'himalayan_yak', x: -685, z: -905, count: 4 },
      { id: 'himalayan_yak', x: -782, z: -1012, count: 3 },
      { id: 'snow_leopard', x: -718, z: -992, count: 2 },
      { id: 'snow_leopard', x: -795, z: -1048, count: 2 },
      { id: 'mountain_goat', x: -662, z: -955, count: 3 },
      { id: 'golden_eagle', x: -740, z: -940, count: 2 },
      // ===== Everglades Bayou / Swamp (immediately visible around Outpost (-210,880) & channels) =====
      { id: 'alligator', x: -255, z: 935, count: 4 },
      { id: 'alligator', x: -320, z: 1045, count: 4 },
      { id: 'alligator', x: -395, z: 1098, count: 3 },
      { id: 'florida_panther', x: -268, z: 978, count: 2 },
      { id: 'florida_panther', x: -368, z: 1085, count: 2 },
      { id: 'mallard_duck', x: -295, z: 1015, count: 4 },
      { id: 'canada_goose', x: -345, z: 1075, count: 3 },
      // ===== Scenic Drinking Pond Wildlife Visitors =====
      { id: 'roe_deer', x: -42, z: 24, count: 2 },
      { id: 'fallow_deer', x: -115, z: -8, count: 2 },
      { id: 'plains_zebra', x: 975, z: -48, count: 3 },
      { id: 'banteng', x: 1015, z: -45, count: 2 },
      { id: 'mallard_duck', x: -48, z: 44, count: 2 },
      { id: 'mallard_duck', x: -132, z: -22, count: 2 },
    ];
    for (const herd of extraCommonHerds) {
      const spec = SPECIES_MAP[herd.id];
      const baseY = this.isAquaticSpecies(spec) && isWaterAt(herd.x, herd.z) ? WATER_LEVEL : groundHeightAt(herd.x, herd.z);
      const anchor = new THREE.Vector3(herd.x, baseY, herd.z);
      for (let i = 0; i < herd.count; i++) {
        this.spawnSingleAnimal(spec, anchor);
      }
    }

    // Cohesive V-Formation Flying Bird Flocks gliding calmly across valleys, canyons & lakes unless spooked by gunfire
    const flockConfigs: {
      id: SpeciesId;
      sx: number;
      sz: number;
      tx: number;
      tz: number;
      alt: number;
      count: number;
    }[] = [
      { id: 'mallard_duck', sx: -75, sz: -85, tx: 165, tz: -135, alt: 14.5, count: 6 },
      { id: 'canada_goose', sx: 95, sz: 90, tx: -110, tz: -55, alt: 18.5, count: 5 },
      { id: 'wood_pigeon', sx: -115, sz: 45, tx: 85, tz: -35, alt: 13.5, count: 5 },
      { id: 'mallard_duck', sx: 145, sz: -180, tx: -40, tz: 45, alt: 15.0, count: 5 },
      { id: 'canada_goose', sx: 15, sz: -230, tx: 45, tz: 115, alt: 19.0, count: 5 },
      { id: 'wood_pigeon', sx: 28, sz: 78, tx: -55, tz: -48, alt: 13.0, count: 5 },
      { id: 'mallard_duck', sx: 560, sz: -180, tx: 640, tz: -95, alt: 15.5, count: 5 },
      { id: 'canada_goose', sx: -590, sz: -420, tx: -480, tz: -520, alt: 18.0, count: 5 },
      { id: 'golden_eagle', sx: -545, sz: 510, tx: -420, tz: 455, alt: 22.0, count: 2 },
      { id: 'golden_eagle', sx: 215, sz: 215, tx: 330, tz: 140, alt: 23.0, count: 2 },
      // Duck Island Bay signature overhead waterfowl flocks circling right over the blind!
      { id: 'mallard_duck', sx: 142, sz: -120, tx: 192, tz: -162, alt: 11.2, count: 6 },
      { id: 'mallard_duck', sx: 194, sz: -126, tx: 146, tz: -158, alt: 12.6, count: 5 },
      { id: 'canada_goose', sx: 138, sz: -168, tx: 202, tz: -118, alt: 13.8, count: 4 },
      { id: 'snow_goose', sx: 150, sz: -195, tx: 55, tz: -95, alt: 16.5, count: 5 },
      { id: 'snow_goose', sx: 570, sz: -120, tx: 635, tz: -180, alt: 15.8, count: 4 },
    ];
    flockConfigs.forEach((fl, flIdx) => {
      const spec = SPECIES_MAP[fl.id];
      const flockId = `flock_${flIdx}`;
      const leaderPos = new THREE.Vector3(fl.sx, 0, fl.sz);
      const target = new THREE.Vector3(fl.tx, 0, fl.tz);
      const headingRad = Math.atan2(fl.tx - fl.sx, fl.tz - fl.sz);
      const calmSpeed = fl.id === 'golden_eagle' ? 1.85 : 1.25 + Math.random() * 0.35;
      const panicSpeed = fl.id === 'golden_eagle' ? 6.0 : 4.6 + Math.random() * 0.8;
      const flockGroup: SkyFlockGroup = {
        id: flockId,
        specId: fl.id,
        pos: leaderPos.clone(),
        target,
        headingRad,
        altitude: fl.alt,
        speed: calmSpeed,
        calmSpeed,
        panicSpeed,
        spookTimer: 0,
      };
      this.skyFlocks.push(flockGroup);
      this.skyFlockMap.set(flockId, flockGroup);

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
      mesh = new THREE.Mesh(
        this.sharedUnitPlaneGeo,
        isPaw ? this.sharedTrackMats!.paw : this.sharedTrackMats!.hoof
      );
      mesh.scale.set(decalSize, decalSize * 1.2, 1);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -headingRad;
    } else if (type === 'blood') {
      const mat =
        bleedRate === 'Vital'
          ? this.sharedTrackMats!.bloodVital
          : bleedRate === 'Medium'
          ? this.sharedTrackMats!.bloodMed
          : this.sharedTrackMats!.bloodLight;
      const size = bleedRate === 'Vital' ? 0.68 : bleedRate === 'Medium' ? 0.54 : 0.42;
      mesh = new THREE.Mesh(this.sharedUnitPlaneGeo, mat);
      mesh.scale.set(size, size, 1);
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
    if (e.code === 'KeyH' || e.code === 'KeyY') {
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
      if (this.activeVehicle) {
        audioEngine.playUiClick();
        this.exitActiveVehicle();
        return;
      }
      if (this.currentInteractAction) {
        audioEngine.playUiClick();
        this.currentInteractAction();
      }
      return;
    }
    if (e.code === 'KeyV') {
      this.summonAtv();
      return;
    }
    if (e.code === 'KeyB') {
      this.summonBoat();
      return;
    }
    if (e.code === 'KeyG' && this.inTrainingRange) {
      this.launchTrainingClay(e.shiftKey);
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
      if (this.isItemBlockedOnBoat(this.getActiveItem())) {
        this.callbacks.onNotify('Only callers, binoculars, or phone can be used on a boat', 'info');
        return;
      }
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
    if (item?.category === 'weapon' && item.caliber !== '12 Gauge' && item.fireMode !== 'bow') {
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
    if (this.activeVehicle?.kind === 'boat') {
      this.callbacks.onNotify('Firearms cannot be used on a boat — step off to reload', 'warn');
      return;
    }
    const maxMag = item.magSize || 4;
    const curMag = this.magCounts[item.id] ?? maxMag;

    const isShotgun = item.caliber === '12 Gauge';
    const isBow = item.fireMode === 'bow';
    const ammoId = this.getAmmoIdForWeapon(item);
    const reloadKind: ReloadAnimKind = isBow
      ? 'bow'
      : item.fireMode === 'pump'
      ? 'pump'
      : item.fireMode === 'lever'
      ? 'lever'
      : isShotgun
      ? 'shotgun'
      : 'rifle';

    if (this.inTrainingRange) {
      this.reloadLockTimer = isBow ? 0.85 : item.fireMode === 'pump' ? 1.25 : isShotgun ? 1.35 : 1.5;
      this.weaponRig.triggerReload(reloadKind);
      audioEngine.playReload(isShotgun);
      this.magCounts[item.id] = maxMag;
      this.callbacks.onNotify('Training Island: Unlimited range ammo (0 reserve spent)', 'info');
      return;
    }

    if (curMag >= maxMag) return;

    const reserve = this.getInventoryQty(ammoId);
    if (reserve <= 0) {
      this.callbacks.onNotify('Out of matching ammunition! Purchase more at the Lodge Shop.', 'warn');
      return;
    }

    const needed = Math.min(maxMag - curMag, reserve);
    this.reloadLockTimer = isBow ? 0.95 : item.fireMode === 'pump' ? 1.55 : isShotgun ? 1.65 : 1.85;
    this.weaponRig.triggerReload(reloadKind);
    audioEngine.playReload(isShotgun);

    this.magCounts[item.id] = curMag + needed;
    this.callbacks.onConsumeItem(ammoId, needed);
    this.callbacks.onNotify(
      isBow ? 'Nocked Carbon Broadhead Arrow' : `Reloaded ${needed} ${ITEM_MAP[ammoId]?.name || 'rounds'}`,
      'info'
    );
  }

  private usePrimaryAction() {
    const item = this.getActiveItem();
    if (!item) return;
    if (this.isItemBlockedOnBoat(item)) {
      this.callbacks.onNotify('Only callers, binoculars, or phone can be used on a boat', 'info');
      return;
    }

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
      } else if (item.id === 'cons_wind_powder') {
        const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const card = dirs[Math.round(((this.weather.windDirectionDeg % 360) / 45)) % 8];
        this.callbacks.onNotify(
          `Wind Drift Test: ${this.weather.windSpeedMs.toFixed(1)} m/s blowing ${Math.round(this.weather.windDirectionDeg)}° (${card}).`,
          'info'
        );
      } else if (item.id === 'cons_field_firstaid') {
        this.stamina = 100;
        this.sprintExhausted = false;
        this.staminaBoostTimer = 240;
        this.callbacks.onNotify('Field Tonic used — full stamina & steady aim!', 'success');
      } else if (item.id === 'cons_attractant_salt' || item.id === 'cons_doe_estrus') {
        const targetCats = item.id === 'cons_doe_estrus' ? ['deer'] : ['deer', 'mammal'];
        let lured = 0;
        for (const a of this.animals) {
          if (a.health <= 0 || a.alertState === 'spooked') continue;
          if (!targetCats.includes(a.spec.category)) continue;
          if (a.pos.distanceTo(this.playerPos) <= 210) {
            a.behavior = 'investigate';
            a.alertState = 'suspicious';
            const dirToPlayer = this._v1.copy(this.playerPos).sub(a.pos).normalize();
            a.targetPos.copy(this.playerPos).addScaledVector(dirToPlayer, -20);
            a.stateTimer = 22 + Math.random() * 10;
            lured++;
          }
        }
        this.callbacks.onNotify(
          lured > 0
            ? `${item.name} deployed — ${lured} nearby animal${lured === 1 ? '' : 's'} drawn downwind!`
            : `${item.name} deployed — scent drift active in area.`,
          'success'
        );
      } else if (item.id === 'cons_hand_warmers') {
        this.stamina = 100;
        this.sprintExhausted = false;
        this.staminaBoostTimer = 300;
        this.scentMaskedTimer = Math.max(this.scentMaskedTimer, 180);
        this.callbacks.onNotify('Thermal Pack active — steady hands & stamina boost for 5 min!', 'success');
      } else if (item.id === 'cons_range_snack') {
        this.stamina = 100;
        this.sprintExhausted = false;
        this.staminaBoostTimer = 210;
        this.callbacks.onNotify('Trail Jerky Ration eaten — full stamina restored!', 'success');
      } else if (item.id === 'cons_duck_decoys') {
        let calmed = 0;
        for (const a of this.animals) {
          if (a.health <= 0 || a.spec.category !== 'bird' || !a.spec.canSwim) continue;
          if (a.pos.distanceTo(this.playerPos) <= 220) {
            a.alertState = 'calm';
            a.behavior = 'investigate';
            a.targetPos.set(
              this.playerPos.x + (Math.random() - 0.5) * 28,
              WATER_LEVEL,
              this.playerPos.z + (Math.random() - 0.5) * 28
            );
            a.stateTimer = 24;
            calmed++;
          }
        }
        this.callbacks.onNotify(
          calmed > 0
            ? `Mallard Decoys spread — ${calmed} waterfowl drawn to your bay!`
            : 'Mallard Decoys deployed — ready for incoming flocks.',
          'success'
        );
      } else {
        this.stamina = 100;
        this.sprintExhausted = false;
        this.staminaBoostTimer = 180;
        this.callbacks.onNotify('Stamina restored & recovery boosted!', 'success');
      }
      return;
    }

    // 4. Firearms & Compound Bow
    if (item.category !== 'weapon') return;
    if (this.shotCooldown > 0 || this.reloadLockTimer > 0) return;

    const isShotgun = item.caliber === '12 Gauge';
    const isBow = item.fireMode === 'bow';
    const fireMode = item.fireMode || (isShotgun ? 'break' : 'bolt');
    const curMag = this.magCounts[item.id] ?? (item.magSize || 4);
    if (!this.inTrainingRange && curMag <= 0) {
      this.triggerManualReload();
      return;
    }

    const ammoId = this.getAmmoIdForWeapon(item);
    const ammo = ITEM_MAP[ammoId];

    // Infinite ammo ONLY inside the Training Island (zero bullet loss on island, exact restore on exit)
    if (!this.inTrainingRange) {
      this.magCounts[item.id] = curMag - 1;
    }
    this.shotCooldown = isBow ? 0.55 : fireMode === 'pump' ? 0.52 : fireMode === 'lever' ? 0.68 : isShotgun ? 0.38 : 1.05;
    this.weaponRig.triggerShoot(fireMode);
    if (isBow) {
      audioEngine.playBowRelease();
    } else {
      audioEngine.playGunshot(isShotgun ? 'shotgun' : 'rifle');
      if (!isShotgun) audioEngine.playBoltCycle();
    }

    // Camera recoil kick scaled to caliber & weapon platform
    const recoilScale = item.recoil || 1.0;
    const kickPitch = isBow ? 0.01 : (isShotgun ? 0.036 : 0.025) * recoilScale;
    this.pitch = THREE.MathUtils.clamp(this.pitch + kickPitch, -1.42, 1.42);
    this.yaw += (Math.random() - 0.5) * (isBow ? 0.004 : 0.011 * recoilScale);

    // Alert all wildlife and sky birds within acoustic radius (compound bow is near-silent!)
    const shotPos = this.playerPos.clone();
    const animalSpookDist = isBow ? 24 : 175;
    const flockSpookDist = isBow ? 42 : 260;
    if (!isBow) {
      this.world.spookAmbientBirds();
    }
    for (const fl of this.skyFlocks) {
      if (Math.hypot(fl.pos.x - shotPos.x, fl.pos.z - shotPos.z) < flockSpookDist) {
        fl.spookTimer = isBow ? 4.0 : 9.5;
      }
    }
    for (const a of this.animals) {
      if (a.health <= 0) continue;
      const dist = a.pos.distanceTo(shotPos);
      if (dist < animalSpookDist) {
        a.alertState = 'spooked';
        a.suspicion = 1;
        this.makeAnimalFleeFrom(a, shotPos);
      }
    }

    // Broadcast shot tracer/sound to Co-Op teammates
    this._dirFwd.set(0, 0, -1).applyEuler(this.camera.rotation);
    this.weaponRig.getMuzzleWorldPos(this._v1);
    this.callbacks.onEmitPlayerShot?.({
      x: this._v1.x,
      y: this._v1.y,
      z: this._v1.z,
      dx: this._dirFwd.x,
      dy: this._dirFwd.y,
      dz: this._dirFwd.z,
      weaponMode: this.currentVisualMode,
    });

    // Ballistics Raycast (1 bullet for rifle/slug/arrow, N pellets with choke spread for buck/birdshot)
    const pellets = ammo?.pellets || 1;
    const isHeritageDouble = item.id === 'shotgun_vintage_double';
    const spreadRad =
      pellets > 1
        ? ammoId === 'ammo_12g_birdshot'
          ? isHeritageDouble
            ? 0.088
            : 0.068
          : isHeritageDouble
          ? 0.056
          : 0.036
        : this.isAiming
        ? isBow
          ? 0.0022
          : 0.0008
        : isBow
        ? 0.018
        : 0.015;
    let anyVitalHit = false;
    let hitRegistered = false;

    const maxRange = item.effectiveRange ? item.effectiveRange * 1.45 : 320;
    this._dirFwd.set(0, 0, -1).applyEuler(this.camera.rotation);
    this._dirRight.set(1, 0, 0).applyEuler(this.camera.rotation);
    this._dirUp.set(0, 1, 0).applyEuler(this.camera.rotation);

    // Pre-cull hit meshes by distance & wide view cone for fast raycasting (wider cone for flying birds)
    const hitMeshesAll: { obj: THREE.Object3D; animal: AnimalInstance; zone: AnatomicalZone }[] = [];
    const candidateObjs: THREE.Object3D[] = [];
    for (const a of this.animals) {
      if (a.health <= 0) continue;
      this._v2.copy(a.pos).sub(this.camera.position);
      const distSq = this._v2.lengthSq();
      if (distSq > maxRange * maxRange) continue;
      const invLen = 1 / (Math.sqrt(distSq) || 1);
      const minDot = a.spec.category === 'bird' ? 0.80 : 0.88;
      if (this._v2.dot(this._dirFwd) * invLen < minDot) continue;
      for (const hm of a.rig.hitMeshes) {
        hitMeshesAll.push({ obj: hm.mesh, animal: a, zone: hm.zone });
        candidateObjs.push(hm.mesh);
      }
    }

    let rangeHitResult: { hit: boolean; label: string; bullseye: boolean; isClay: boolean } | null = null;
    for (let p = 0; p < pellets; p++) {
      // True uniform circular disc spread for natural shotgun patterns
      const rad = pellets > 1 ? Math.sqrt(Math.random()) * spreadRad : Math.random() * spreadRad;
      const ang = Math.random() * Math.PI * 2;
      const dir = this._v3
        .copy(this._dirFwd)
        .addScaledVector(this._dirRight, Math.cos(ang) * rad)
        .addScaledVector(this._dirUp, Math.sin(ang) * rad)
        .normalize();

      this._raycaster.set(this.camera.position, dir);
      this._raycaster.far = maxRange;

      if (this.inTrainingRange) {
        const rHit = this.trainingRange.handleShotRay(this._raycaster, pellets > 1);
        if (rHit && (!rangeHitResult || rHit.bullseye || rHit.isClay)) {
          rangeHitResult = rHit;
        }
      }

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
        const minFalloff = a.spec.category === 'bird' ? 0.62 : 0.2;
        const rangeFalloff = Math.max(minFalloff, 1 - distM / ((item.effectiveRange || 220) * 1.45));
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

    if (rangeHitResult) {
      this.callbacks.onNotify(rangeHitResult.label, rangeHitResult.bullseye ? 'success' : 'info');
    } else if (hitRegistered) {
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

  private pollGamepad(dt: number) {
    if (!this.savedState.settings.gamepadSupport) return;
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gamepads[0];
    if (!gp || !gp.connected) return;

    const moveX = gp.axes[0] || 0;
    const moveZ = gp.axes[1] || 0;
    const deadzone = 0.15;

    if (Math.abs(moveX) > deadzone || Math.abs(moveZ) > deadzone) {
      const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.sin(this.yaw + Math.PI / 2), 0, Math.cos(this.yaw + Math.PI / 2));
      const speed = this.isSprinting ? 6.2 : this.isCrouching ? 2.1 : 4.3;
      this.playerPos.addScaledVector(fwd, -moveZ * speed * dt);
      this.playerPos.addScaledVector(right, moveX * speed * dt);
    }

    const lookX = gp.axes[2] || 0;
    const lookY = gp.axes[3] || 0;
    if (Math.abs(lookX) > deadzone || Math.abs(lookY) > deadzone) {
      const sens = 1.8 * (this.savedState.settings.mouseSensitivity || 1.0);
      this.yaw -= lookX * sens * dt;
      this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch - lookY * sens * dt));
    }

    if (gp.buttons[0]?.pressed && this.playerPos.y <= groundHeightAt(this.playerPos.x, this.playerPos.z) + 0.1) {
      this.playerVel.y = 6.2;
    }
    if (gp.buttons[2]?.pressed) {
      this.triggerManualReload();
    }
    if (gp.buttons[7]?.pressed) {
      this.usePrimaryAction();
    }
    this.isAiming = gp.buttons[6]?.pressed || false;
  }

  private updatePlayer(dt: number) {
    if (this.uiBlocked) return;

    this.pollGamepad(dt);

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

    const kbForward = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const kbStrafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const forwardInput = kbForward !== 0 ? kbForward : this.touchMoveY;
    const strafeInput = kbStrafe !== 0 ? kbStrafe : this.touchMoveX;
    const wantsSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint) &&
      forwardInput > 0.25 &&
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
    if (Math.abs(forwardInput) > 0.04 || Math.abs(strafeInput) > 0.04) {
      const mag = Math.min(1, Math.hypot(forwardInput, strafeInput));
      this._v1.x = -sinY * forwardInput + cosY * strafeInput;
      this._v1.z = -cosY * forwardInput - sinY * strafeInput;
      this._v1.normalize().multiplyScalar(moveSpeed * mag);
      this.swayPhase += dt * (this.isSprinting ? 7.4 : this.isCrouching ? 4.8 : 7.0) * mag;
    }

    const nextX = this.playerPos.x + this._v1.x * dt;
    const nextZ = this.playerPos.z + this._v1.z * dt;

    // Bridge & floor detection (uses shared arched bridge math so visuals & collision match exactly)
    const isOnBridgeAt = (x: number, z: number) => getBridgeDeckYAt(x, z) !== null;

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

    for (const c of this.harbour.colliders) {
      if (nextX + pr > c.minX && nextX - pr < c.maxX && this.playerPos.z + pr > c.minZ && this.playerPos.z - pr < c.maxZ) {
        blockedX = true;
      }
      if (this.playerPos.x + pr > c.minX && this.playerPos.x - pr < c.maxX && nextZ + pr > c.minZ && nextZ - pr < c.maxZ) {
        blockedZ = true;
      }
    }

    if (this.inTrainingRange) {
      for (const c of this.trainingRange.colliders) {
        if (nextX + pr > c.minX && nextX - pr < c.maxX && this.playerPos.z + pr > c.minZ && this.playerPos.z - pr < c.maxZ) {
          blockedX = true;
        }
        if (this.playerPos.x + pr > c.minX && this.playerPos.x - pr < c.maxX && nextZ + pr > c.minZ && nextZ - pr < c.maxZ) {
          blockedZ = true;
        }
      }
    }

    // O(1) spatial hash grid lookup for nearby trees (avoids ~4,500 checks/frame)
    const pCellX = Math.floor(this.playerPos.x / this.treeCellSize);
    const pCellZ = Math.floor(this.playerPos.z / this.treeCellSize);
    for (let dxC = -1; dxC <= 1; dxC++) {
      for (let dzC = -1; dzC <= 1; dzC++) {
        const key = ((pCellX + dxC + 512) << 12) | (pCellZ + dzC + 512);
        const bucket = this.treeGrid.get(key);
        if (!bucket) continue;
        for (let t = 0; t < bucket.length; t++) {
          const tree = bucket[t];
          if (Math.hypot(nextX - tree.x, this.playerPos.z - tree.z) < tree.radius + pr) blockedX = true;
          if (Math.hypot(this.playerPos.x - tree.x, nextZ - tree.z) < tree.radius + pr) blockedZ = true;
        }
      }
    }

    const trainingFloorAt = (fx: number, fz: number): number | null => {
      if (!isTrainingRangeArea(fx, fz)) return null;
      for (const rf of this.trainingRange.floors) {
        if (fx >= rf.minX && fx <= rf.maxX && fz >= rf.minZ && fz <= rf.maxZ) return rf.y;
      }
      return null;
    };

    // Walkable shallow water up to 0.85m depth — only inside real visible water basins
    const WADE_MAX_DEPTH = 0.85;
    const curFloor = groundHeightAt(this.playerPos.x, this.playerPos.z);
    if (
      !isOnBridgeAt(nextX, this.playerPos.z) &&
      trainingFloorAt(nextX, this.playerPos.z) === null &&
      this.harbour.getFloorHeight(nextX, this.playerPos.z) === null
    ) {
      if (isWaterAt(nextX, this.playerPos.z)) {
        const hx = groundHeightAt(nextX, this.playerPos.z);
        if (hx < WATER_LEVEL - WADE_MAX_DEPTH && hx < curFloor) {
          blockedX = true;
          this.waterDepthWarn = true;
        }
      }
    }
    if (
      !isOnBridgeAt(this.playerPos.x, nextZ) &&
      trainingFloorAt(this.playerPos.x, nextZ) === null &&
      this.harbour.getFloorHeight(this.playerPos.x, nextZ) === null
    ) {
      if (isWaterAt(this.playerPos.x, nextZ)) {
        const hz = groundHeightAt(this.playerPos.x, nextZ);
        if (hz < WATER_LEVEL - WADE_MAX_DEPTH && hz < curFloor) {
          blockedZ = true;
          this.waterDepthWarn = true;
        }
      }
    }

    if (!blockedX && (Math.hypot(nextX, this.playerPos.z) < PLAYABLE_RADIUS || isTrainingRangeArea(nextX, this.playerPos.z))) {
      this.playerPos.x = nextX;
    }
    if (!blockedZ && (Math.hypot(this.playerPos.x, nextZ) < PLAYABLE_RADIUS || isTrainingRangeArea(this.playerPos.x, nextZ))) {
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

    // Bridge height check over Mossbrook River & Harbour/Outpost/Range timber platforms
    const bridgeDeckY = getBridgeDeckYAt(this.playerPos.x, this.playerPos.z);
    const lodgeFloor = this.lodge.getFloorHeight(this.playerPos.x, this.playerPos.z);
    const harbourFloor = this.harbour.getFloorHeight(this.playerPos.x, this.playerPos.z);
    const rangeFloor = trainingFloorAt(this.playerPos.x, this.playerPos.z);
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
    const terrainSolidY = (() => {
      const px = this.playerPos.x;
      const pz = this.playerPos.z;
      const r0 = this.world.sampleRenderedTerrainY(px, pz);
      const rN = this.world.sampleRenderedTerrainY(px, pz - 0.42);
      const rS = this.world.sampleRenderedTerrainY(px, pz + 0.42);
      const rE = this.world.sampleRenderedTerrainY(px + 0.42, pz);
      const rW = this.world.sampleRenderedTerrainY(px - 0.42, pz);
      return Math.max(groundHeightAt(px, pz), r0, (r0 + Math.max(rN, rS, rE, rW)) * 0.5);
    })();
    const groundY =
      lodgeFloor !== null
        ? lodgeFloor
        : harbourFloor !== null
        ? harbourFloor
        : rangeFloor !== null
        ? rangeFloor
        : outpostFloor !== null
        ? outpostFloor
        : bridgeDeckY !== null
        ? bridgeDeckY
        : terrainSolidY;

    const eyeH = this.isCrouching ? 1.05 : 1.68;
    const targetEyeY = groundY + eyeH;
    // Hard floor clamp guarantees camera can never lag below a steep rising alpine slope!
    if (this.playerPos.y < targetEyeY - 0.14) {
      this.playerPos.y = targetEyeY - 0.14;
      this.playerVel.y = 0;
      this.isGrounded = true;
    } else if (this.playerPos.y <= targetEyeY) {
      this.playerPos.y = THREE.MathUtils.lerp(this.playerPos.y, targetEyeY, 1 - Math.exp(-18 * dt));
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
        lodgeFloor !== null || outpostFloor !== null || harbourFloor !== null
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
    const activeWep = this.getActiveItem();
    const targetFov = this.isAiming
      ? activeWep?.fireMode === 'bow'
        ? baseFov * 0.78
        : activeWep?.caliber === '12 Gauge'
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

    // Periodic distant wildlife calls (zero-alloc scan)
    this.ambientCallTimer -= dt;
    if (this.ambientCallTimer <= 0) {
      this.ambientCallTimer = 6.2 + Math.random() * 5.0;
      let pick: AnimalInstance | null = null;
      let seen = 0;
      for (let i = 0; i < this.animals.length; i++) {
        const cand = this.animals[i];
        if (cand.health <= 0 || cand.alertState === 'spooked' || cand.harvested) continue;
        const d = cand.pos.distanceTo(this.playerPos);
        if (d > 18 && d < 160) {
          seen++;
          if (Math.random() < 1 / seen) pick = cand;
        }
      }
      if (pick) {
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
    // Build exact camera FOV frustum once per frame (zero allocations) for smart animal culling
    this.camera.updateMatrixWorld();
    this._projScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this._camFrustum.setFromProjectionMatrix(this._projScreenMatrix);

    // Advance cohesive V-formation sky flocks slowly overhead unless spooked by a gunshot
    for (const fl of this.skyFlocks) {
      if (fl.spookTimer > 0) fl.spookTimer = Math.max(0, fl.spookTimer - dt);
      fl.speed = fl.spookTimer > 0 ? fl.panicSpeed : fl.calmSpeed;

      const fdx = fl.target.x - fl.pos.x;
      const fdz = fl.target.z - fl.pos.z;
      const fdist = Math.hypot(fdx, fdz);
      if (fdist < 14) {
        const nextWaypoints = [
          { x: 0, z: -25 },
          { x: 145, z: -135 },
          { x: 168, z: -142 },
          { x: 192, z: -162 },
          { x: -75, z: -65 },
          { x: 65, z: 58 },
          { x: -125, z: 105 },
          { x: 25, z: -260 },
          { x: 585, z: -140 },
          { x: -530, z: 520 },
          { x: -620, z: -470 },
          { x: 495, z: -490 },
        ];
        const pick = nextWaypoints[Math.floor(Math.random() * nextWaypoints.length)];
        fl.target.set(
          pick.x + (Math.random() - 0.5) * 40,
          0,
          pick.z + (Math.random() - 0.5) * 40
        );
        fl.altitude = 10.5 + Math.random() * 6.0;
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
        this._cullSphere.center.set(a.pos.x, a.pos.y + 0.65, a.pos.z);
        this._cullSphere.radius = 2.6;
        const deadInFov = dDead < drawLimit && (dDead < 2.8 || this._camFrustum.intersectsSphere(this._cullSphere));
        a.rig.root.visible = deadInFov;
        a.rig.setCastShadow(shadowsEnabled && deadInFov && dDead < 32);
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
      let activeFlockSpeed = 0;
      if (a.skyPatrol && a.flockId) {
        const fl = this.skyFlockMap.get(a.flockId);
        if (fl) {
          activeFlockSpeed = fl.speed;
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
        const isMovingNow = this.keys.size > 0 || Math.hypot(this.touchMoveX, this.touchMoveY) > 0.12;
        const moveNoise = isMovingNow && distToPlayer < noiseRange;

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
        const isAquatic = this.isAquaticSpecies(a.spec);
        if (isAquatic && isWaterAt(a.pos.x, a.pos.z)) {
          a.behavior = roll < (a.spec.id === 'alligator' ? 0.78 : 0.65) ? 'swim' : 'idle';
          a.stateTimer = 5 + Math.random() * 6;
          a.targetPos.set(
            a.homePos.x + (Math.random() - 0.5) * 32,
            WATER_LEVEL,
            a.homePos.z + (Math.random() - 0.5) * 32
          );
        } else if (roll < 0.32 && a.spec.category !== 'bird' && a.spec.id !== 'alligator') {
          // Walk to the nearest small scenic pond / oasis / tarn shoreline to drink!
          let bestPond = null as (typeof DRINKING_PONDS)[number] | null;
          let bestDist = 145;
          for (let pi = 0; pi < DRINKING_PONDS.length; pi++) {
            const pond = DRINKING_PONDS[pi];
            const pd = Math.hypot(a.pos.x - pond.cx, a.pos.z - pond.cz);
            if (pd < bestDist) {
              bestDist = pd;
              bestPond = pond;
            }
          }
          if (bestPond) {
            const ang = Math.atan2(a.pos.z - bestPond.cz, a.pos.x - bestPond.cx) + (Math.random() - 0.5) * 0.6;
            const bankR = bestPond.radius * 0.96 + 2.2;
            const bx = bestPond.cx + Math.cos(ang) * (bankR / bestPond.sx);
            const bz = bestPond.cz + Math.sin(ang) * (bankR / bestPond.sz);
            if (this.isDryLand(bx, bz)) {
              a.targetPos.set(bx, groundHeightAt(bx, bz), bz);
              a.washTargetPos = new THREE.Vector3(bestPond.cx, WATER_LEVEL, bestPond.cz);
              a.behavior = 'walk';
              a.stateTimer = 14;
            } else {
              a.behavior = 'eat';
              a.stateTimer = 4 + Math.random() * 5;
            }
          } else {
            a.behavior = 'walk';
            a.stateTimer = 5 + Math.random() * 7;
            this.pickDryTarget(
              a.homePos.x,
              a.homePos.z,
              Math.random() - 0.5,
              Math.random() - 0.5,
              14 + Math.random() * 24,
              a.targetPos
            );
          }
        } else if (roll < 0.56) {
          a.behavior = 'walk';
          a.stateTimer = 5 + Math.random() * 7;
          if (!isAquatic) {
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
        } else if (roll < 0.72) {
          a.behavior = 'eat';
          a.stateTimer = 4 + Math.random() * 6;
          if (Math.random() < 0.25) {
            this.createTrackEvidence('feeding', a.spec.id, a.gender, a.id, a.pos.x, a.pos.z, a.headingRad);
          }
        } else if (roll < 0.83) {
          a.behavior = 'groom';
          a.stateTimer = 3.5 + Math.random() * 4;
        } else if (roll < 0.91) {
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
      else if (a.behavior === 'fly') {
        speed = a.skyPatrol
          ? (activeFlockSpeed || 1.45)
          : a.alertState === 'spooked'
          ? Math.min(5.2, a.spec.flySpeed || 5.0)
          : 1.85;
      }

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

          const isAquaticMove = this.isAquaticSpecies(a.spec);
          // Smart lookahead water avoidance so ALL terrestrial animals steer cleanly around lakes, ponds & rivers
          if (a.behavior !== 'fly' && !isAquaticMove) {
            const lookNear = Math.max(2.4, speed * dt * 4.5);
            const lookFar = Math.max(7.0, speed * 1.4);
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

          const flockFollowPad = speed > 6 ? 1.25 : 0.45;
          const moveStep = a.skyPatrol ? Math.min(distT, (speed + flockFollowPad) * dt) : speed * dt;
          const nx = a.pos.x + Math.sin(a.headingRad) * moveStep;
          const nz = a.pos.z + Math.cos(a.headingRad) * moveStep;

          if (a.behavior === 'fly' || isAquaticMove || this.isDryLand(nx, nz)) {
            a.pos.x = THREE.MathUtils.clamp(nx, -PLAYABLE_RADIUS + 15, PLAYABLE_RADIUS - 15);
            a.pos.z = THREE.MathUtils.clamp(nz, -PLAYABLE_RADIUS + 15, PLAYABLE_RADIUS - 15);
          } else {
            // Hard safety backup: never step onto water/wet banks; turn directly inland!
            a.headingRad += Math.PI * 0.72;
            this.pickDryTarget(
              a.pos.x,
              a.pos.z,
              Math.sin(a.headingRad),
              Math.cos(a.headingRad),
              28,
              a.targetPos
            );
          }
        } else if (a.behavior === 'fly') {
          if (!a.skyPatrol) {
            a.behavior = 'idle';
            a.flyAltitude = 0;
            a.alertState = 'calm';
          }
        } else if (a.washTargetPos) {
          // Arrived at the water's edge: turn cleanly to face the pond and lower head to drink!
          a.headingRad = Math.atan2(a.washTargetPos.x - a.pos.x, a.washTargetPos.z - a.pos.z);
          a.behavior = 'drink';
          a.stateTimer = 7.5 + Math.random() * 4.5;
          a.washTargetPos = null;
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

      const isAquaticNow = this.isAquaticSpecies(a.spec);
      let isWetHere = isWaterAt(a.pos.x, a.pos.z);
      // Emergency shore rescue: if a land animal ever gets pushed onto water, pull it smoothly onto nearest dry shore
      if (!isAquaticNow && a.behavior !== 'fly' && (isWetHere || groundHeightAt(a.pos.x, a.pos.z) <= WATER_LEVEL + 0.12)) {
        const drySpot = this.findNearestReachableShore(a.pos.x, a.pos.z);
        if (drySpot) {
          const sx = drySpot.x - a.pos.x;
          const sz = drySpot.z - a.pos.z;
          const sd = Math.hypot(sx, sz) || 1;
          a.pos.x += (sx / sd) * Math.min(sd, 6.0 * dt);
          a.pos.z += (sz / sd) * Math.min(sd, 6.0 * dt);
          a.headingRad = Math.atan2(sx, sz);
          isWetHere = isWaterAt(a.pos.x, a.pos.z);
        }
      }

      const gy = this.world.sampleRenderedTerrainY(a.pos.x, a.pos.z);
      a.pos.y = (isAquaticNow && isWetHere && !a.skyPatrol ? WATER_LEVEL : Math.max(WATER_LEVEL + 0.08, gy)) + a.flyAltitude;

      a.rig.root.position.copy(a.pos);
      a.rig.root.rotation.set(0, a.headingRad, 0);

      // Smart FOV Frustum Culling: hide animals when outside camera FOV (AI/simulation keeps running!)
      let isVisibleToCam = distToPlayer < drawLimit;
      if (isVisibleToCam && distToPlayer >= 2.8) {
        this._cullSphere.center.set(a.pos.x, a.pos.y + (a.spec.category === 'bird' ? 0.35 : 0.95), a.pos.z);
        this._cullSphere.radius =
          a.spec.id === 'moose' || a.spec.id === 'elk' || a.spec.id === 'bison' || a.spec.id === 'alligator' ? 3.4 : 2.3;
        isVisibleToCam = this._camFrustum.intersectsSphere(this._cullSphere);
      }
      a.rig.root.visible = isVisibleToCam;
      a.rig.setCastShadow(shadowsEnabled && isVisibleToCam && distToPlayer < 32);

      a.shadowPlane.position.set(a.pos.x, gy + 0.05, a.pos.z);
      a.shadowPlane.visible = isVisibleToCam && a.flyAltitude < 8 && distToPlayer < 80;

      // Skip skeletal animation math completely while animal is outside your FOV!
      if (!isVisibleToCam) continue;
      const isFar = distToPlayer > 32 && a.hits.length === 0 && a.alertState === 'calm';
      const isVeryFar = distToPlayer > 68;
      const shouldAnimate =
        !isFar || (isVeryFar ? (this._frameTick + idx) % 6 === 0 : (this._frameTick + idx) % 2 === 0);

      if (shouldAnimate) {
        const animDt = isVeryFar ? dt * 4 : isFar ? dt * 2 : dt;
        const headLookYaw =
          a.behavior === 'alert'
            ? Math.sin(a.animPhase * 1.45) * 0.42
            : a.behavior === 'idle'
            ? Math.sin(a.animPhase * 0.48) * 0.32 + Math.sin(a.animPhase * 1.15) * 0.08
            : Math.sin(a.animPhase * 0.6) * 0.16;
        const headLookPitch =
          a.behavior === 'alert'
            ? Math.sin(a.animPhase * 0.9) * 0.06
            : a.behavior === 'idle'
            ? Math.sin(a.animPhase * 0.36 + 0.7) * 0.08
            : 0;
        const isWounded = a.hits.length > 0;
        a.rig.applyAnimation(a.behavior, a.animPhase, animDt, headLookYaw, headLookPitch, isWounded);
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
      for (const t of this.harbour.interactTargets) {
        const d = t.position.distanceTo(this.playerPos);
        if (d < bestDist) {
          bestDist = d;
          this.currentInteractPrompt = `[E] ${t.label}`;
          this.currentInteractAction = () => {
            if (this.callbacks.onOpenVehicleShop) this.callbacks.onOpenVehicleShop();
            else this.callbacks.onOpenShop();
          };
        }
      }
      if (this.inTrainingRange) {
        for (const t of this.trainingRange.interactTargets) {
          const d = t.position.distanceTo(this.playerPos);
          if (d < bestDist) {
            bestDist = d;
            this.currentInteractPrompt = `[E] ${t.label}`;
            this.currentInteractAction = () => {
              if (t.type === 'clay_launch') {
                this.trainingRange.launchClay(false);
                this.callbacks.onNotify('Clay Pigeon Launched!', 'info');
              } else if (t.type === 'clay_double') {
                this.trainingRange.launchClay(true);
                this.callbacks.onNotify('Double Skeet Pair Launched!', 'info');
              } else if (t.type === 'clay_auto') {
                const autoOn = this.trainingRange.toggleAutoTrap();
                this.callbacks.onNotify(autoOn ? 'Auto-Trap Skeet Enabled' : 'Auto-Trap Skeet Disabled', 'info');
              } else if (t.type === 'shop') {
                this.callbacks.onOpenShop();
              }
            };
          }
        }
      }

      // 3b. Drivable ATV & Boats interaction
      if (this.activeVehicle) {
        const vehLabel =
          this.activeVehicle.kind === 'atv'
            ? this.atvEntry?.variant === 'pro' ? 'Expedition 4x4 ATV' : 'Ranger 4x4 ATV'
            : this.boatEntries[this.activeVehicle.index]?.label || 'Boat';
        this.currentInteractPrompt = `[E] Exit ${vehLabel}`;
        this.currentInteractAction = () => this.exitActiveVehicle();
      } else {
        if (this.atvEntry) {
          const dAtv = this.atvEntry.pos.distanceTo(this.playerPos);
          if (dAtv < 3.9 && dAtv < bestDist + 0.7) {
            bestDist = dAtv;
            this.currentInteractPrompt = `[E] Ride ${this.atvEntry.variant === 'pro' ? 'Expedition 4x4 ATV' : 'Ranger 4x4 ATV'}`;
            this.currentInteractAction = () => {
              this.activeVehicle = { kind: 'atv', index: 0 };
              this.isAiming = false;
              this.isCrouching = false;
              this.weaponRig.setAiming(false);
              this.callbacks.onNotify('Driving ATV — W/S Throttle · A/D Steer · Space Brake · E Exit', 'info');
            };
          }
        }
        for (let bi = 0; bi < this.boatEntries.length; bi++) {
          const b = this.boatEntries[bi];
          const dBoat = b.pos.distanceTo(this.playerPos);
          if (dBoat < 4.5 && dBoat < bestDist + 1.1) {
            bestDist = dBoat;
            this.currentInteractPrompt = `[E] Board ${b.label}`;
            this.currentInteractAction = () => {
              this.activeVehicle = { kind: 'boat', index: bi };
              this.isCrouching = false;
              this.isAiming = false;
              this.weaponRig.setAiming(false);
              this.syncEquippedVisual();
              this.callbacks.onNotify(`Sailing ${b.label} — W/S Throttle · Shift Boost · A/D Steer · Callers/Binoculars/Phone Only · E Exit`, 'info');
            };
          }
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
          const lookX = -Math.sin(this.yaw);
          const lookZ = -Math.cos(this.yaw);
          this.world.updateEnvironment(
            this.savedState.timeOfDayMinutes,
            this.weather,
            mDt,
            this.playerPos,
            this.lightningFlash,
            lookX,
            lookZ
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

      if (!this.activeVehicle) {
        this.updatePlayer(dt);
      } else {
        this.pollGamepad(dt);
        this.shotCooldown = Math.max(0, this.shotCooldown - dt);
        this.reloadLockTimer = Math.max(0, this.reloadLockTimer - dt);
      }
      this.updateVehicles(dt);
      this.syncTrainingRangeState();
      if (this._frameTick % 12 === 0) {
        const tdx = this.playerPos.x - 590;
        const tdz = this.playerPos.z - 700;
        const tMax = Math.max(300, this.savedState.settings.drawDistance + 170);
        this.trainingRange.setVisible(tdx * tdx + tdz * tdz < tMax * tMax);
      }
      this.trainingRange.update(dt, this.inTrainingRange);
      this.updateAnimals(dt);
      this.updateRemoteAvatars(dt);
      this.updateInteractionsAndTracking();

      const insideLodge = this.lodge.isInsideLodge(this.playerPos.x, this.playerPos.z);
      const hour = this.savedState.timeOfDayMinutes / 60;
      const isNight = hour < 5.5 || hour > 20.5;
      audioEngine.updateAmbience(this.weather.windSpeedMs, this.weather.condition, isNight, insideLodge);

      const lookX = -Math.sin(this.yaw);
      const lookZ = -Math.cos(this.yaw);
      this.lodge.update(this.world.timeUniform.value);
      this.world.updateEnvironment(
        this.savedState.timeOfDayMinutes,
        this.weather,
        dt,
        this.playerPos,
        this.lightningFlash,
        lookX,
        lookZ
      );

      // Emit HUD snapshot & Co-Op player sync at ~10.5Hz to keep React reconciliation off hot frames
      this._hudTimer += dt;
      if (this._hudTimer >= 0.095) {
        this._hudTimer = 0;
        this.emitHudSnapshot(insideLodge);
        this.callbacks.onEmitPlayerState?.({
          x: this.playerPos.x,
          y: this.playerPos.y,
          z: this.playerPos.z,
          yaw: this.yaw,
          pitch: this.pitch,
          crouching: this.isCrouching,
          aiming: this.isAiming,
          grounded: this.isGrounded,
          reloading: this.reloadLockTimer > 0,
          moveSpeed: Math.hypot(this.playerVel.x, this.playerVel.z),
          equippedTool: this.currentVisualMode,
          hatId: this.savedState.equippedHat,
          jacketId: this.savedState.equippedJacket,
          trousersId: this.savedState.equippedTrousers,
          bootsId: this.savedState.equippedBoots,
          glovesId: this.savedState.equippedGloves,
          backpackId: this.savedState.equippedBackpack,
          headShape: this.savedState.avatarHeadShape || 'round',
          skinTone: this.savedState.avatarSkinTone || '#d8a67d',
        });
      }

      // Gentle dynamic resolution scaling with long cooldown avoids blurry downscaling and backbuffer realloc stutters
      if (!this.isSoftwareGl) {
        const frameMs = dt * 1000;
        this._avgFrameMs = this._avgFrameMs * 0.96 + frameMs * 0.04;
        this._dprCooldown = Math.max(0, this._dprCooldown - dt);
        if (this._dprCooldown <= 0) {
          let nextScale = this._dynResScale;
          if (this._avgFrameMs > 32 && this._dynResScale > 0.92) {
            nextScale = Math.max(0.92, this._dynResScale - 0.04);
          } else if (this._avgFrameMs < 18 && this._dynResScale < 1.0) {
            nextScale = Math.min(1.0, this._dynResScale + 0.04);
          }
          if (nextScale !== this._dynResScale) {
            this._dynResScale = nextScale;
            const userScale = this.savedState.settings.resolutionScale || 1.0;
            const baseDpr = Math.min(window.devicePixelRatio || 1, this.deviceProfile.maxDpr);
            const scaledBase = Math.max(0.65, Math.min(this.deviceProfile.maxDpr, baseDpr * userScale));
            const targetDpr = Math.max(Math.min(1.0, scaledBase), scaledBase * this._dynResScale);
            if (Math.abs(targetDpr - this._lastAppliedDpr) > 0.05) {
              this._lastAppliedDpr = targetDpr;
              this.renderer.setPixelRatio(targetDpr);
              this._dprCooldown = 8.0;
            }
          }
        }
      }

      // Smooth shadow cadence: update every 60th active frame or when player moves > 16m to eliminate micro-hitches
      if (this.renderer.shadowMap.enabled) {
        const dxS = this.playerPos.x - this._lastShadowX;
        const dzS = this.playerPos.z - this._lastShadowZ;
        if (dxS * dxS + dzS * dzS > 256.0 || this._shadowFrameCount++ % 60 === 0) {
          this._lastShadowX = this.playerPos.x;
          this._lastShadowZ = this.playerPos.z;
          this.renderer.shadowMap.needsUpdate = true;
        }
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
        const isBow = item.fireMode === 'bow';
        activeToolType = isBow ? 'bow' : isShotgun ? 'shotgun' : 'rifle';
        magSize = item.magSize || 4;
        ammoInMag = this.magCounts[item.id] ?? magSize;
        const ammoId = this.getAmmoIdForWeapon(item);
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
      isScopeReady:
        this.isAiming &&
        this.weaponRig.getAdsBlend() > 0.22 &&
        this.reloadLockTimer <= 0 &&
        activeToolType !== 'bow',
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
      inTrainingRange: this.inTrainingRange,
      trainingStats: this.inTrainingRange ? this.trainingRange.getStats() : null,
      trackingActive: this.trackingActive,
      scentMaskedTimer: this.scentMaskedTimer,
      staminaBoostTimer: this.staminaBoostTimer,
      interactPrompt: this.currentInteractPrompt,
      inspectedTrack: this.currentInspectedTrack,
      spottedAnimalInfo: this.currentSpottedInfo,
      pointerLocked: this.pointerLocked,
      activeVehicle: this.activeVehicle
        ? this.activeVehicle.kind === 'atv' && this.atvEntry
          ? {
              kind: 'atv',
              label: this.atvEntry.variant === 'pro' ? 'Expedition ATV' : 'Ranger ATV',
              speedKmh: Math.round(Math.abs(this.atvEntry.speed) * 3.6),
            }
          : this.activeVehicle.kind === 'boat' && this.boatEntries[this.activeVehicle.index]
          ? {
              kind: 'boat',
              label: this.boatEntries[this.activeVehicle.index].label,
              speedKmh: Math.round(Math.abs(this.boatEntries[this.activeVehicle.index].speed) * 3.6),
            }
          : null
        : null,
      hasAtv: this.getPreferredAtvVariant() !== null,
    });
  }

  private syncTrainingRangeState() {
    const nowOnRange = isTrainingRangeArea(this.playerPos.x, this.playerPos.z);
    if (nowOnRange && !this.inTrainingRange) {
      this.inTrainingRange = true;
      this.savedMagCountsSnapshot = { ...this.magCounts };
      this.callbacks.onNotify(
        'Pinecrest Training Island — Unlimited range ammo active (press G to launch clay)',
        'info'
      );
    } else if (!nowOnRange && this.inTrainingRange) {
      this.inTrainingRange = false;
      if (this.savedMagCountsSnapshot) {
        for (const [k, v] of Object.entries(this.savedMagCountsSnapshot)) {
          this.magCounts[k] = v;
        }
        this.savedMagCountsSnapshot = null;
      }
    }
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
    this.syncTrainingRangeState();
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
    audioEngine.stopVehicleAudio();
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
    for (const entry of this.remoteAvatars.values()) {
      this.disposeAvatarEntry(entry);
    }
    this.remoteAvatars.clear();
    for (const tr of this.remoteTracers) {
      this.world.scene.remove(tr.mesh);
      tr.mesh.geometry.dispose();
      (tr.mesh.material as THREE.Material).dispose();
    }
    this.remoteTracers = [];
    this.harbour.dispose();
    this.trainingRange.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.sharedUnitPlaneGeo.dispose();
    this.sharedAnimalShadowMat?.dispose();
    if (this.sharedTrackMats) {
      Object.values(this.sharedTrackMats).forEach((m) => m.dispose());
    }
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
