export type SpeciesCategory = 'deer' | 'mammal' | 'bird' | 'reptile';

export type SpeciesId =
  | 'roe_deer'
  | 'red_deer'
  | 'fallow_deer'
  | 'sika_deer'
  | 'muntjac'
  | 'reindeer'
  | 'elk'
  | 'moose'
  | 'white_tailed_deer'
  | 'axis_deer'
  | 'mule_deer'
  | 'red_fox'
  | 'arctic_fox'
  | 'coyote'
  | 'european_badger'
  | 'european_hare'
  | 'rabbit'
  | 'wild_boar'
  | 'grey_wolf'
  | 'pine_marten'
  | 'bison'
  | 'mountain_lion'
  | 'bobcat'
  | 'brown_bear'
  | 'black_bear'
  | 'bighorn_sheep'
  | 'mountain_goat'
  | 'pronghorn'
  | 'banteng'
  | 'african_lion'
  | 'plains_zebra'
  | 'alpine_ibex'
  | 'snow_leopard'
  | 'himalayan_yak'
  | 'alligator'
  | 'florida_panther'
  | 'mallard_duck'
  | 'pheasant'
  | 'wild_turkey'
  | 'wood_pigeon'
  | 'canada_goose'
  | 'snow_goose'
  | 'ptarmigan'
  | 'golden_eagle';

export type HabitatType = 'forest' | 'meadow' | 'lake' | 'mountain' | 'marsh' | 'savanna' | 'swamp' | 'alpine';

export type AnimalAlertState = 'calm' | 'suspicious' | 'spooked';

export type AnimalBehaviorState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'eat'
  | 'drink'
  | 'sleep'
  | 'groom'
  | 'alert'
  | 'flee'
  | 'swim'
  | 'fly'
  | 'investigate'
  | 'dying'
  | 'dead';

export type AnatomicalZone = 'brain' | 'neck' | 'heart' | 'lungs' | 'liver' | 'spine' | 'flesh' | 'limb';

export interface FurVariation {
  name: string;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Very Rare';
  primaryHex: string;
  secondaryHex: string;
  bellyHex: string;
  accentHex?: string;
  weight: number; // spawn probability weight
}

export interface SpeciesSpec {
  id: SpeciesId;
  name: string;
  latinName: string;
  category: SpeciesCategory;
  description: string;
  habitats: HabitatType[];
  classLevel: 1 | 2 | 3 | 4; // 1: birds/small game, 2: fox/roe/boar, 3: medium deer/wolf, 4: elk/moose
  herdSize: [number, number];
  walkSpeed: number;
  runSpeed: number;
  flySpeed?: number;
  swimSpeed?: number;
  bodyScale: number; // overall visual scale multiplier
  weightKgRange: [number, number];
  maleWeightMult: number;
  hasAntlers: boolean;
  hasHorns?: boolean;
  hasTusks?: boolean;
  canSwim: boolean;
  canFly: boolean;
  maxTrophyScore: number;
  baseCashReward: number;
  sightRange: number;
  hearingRange: number;
  smellRange: number;
  callerId?: string;
  furVariations: FurVariation[];
  femaleFurIndex?: number;
  trackType: 'hoof_small' | 'hoof_medium' | 'hoof_large' | 'paw' | 'rabbit_pad' | 'bird_webbed' | 'bird_claw';
  peakActivityHours: [number, number]; // e.g. [5, 10] dawn/morning
}

export type EquipmentCategory =
  | 'weapon'
  | 'ammo'
  | 'scope'
  | 'caller'
  | 'equipment'
  | 'consumable'
  | 'cosmetic'
  | 'vehicle';

export type WeaponModelType =
  | 'rifle_tikka'
  | 'shotgun_double'
  | 'rifle_magnum'
  | 'shotgun_coach'
  | 'rifle_lever'
  | 'rifle_338'
  | 'shotgun_pump'
  | 'bow_compound'
  | 'rifle_375'
  | 'rifle_223'
  | 'shotgun_semi';

