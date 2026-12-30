import { detectDeviceProfile } from '../engine/deviceProfile';
import { INITIAL_MISSIONS } from './missions';
import { GraphicsSettings, SavedGameState } from '../types/game';

const STORAGE_KEY = 'wilderness_hunter_save_v1';

const _initProfile = detectDeviceProfile(false);

export const DEFAULT_SETTINGS: GraphicsSettings = _initProfile.isLowEnd
  ? {
      quality: 'medium',
      resolutionScale: 0.85,
      shadows: true,
      shadowQuality: 'medium',
      foliageDensity: 'medium',
      waterQuality: 'reflective',
      atmosphericLighting: 'enhanced',
      anisotropy: 4,
      drawDistance: 240,
      fov: 74,
      mouseSensitivity: 1.0,
      adsSensitivity: 0.65,
      masterVolume: 0.75,
      ambientVolume: 0.6,
      mobileControls: _initProfile.isMobile,
    }
  : {
      quality: 'high',
      resolutionScale: 1.0,
      shadows: true,
      shadowQuality: 'high',
      foliageDensity: 'high',
      waterQuality: 'reflective',
      atmosphericLighting: 'enhanced',
      anisotropy: 8,
      drawDistance: 360,
      fov: 74,
      mouseSensitivity: 1.0,
      adsSensitivity: 0.65,
      masterVolume: 0.75,
      ambientVolume: 0.6,
      mobileControls: _initProfile.isMobile,
    };

export function createDefaultSave(): SavedGameState {
  return {
    money: 1200,
    xp: 0,
    level: 1,
    timeOfDayMinutes: 7 * 60 + 15, // 07:15 golden morning light
    dayCount: 1,
    inventory: [
      { itemId: 'rifle_tikka_walnut', quantity: 1 },
      { itemId: 'shotgun_vintage_double', quantity: 1 },
      { itemId: 'scope_basic_4x32', quantity: 1 },
      { itemId: 'ammo_243_soft', quantity: 20 },
      { itemId: 'ammo_12g_birdshot', quantity: 18 },
      { itemId: 'ammo_12g_buckshot', quantity: 10 },
      { itemId: 'equip_binoculars', quantity: 1 },
      { itemId: 'caller_roe_deer', quantity: 1 },
      { itemId: 'equip_camera', quantity: 1 },
      { itemId: 'cosmetic_walnut_stock', quantity: 1 },
      { itemId: 'cons_stamina_ration', quantity: 2 },
    ],
    hotbar: [
      'rifle_tikka_walnut',
      'shotgun_vintage_double',
      'equip_binoculars',
      'caller_roe_deer',
      'equip_camera',
    ],
    activeHotbarIndex: 0,
    equippedRifleFinish: 'walnut',
    equippedRifleScopeId: 'scope_basic_4x32',
    equippedRifleAmmoId: 'ammo_243_soft',
    equippedShotgunAmmoId: 'ammo_12g_birdshot',
    equippedAmmoByCaliber: {
      '.243 / .308': 'ammo_243_soft',
      '12 Gauge': 'ammo_12g_birdshot',
      ".45-70 Gov't": 'ammo_4570_flatnose',
      '.338 Win Mag': 'ammo_338_magnum',
      'Carbon Arrow': 'ammo_arrow_broadhead',
    },
    savedAnimals: [],
    harvestHistory: [],
    taxidermyMounts: [],
    missions: JSON.parse(JSON.stringify(INITIAL_MISSIONS)),
    discoveredRegions: ['silverpine_lodge'],
    sightings: [],
    stats: {
      totalHarvests: 0,
      moneyEarned: 0,
      distanceTravelledM: 0,
      shotsFired: 0,
      vitalHits: 0,
      tracksInspected: 0,
      photosTaken: 0,
      speciesDiscovered: [],
      highestTrophyScore: 0,
      achievements: [],
    },
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function loadSavedGame(): SavedGameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedGameState>;
    const def = createDefaultSave();
    const mergedSettings: GraphicsSettings = {
      ...def.settings,
      ...(parsed.settings || {}),
      drawDistance: Math.max(90, Math.min(480, parsed.settings?.drawDistance ?? def.settings.drawDistance)),
    };
    return {
      ...def,
      ...parsed,
      equippedAmmoByCaliber: {
        ...def.equippedAmmoByCaliber,
        ...(parsed.equippedAmmoByCaliber || {}),
        '.243 / .308': parsed.equippedRifleAmmoId || def.equippedRifleAmmoId,
        '12 Gauge': parsed.equippedShotgunAmmoId || def.equippedShotgunAmmoId,
      },
      stats: { ...def.stats, ...(parsed.stats || {}) },
      settings: mergedSettings,
      missions: parsed.missions && parsed.missions.length > 0 ? parsed.missions : def.missions,
    };
  } catch {
    return null;
  }
}

export function saveGameState(state: SavedGameState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetSavedGame(): SavedGameState {
  const fresh = createDefaultSave();
  saveGameState(fresh);
  return fresh;
}
