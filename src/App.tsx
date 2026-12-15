import { useCallback, useEffect, useRef, useState } from 'react';
import { Backpack, Play, Settings, Smartphone, Trophy } from 'lucide-react';
import { HarvestModal } from './components/HarvestModal';
import { HUD } from './components/HUD';
import { InventoryModal } from './components/InventoryModal';
import { LodgeShopModal } from './components/LodgeShopModal';
import { SettingsModal } from './components/SettingsModal';
import { SmartphoneModal } from './components/SmartphoneModal';
import { TaxidermyModal } from './components/TaxidermyModal';
import { ITEM_MAP } from './data/equipment';
import { LODGE_SLOTS, WORLD_REGIONS } from './data/missions';
import { createDefaultSave, loadSavedGame, resetSavedGame, saveGameState } from './data/storage';
import { audioEngine } from './engine/audio';
import { HudSnapshot, SimulationCallbacks, WildernessSimulation } from './engine/simulation';
import {
  AnimalSighting,
  GraphicsSettings,
  HarvestData,
  SavedGameState,
  SpeciesId,
  TaxidermyPose,
  WeatherCondition,
} from './types/game';

type ActiveModal = 'title' | 'none' | 'phone' | 'inventory' | 'harvest' | 'shop' | 'taxidermy' | 'settings';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<WildernessSimulation | null>(null);

  const [gameState, setGameState] = useState<SavedGameState>(() => loadSavedGame() || createDefaultSave());
  const gameStateRef = useRef<SavedGameState>(gameState);
  gameStateRef.current = gameState;

  const [modal, setModal] = useState<ActiveModal>('title');
  const modalRef = useRef<ActiveModal>(modal);
  modalRef.current = modal;

  const [pendingHarvest, setPendingHarvest] = useState<{ data: HarvestData; animalId: string } | null>(null);
  const [taxidermySlotId, setTaxidermySlotId] = useState<string | undefined>(undefined);
  const [notification, setNotification] = useState<{ msg: string; tone: 'info' | 'success' | 'warn' } | null>(null);
  const notifyTimerRef = useRef<number>(0);

  const [hud, setHud] = useState<HudSnapshot>({
    stamina: 100,
    isCrouching: false,
    isSprinting: false,
    isAiming: false,
    isScopeReady: false,
    isReloading: false,
    aimZoom: 4,
    activeToolType: 'rifle',
    activeItemName: 'Tikka T3x Hunter',
    ammoInMag: 4,
    magSize: 4,
    reserveAmmo: 20,
    ammoName: '.243 Soft Point (10x)',
    scopeName: 'Forestry 4-8x32 Scope',
    weather: {
      condition: 'clear',
      temperatureC: 14,
      windSpeedMs: 3.8,
      windDirectionDeg: 65,
      humidityPct: 58,
      visibilityM: 380,
      rainIntensity: 0,
      fogDensity: 0.0028,
      cloudCover: 0.2,
    },
    headingDeg: 0,
    regionName: 'Silverpine Lodge',
    insideLodge: true,
    trackingActive: false,
    scentMaskedTimer: 0,
    staminaBoostTimer: 0,
    interactPrompt: null,
    inspectedTrack: null,
    spottedAnimalInfo: null,
    pointerLocked: false,
  });

  const showToast = useCallback((msg: string, tone: 'info' | 'success' | 'warn' = 'info') => {
    setNotification({ msg, tone });
    clearTimeout(notifyTimerRef.current);
    notifyTimerRef.current = window.setTimeout(() => setNotification(null), 3600);
  }, []);

  const updateGameState = useCallback((updater: (prev: SavedGameState) => SavedGameState) => {
    setGameState((prev) => {
      const next = updater(prev);
      saveGameState(next);
      simRef.current?.syncState(next);
      return next;
    });
  }, []);

  const applyMissionProgress = useCallback(
    (
      type: 'harvest_species' | 'discover_region' | 'photograph_species' | 'inspect_tracks',
      payload?: { speciesId?: SpeciesId; regionId?: string; medal?: HarvestData['trophyMedal'] }
    ) => {
      updateGameState((prev) => {
        let addedCash = 0;
        let addedXp = 0;
        let completedTitle: string | null = null;
        const unlockedItems: string[] = [];

        const nextMissions = prev.missions.map((m) => {
          if (m.completed) return m;
          let changed = false;
          const nextObjs = m.objectives.map((o) => {
            if (o.currentCount >= o.requiredCount) return o;
            if (o.type === 'inspect_tracks' && type === 'inspect_tracks') {
              changed = true;
              return { ...o, currentCount: o.currentCount + 1 };
            }
            if (
              o.type === 'discover_region' &&
              type === 'discover_region' &&
              o.targetRegionId === payload?.regionId
            ) {
              changed = true;
              return { ...o, currentCount: o.requiredCount };
            }
            if (
              o.type === 'photograph_species' &&
              type === 'photograph_species' &&
              (!o.targetSpeciesId || o.targetSpeciesId === payload?.speciesId)
            ) {
              changed = true;
              return { ...o, currentCount: o.currentCount + 1 };
            }
            if (
              o.type === 'harvest_species' &&
              type === 'harvest_species' &&
              o.targetSpeciesId === payload?.speciesId
            ) {
              changed = true;
              return { ...o, currentCount: o.currentCount + 1 };
            }
            return o;
          });

          if (!changed) return m;
          const nowDone = nextObjs.every((o) => o.currentCount >= o.requiredCount);
          if (nowDone) {
            addedCash += m.rewardCash;
            addedXp += m.rewardXp;
            completedTitle = m.title;
            if (m.unlockItemId) unlockedItems.push(m.unlockItemId);
          }
          return { ...m, objectives: nextObjs, completed: nowDone };
        });

        // Auto-activate next main mission if current main finished
        if (completedTitle) {
          const nextMain = nextMissions.find((m) => m.category === 'Main' && !m.completed && !m.active);
          if (nextMain) nextMain.active = true;
          showToast(`Mission Completed: ${completedTitle} (+$${addedCash})`, 'success');
        }

        const totalXp = prev.xp + addedXp;
        const nextLevel = Math.max(prev.level, 1 + Math.floor(totalXp / 500));

        return {
          ...prev,
          money: prev.money + addedCash,
          xp: totalXp,
          level: nextLevel,
          missions: nextMissions,
          stats: {
            ...prev.stats,
            moneyEarned: prev.stats.moneyEarned + addedCash,
          },
        };
      });
    },
    [showToast, updateGameState]
  );

  // Sync modal blocking state with 3D engine
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    if (modal === 'phone') {
      sim.setUiBlocked(false);
      sim.setPhoneOpen(true);
    } else if (modal === 'none') {
      sim.setPhoneOpen(false);
      sim.setUiBlocked(false);
    } else {
      sim.setPhoneOpen(false);
      sim.setUiBlocked(true);
    }
  }, [modal]);

  // Mount isolated 3D WebGL engine once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const callbacks: SimulationCallbacks = {
      onHudUpdate: (snap) => setHud(snap),
      onNotify: (msg, tone) => showToast(msg, tone),
      onHarvestInteract: (harvest, animalId) => {
        setPendingHarvest({ data: harvest, animalId });
        setModal('harvest');
      },
      onOpenShop: () => setModal('shop'),
      onOpenTaxidermy: (slotId) => {
        setTaxidermySlotId(slotId);
        setModal('taxidermy');
      },
      onSleepAdvance: () => {
        updateGameState((prev) => {
          const newMins = prev.timeOfDayMinutes + 360;
          const extraDays = Math.floor(newMins / 1440);
          return {
            ...prev,
            timeOfDayMinutes: newMins % 1440,
            dayCount: prev.dayCount + extraDays,
          };
        });
        showToast('Rested 6 hours — wildlife activity shifted.', 'info');
      },
      onMissionEvent: (ev) => {
        if (ev.type === 'inspect_tracks') {
          updateGameState((prev) => ({
            ...prev,
            stats: { ...prev.stats, tracksInspected: prev.stats.tracksInspected + 1 },
          }));
          applyMissionProgress('inspect_tracks');
        } else if (ev.type === 'discover_region') {
          const regionName = WORLD_REGIONS.find((r) => r.id === ev.regionId)?.name || ev.regionId;
          updateGameState((prev) => ({
            ...prev,
            discoveredRegions: prev.discoveredRegions.includes(ev.regionId)
              ? prev.discoveredRegions
              : [...prev.discoveredRegions, ev.regionId],
          }));
          showToast(`Discovered Region: ${regionName}`, 'success');
          applyMissionProgress('discover_region', { regionId: ev.regionId });
        } else if (ev.type === 'photograph_species') {
          updateGameState((prev) => ({
            ...prev,
            stats: { ...prev.stats, photosTaken: prev.stats.photosTaken + 1 },
          }));
          applyMissionProgress('photograph_species', { speciesId: ev.speciesId });
        }
      },
      onSightingLogged: (sighting: AnimalSighting) => {
        updateGameState((prev) => ({
          ...prev,
          sightings: [...prev.sightings.slice(-39), sighting],
        }));
      },
      onConsumeItem: (itemId, amount) => {
        updateGameState((prev) => ({
          ...prev,
          inventory: prev.inventory
            .map((e) => (e.itemId === itemId ? { ...e, quantity: Math.max(0, e.quantity - amount) } : e))
            .filter((e) => e.quantity > 0 || ITEM_MAP[e.itemId]?.category === 'weapon'),
        }));
      },
      onTimeTick: (newMinutes, distDelta, shotFired, vitalHit) => {
        setGameState((prev) => {
          const next: SavedGameState = {
            ...prev,
            timeOfDayMinutes: newMinutes,
            stats: {
              ...prev.stats,
              distanceTravelledM: prev.stats.distanceTravelledM + distDelta,
              shotsFired: prev.stats.shotsFired + (shotFired ? 1 : 0),
              vitalHits: prev.stats.vitalHits + (vitalHit ? 1 : 0),
            },
          };
          saveGameState(next);
          return next;
        });
      },
      onTogglePhone: () => {
        setModal((cur) => {
          if (cur === 'phone') {
            simRef.current?.requestPointerLock();
            return 'none';
          }
          if (cur === 'none') return 'phone';
          return cur;
        });
      },
      onToggleInventory: () => {
        setModal((cur) => {
          if (cur === 'inventory') {
            simRef.current?.requestPointerLock();
            return 'none';
          }
          if (cur === 'none') return 'inventory';
          return cur;
        });
      },
      onTogglePause: () => {
        setModal((cur) => (cur === 'none' ? 'settings' : cur === 'settings' ? 'none' : cur));
      },
      onHotbarKey: (idx) => {
        updateGameState((prev) => ({ ...prev, activeHotbarIndex: idx }));
      },
    };

    const sim = new WildernessSimulation(container, gameStateRef.current, callbacks);
    sim.setUiBlocked(true);
    simRef.current = sim;

    return () => {
      sim.dispose();
      simRef.current = null;
    };
  }, [applyMissionProgress, showToast, updateGameState]);

  const enterGame = () => {
    audioEngine.init();
    setModal('none');
    setTimeout(() => simRef.current?.requestPointerLock(), 40);
  };

  const closeModalToGame = () => {
    setModal('none');
    setTimeout(() => simRef.current?.requestPointerLock(), 40);
  };

  const finalizeHarvestRecord = (harvest: HarvestData, animalId: string, mode: 'sell' | 'save' | 'taxidermy') => {
    simRef.current?.removeAnimalAfterHarvest(animalId);
    setPendingHarvest(null);

    updateGameState((prev) => {
      const discovered = prev.stats.speciesDiscovered.includes(harvest.speciesId)
        ? prev.stats.speciesDiscovered
        : [...prev.stats.speciesDiscovered, harvest.speciesId];
      const earned = mode === 'sell' ? harvest.cashValue : 0;
      const newXp = prev.xp + 120;
      const newLevel = Math.max(prev.level, 1 + Math.floor(newXp / 500));

      const nextSaved =
        mode === 'save' || mode === 'taxidermy'
          ? [...prev.savedAnimals.slice(0, 9), harvest]
          : prev.savedAnimals;

      return {
        ...prev,
        money: prev.money + earned,
        xp: newXp,
        level: newLevel,
        savedAnimals: nextSaved,
        harvestHistory: [harvest, ...prev.harvestHistory.slice(0, 49)],
        stats: {
          ...prev.stats,
          totalHarvests: prev.stats.totalHarvests + 1,
          moneyEarned: prev.stats.moneyEarned + earned,
          speciesDiscovered: discovered,
          highestTrophyScore: Math.max(prev.stats.highestTrophyScore, harvest.trophyScore),
        },
      };
    });

    applyMissionProgress('harvest_species', { speciesId: harvest.speciesId, medal: harvest.trophyMedal });

    if (mode === 'sell') {
      showToast(`Sold ${harvest.speciesName} for +$${harvest.cashValue}`, 'success');
      closeModalToGame();
    } else if (mode === 'save') {
      showToast(`Saved ${harvest.speciesName} to Lodge Storage!`, 'success');
      closeModalToGame();
    } else {
      setTaxidermySlotId(undefined);
      setModal('taxidermy');
    }
  };

  const handleBuyItem = (itemId: string) => {
    const item = ITEM_MAP[itemId];
    if (!item || gameState.money < item.price || gameState.level < item.unlockedLevel) return;

    updateGameState((prev) => {
      const addQty = item.packQuantity || 1;
      const existing = prev.inventory.find((i) => i.itemId === itemId);
      const nextInv = existing
        ? prev.inventory.map((i) => (i.itemId === itemId ? { ...i, quantity: i.quantity + addQty } : i))
        : [...prev.inventory, { itemId, quantity: addQty }];

      // Auto-apply synthetic stock if bought
      const nextFinish =
        item.category === 'cosmetic' && (item.finishStyle === 'synthetic' || item.finishStyle === 'walnut')
          ? item.finishStyle
          : prev.equippedRifleFinish;

      return {
        ...prev,
        money: prev.money - item.price,
        inventory: nextInv,
        equippedRifleFinish: nextFinish,
      };
    });
    audioEngine.playUiClick();
    showToast(`Purchased ${item.name}`, 'success');
  };

  const handleMountAnimal = (harvestId: string, slotId: string, pose: TaxidermyPose) => {
    const harvest = gameState.savedAnimals.find((a) => a.id === harvestId);
    const slot = LODGE_SLOTS.find((s) => s.id === slotId);
    if (!harvest || !slot || gameState.money < harvest.taxidermyCost) return;

    updateGameState((prev) => {
      const nextMounts = [
        ...prev.taxidermyMounts,
        {
          id: `mount_${Date.now()}`,
          harvest,
          mountType: slot.mountType,
          pose,
          slotId,
          rotationY: 0,
          mountedAt: Date.now(),
        },
      ];
      return {
        ...prev,
        money: prev.money - harvest.taxidermyCost,
        savedAnimals: prev.savedAnimals.filter((a) => a.id !== harvestId),
        taxidermyMounts: nextMounts,
      };
    });
    showToast(`Mounted ${harvest.speciesName} at ${slot.label}!`, 'success');
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0d110e]">
      {/* Isolated WebGL Viewport */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {/* Active Gameplay Minimal HUD */}
      {modal === 'none' && (
        <HUD
          hud={hud}
          gameState={gameState}
          notification={notification}
          onSelectHotbar={(idx) => updateGameState((p) => ({ ...p, activeHotbarIndex: idx }))}
          onResumePointerLock={() => simRef.current?.requestPointerLock()}
        />
      )}

      {/* Title / Launch Screen Over Live 3D Lodge View */}
      {modal === 'title' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-gradient-to-t from-black/80 via-black/45 to-black/35 p-6">
          <div className="max-w-xl w-full bg-[#0f1511]/92 border border-white/15 p-8 space-y-6 shadow-2xl">
            <div>
              <div className="text-xs font-medium tracking-widest uppercase text-amber-400">
                Silverpine Reserve · 20 Wildlife Species
              </div>
              <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight text-white mt-1">
                WILDERNESS HUNTER
              </h1>
              <p className="text-sm text-stone-300 mt-3 leading-relaxed">
                Explore dense pine forests, alpine ridges, and reflective lakes. Track 20 articulated species, read the wind, harvest trophies, and build your interactive taxidermy lodge.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs bg-[#161f18] border border-white/10 p-3.5 font-mono-tabular">
              <div>
                <div className="text-stone-400">Balance</div>
                <div className="text-amber-400 font-bold text-sm mt-0.5">${gameState.money.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-stone-400">Harvests</div>
                <div className="text-white font-bold text-sm mt-0.5">{gameState.stats.totalHarvests}</div>
              </div>
              <div>
                <div className="text-stone-400">Trophies</div>
                <div className="text-white font-bold text-sm mt-0.5">{gameState.taxidermyMounts.length} Mounted</div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={enterGame}
                className="flex-1 py-3.5 px-6 bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Play className="h-4 w-4 fill-current" />
                {gameState.stats.distanceTravelledM > 5 ? 'Continue Expedition' : 'Enter Lodge & Hunt'}
              </button>
              <button
                onClick={() => setModal('settings')}
                className="py-3.5 px-5 bg-[#18211a] hover:bg-[#212e24] border border-white/15 text-stone-200 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <Settings className="h-4 w-4" /> Settings
              </button>
            </div>

            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400">
              <span>WASD Move · RMB Aim · TAB Track · H Smartphone · I Loadout</span>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setModal('inventory')}
                  className="hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                >
                  <Backpack className="h-3.5 w-3.5" /> Loadout
                </button>
                <button
                  onClick={() => setModal('taxidermy')}
                  className="hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                >
                  <Trophy className="h-3.5 w-3.5" /> Lodge Trophies
                </button>
                <button
                  onClick={() => setModal('phone')}
                  className="hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                >
                  <Smartphone className="h-3.5 w-3.5" /> Phone
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Smartphone Overlay (H) */}
      {modal === 'phone' && (
        <SmartphoneModal
          gameState={gameState}
          weather={hud.weather}
          playerPos={simRef.current?.getPlayerPosition() || { x: 0, z: 0, yaw: 0 }}
          activeAnimals={simRef.current?.getActiveAnimalsSummary() || []}
          onClose={closeModalToGame}
          onSetActiveMission={(mid) =>
            updateGameState((p) => ({
              ...p,
              missions: p.missions.map((m) => ({ ...m, active: m.id === mid })),
            }))
          }
          onOpenFullInventory={() => setModal('inventory')}
          onChangeWeather={(cond: WeatherCondition) => {
            simRef.current?.setWeatherPreset(cond);
            showToast(`Weather shifted to ${cond}`, 'info');
          }}
          onUpdateSettings={(next: GraphicsSettings) => updateGameState((p) => ({ ...p, settings: next }))}
          onFastTravel={(outpostId: string) => {
            if (simRef.current?.fastTravelTo(outpostId)) {
              closeModalToGame();
            }
          }}
        />
      )}

      {/* Inventory & Customisable 5-Slot Hotbar (I) */}
      {modal === 'inventory' && (
        <InventoryModal
          gameState={gameState}
          onClose={closeModalToGame}
          onAssignHotbar={(slotIdx, itemId) =>
            updateGameState((p) => {
              const nextHotbar = [...p.hotbar];
              nextHotbar[slotIdx] = itemId;
              return { ...p, hotbar: nextHotbar };
            })
          }
          onEquipScope={(scopeId) => {
            updateGameState((p) => ({ ...p, equippedRifleScopeId: scopeId }));
            showToast(`Mounted ${ITEM_MAP[scopeId]?.name}`, 'success');
          }}
          onEquipAmmo={(ammoId, caliber) => {
            updateGameState((p) => ({
              ...p,
              equippedRifleAmmoId: caliber.includes('243') ? ammoId : p.equippedRifleAmmoId,
              equippedShotgunAmmoId: caliber === '12 Gauge' ? ammoId : p.equippedShotgunAmmoId,
            }));
            showToast(`Selected ${ITEM_MAP[ammoId]?.name}`, 'success');
          }}
          onSetRifleFinish={(finish) => {
            updateGameState((p) => ({ ...p, equippedRifleFinish: finish }));
            showToast(`Applied ${finish} stock to Tikka T3x`, 'success');
          }}
        />
      )}

      {/* 3D Harvest Inspection & Anatomical X-Ray */}
      {modal === 'harvest' && pendingHarvest && (
        <HarvestModal
          harvest={pendingHarvest.data}
          savedCount={gameState.savedAnimals.length}
          money={gameState.money}
          onSell={() => finalizeHarvestRecord(pendingHarvest.data, pendingHarvest.animalId, 'sell')}
          onSave={() => finalizeHarvestRecord(pendingHarvest.data, pendingHarvest.animalId, 'save')}
          onTaxidermyNow={() =>
            finalizeHarvestRecord(pendingHarvest.data, pendingHarvest.animalId, 'taxidermy')
          }
        />
      )}

      {/* Lodge Outfitter Shop */}
      {modal === 'shop' && (
        <LodgeShopModal
          gameState={gameState}
          onClose={closeModalToGame}
          onBuyItem={handleBuyItem}
        />
      )}

      {/* Lodge Taxidermy Trophy Room Manager */}
      {modal === 'taxidermy' && (
        <TaxidermyModal
          gameState={gameState}
          initialSlotId={taxidermySlotId}
          onClose={closeModalToGame}
          onMountAnimal={handleMountAnimal}
          onRotateMount={(mountId, deltaRad) =>
            updateGameState((p) => {
              const next = {
                ...p,
                taxidermyMounts: p.taxidermyMounts.map((m) =>
                  m.id === mountId ? { ...m, rotationY: m.rotationY + deltaRad } : m
                ),
              };
              simRef.current?.refreshLodgeMounts(next);
              return next;
            })
          }
          onMoveMount={(mountId, targetSlotId) =>
            updateGameState((p) => {
              const slot = LODGE_SLOTS.find((s) => s.id === targetSlotId);
              if (!slot) return p;
              const next = {
                ...p,
                taxidermyMounts: p.taxidermyMounts.map((m) =>
                  m.id === mountId ? { ...m, slotId: targetSlotId, mountType: slot.mountType } : m
                ),
              };
              simRef.current?.refreshLodgeMounts(next);
              return next;
            })
          }
          onRemoveMount={(mountId) =>
            updateGameState((p) => {
              const removed = p.taxidermyMounts.find((m) => m.id === mountId);
              if (!removed) return p;
              const nextSaved =
                p.savedAnimals.length < 10 ? [...p.savedAnimals, removed.harvest] : p.savedAnimals;
              const next = {
                ...p,
                savedAnimals: nextSaved,
                taxidermyMounts: p.taxidermyMounts.filter((m) => m.id !== mountId),
              };
              simRef.current?.refreshLodgeMounts(next);
              return next;
            })
          }
          onDeleteSavedAnimal={(harvestId) =>
            updateGameState((p) => ({
              ...p,
              savedAnimals: p.savedAnimals.filter((a) => a.id !== harvestId),
            }))
          }
        />
      )}

      {/* Graphics, Audio & Controls Settings */}
      {modal === 'settings' && (
        <SettingsModal
          settings={gameState.settings}
          onUpdate={(next: GraphicsSettings) => updateGameState((p) => ({ ...p, settings: next }))}
          onClose={closeModalToGame}
          onResetSave={() => {
            const fresh = resetSavedGame();
            setGameState(fresh);
            simRef.current?.syncState(fresh);
            simRef.current?.refreshLodgeMounts(fresh);
            showToast('Save progress reset.', 'info');
          }}
        />
      )}
    </div>
  );
}