export interface GameItem {
  id: string;
  name: string;
  category: EquipmentCategory;
  description: string;
  price: number;
  unlockedLevel: number;
  iconKey: string;
  stats: Record<string, string | number>;
  // Weapon specific
  weaponType?: WeaponModelType;
  caliber?: string;
  magSize?: number;
  fireMode?: 'bolt' | 'break' | 'lever' | 'pump' | 'bow';
  baseDamage?: number;
  effectiveRange?: number;
  recoil?: number;
  // Ammo specific
  compatibleCaliber?: string;
  ammoClass?: [number, number]; // min/max animal class
  pellets?: number;
  penetration?: number;
  expansion?: number;
  packQuantity?: number;
  // Scope specific
  magnificationRange?: [number, number];
  compatibleWith?: 'rifle';
  // Caller specific
  attractsSpecies?: SpeciesId[];
  callerRange?: number;
  callerLabel?: string;
  // Cosmetic specific
  finishStyle?: 'walnut' | 'synthetic' | 'camo' | 'blued';
  cosmeticType?: 'hat' | 'jacket' | 'trousers' | 'boots' | 'gloves' | 'backpack' | 'finish';
  colorHex?: string;
  // Vehicle specific
  vehicleKind?: 'atv' | 'boat';
  vehicleVariant?: 'ranger' | 'pro' | 'row' | 'skiff' | 'duck';
}

export interface InventoryEntry {
  itemId: string;
  quantity: number;
}

export type WeatherCondition = 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm';

export interface WeatherState {
  condition: WeatherCondition;
  temperatureC: number;
  windSpeedMs: number;
  windDirectionDeg: number; // Direction wind blows TOWARDS (0 = North/-Z, 90 = East/+X)
  humidityPct: number;
  visibilityM: number;
  rainIntensity: number; // 0..1
  fogDensity: number;
  cloudCover: number; // 0..1
}

export type TrackEvidenceType =
  | 'footprint'
  | 'dropping'
  | 'feeding'
  | 'drinking'
  | 'resting'
  | 'fur'
  | 'blood';

export interface TrackEvidence {
  id: string;
  type: TrackEvidenceType;
  speciesId: SpeciesId;
  gender: 'Male' | 'Female';
  animalId: string;
  x: number;
  y: number;
  z: number;
  headingRad: number;
  createdAtGameMinutes: number;
  ageCategory: 'Just Now' | 'Fresh' | 'Old' | 'Very Old';
  bleedRate?: 'Light' | 'Medium' | 'Vital';
  inspected: boolean;
}

export interface ShotHitRecord {
  zone: AnatomicalZone;
  weaponId: string;
  weaponName: string;
  ammoId: string;
  ammoName: string;
  distanceM: number;
  damage: number;
  isVital: boolean;
  entryLocal: [number, number, number];
  exitLocal: [number, number, number];
  timestamp: number;
}

export interface HarvestData {
  id: string;
  speciesId: SpeciesId;
  speciesName: string;
  gender: 'Male' | 'Female';
  ageStage: 'Young' | 'Adult' | 'Mature' | 'Legendary';
  weightKg: number;
  furName: string;
  furRarity: FurVariation['rarity'];
  furVariation: FurVariation;
  trophyScore: number;
  trophyMedal: 'None' | 'Bronze' | 'Silver' | 'Gold' | 'Diamond';
  antlerSeed: number;
  antlerScale: number;
  cashValue: number;
  taxidermyCost: number;
  hits: ShotHitRecord[];
  harvestedAtTime: string;
  regionName: string;
  integrityBonus: boolean;
  quickKillBonus: boolean;
}

export type TaxidermyPose = 'alert' | 'walking' | 'grazing' | 'rearing' | 'roaring';
export type TaxidermyMountType = 'full_body' | 'head_plaque';

export interface TaxidermyMount {
  id: string;
  harvest: HarvestData;
  mountType: TaxidermyMountType;
  pose: TaxidermyPose;
  slotId: string;
  rotationY: number;
  mountedAt: number;
}

export interface LodgeSlot {
  id: string;
  label: string;
  wing: 'main_hall' | 'west_annex';
  mountType: TaxidermyMountType;
  position: [number, number, number];
  defaultRotationY: number;
  unlockedAtLevel: number;
}

export interface MissionObjective {
  id: string;
  type: 'harvest_species' | 'discover_region' | 'photograph_species' | 'inspect_tracks' | 'harvest_medal';
  targetSpeciesId?: SpeciesId;
  targetRegionId?: string;
  targetMedal?: 'Silver' | 'Gold' | 'Diamond';
  description: string;
  requiredCount: number;
  currentCount: number;
}

export interface Mission {
  id: string;
  title: string;
  category: 'Main' | 'Side' | 'Daily';
  giver: string;
  description: string;
  objectives: MissionObjective[];
  rewardCash: number;
  rewardXp: number;
  unlockItemId?: string;
  completed: boolean;
  active: boolean;
}

export interface WorldRegion {
  id: string;
  name: string;
  subtitle: string;
  centerX: number;
  centerZ: number;
  radius: number;
  habitat: HabitatType;
  discovered: boolean;
}

export interface AnimalSighting {
  id: string;
  speciesId: SpeciesId;
  x: number;
  z: number;
  timestamp: string;
  regionName: string;
}

export interface PlayerStats {
  totalHarvests: number;
  moneyEarned: number;
  distanceTravelledM: number;
  shotsFired: number;
  vitalHits: number;
  tracksInspected: number;
  photosTaken: number;
  speciesDiscovered: SpeciesId[];
  highestTrophyScore: number;
  achievements: string[];
}

export interface GraphicsSettings {
  quality: 'low' | 'medium' | 'high' | 'ultra';
  resolutionScale: number; // 0.65..1.5
  shadows: boolean;
  shadowQuality: 'off' | 'medium' | 'high' | 'ultra';
  foliageDensity: 'low' | 'medium' | 'high' | 'ultra';
  waterQuality: 'simple' | 'reflective';
  atmosphericLighting: 'standard' | 'enhanced' | 'cinematic';
  anisotropy: 1 | 4 | 8 | 16;
  drawDistance: number; // 90..280
  fov: number; // 60..95
  mouseSensitivity: number; // 0.3..2.0
  adsSensitivity: number; // 0.2..1.5
  masterVolume: number; // 0..1
  ambientVolume: number; // 0..1
  mobileControls: boolean;
  gamepadSupport?: boolean;
}

export type AvatarHeadShape = 'round' | 'oval' | 'square';

export interface MultiplayerPlayerState {
  id: string;
  name: string;
  color: string;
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
  headShape?: AvatarHeadShape;
  skinTone?: string;
  updatedAt: number;
}

export interface MultiplayerRoomInfo {
  roomCode: string;
  playerId: string;
  hostId: string;
  players: MultiplayerPlayerState[];
  weather: WeatherCondition;
  harvestedAnimalIds: string[];
}

export interface SavedGameState {
  money: number;
  xp: number;
  level: number;
  timeOfDayMinutes: number; // 0..1440
  dayCount: number;
  inventory: InventoryEntry[];
  hotbar: (string | null)[]; // length 5
  activeHotbarIndex: number;
  equippedRifleFinish: 'walnut' | 'synthetic' | 'camo' | 'blued';
  equippedRifleScopeId: string;
  equippedRifleAmmoId: string;
  equippedShotgunAmmoId: string;
  equippedAmmoByCaliber?: Record<string, string>;
  equippedHat?: string;
  equippedJacket?: string;
  equippedTrousers?: string;
  equippedBoots?: string;
  equippedGloves?: string;
  equippedBackpack?: string;
  avatarHeadShape?: AvatarHeadShape;
  avatarSkinTone?: string;
  savedAnimals: HarvestData[]; // max 10
  harvestHistory: HarvestData[];
  taxidermyMounts: TaxidermyMount[];
  missions: Mission[];
  discoveredRegions: string[];
  sightings: AnimalSighting[];
  stats: PlayerStats;
  settings: GraphicsSettings;
}

