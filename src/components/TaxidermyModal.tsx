import React, { useState } from 'react';
import { X, RotateCw, Trash2, ArrowRightLeft, Award, Lock } from 'lucide-react';
import { LODGE_SLOTS } from '../data/missions';
import { SPECIES_MAP } from '../data/species';
import { SavedGameState, TaxidermyPose } from '../types/game';

interface TaxidermyModalProps {
  gameState: SavedGameState;
  initialSlotId?: string;
  onClose: () => void;
  onMountAnimal: (harvestId: string, slotId: string, pose: TaxidermyPose) => void;
  onRotateMount: (mountId: string, deltaRad: number) => void;
  onMoveMount: (mountId: string, targetSlotId: string) => void;
  onRemoveMount: (mountId: string) => void;
  onDeleteSavedAnimal: (harvestId: string) => void;
}

const POSES: { key: TaxidermyPose; label: string }[] = [
  { key: 'alert', label: 'Alert Gaze' },
  { key: 'walking', label: 'Striding' },
  { key: 'grazing', label: 'Grazing' },
  { key: 'rearing', label: 'Rearing' },
  { key: 'roaring', label: 'Trophy Call' },
];

export const TaxidermyModal: React.FC<TaxidermyModalProps> = ({
  gameState,
  initialSlotId,
  onClose,
  onMountAnimal,
  onRotateMount,
  onMoveMount,
  onRemoveMount,
  onDeleteSavedAnimal,
}) => {
  const [selectedSlotId, setSelectedSlotId] = useState<string>(
    initialSlotId || LODGE_SLOTS[0].id
  );
  const [selectedPose, setSelectedPose] = useState<TaxidermyPose>('alert');
  const [movingMountId, setMovingMountId] = useState<string | null>(null);

  const selectedSlot = LODGE_SLOTS.find((s) => s.id === selectedSlotId) || LODGE_SLOTS[0];
  const existingMount = gameState.taxidermyMounts.find((m) => m.slotId === selectedSlot.id);
  const slotLocked = gameState.level < selectedSlot.unlockedAtLevel;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
      <div className="w-full max-w-5xl max-h-[90vh] bg-[#121814] border border-white/15 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0d120e]">
          <div>
            <h2 className="font-display text-2xl tracking-wide text-white">
              Lodge Taxidermy & Trophy Manager
            </h2>
            <p className="text-xs text-stone-400">
              Place full-body pedestals or wall head plaques, choose poses, rotate, and rearrange your 3D trophy collection.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <span className="font-mono-tabular text-sm font-semibold text-amber-400">
              ${gameState.money.toLocaleString()}
            </span>
            <button
              onClick={onClose}
              className="px-3 py-1.5 text-xs bg-[#1b241d] hover:bg-[#243027] text-stone-200 border border-white/10 flex items-center gap-1.5 cursor-pointer"
            >
              <X className="h-4 w-4" /> Close
            </button>
          </div>
        </div>

        {/* Main Split */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left: Lodge Pedestals & Wall Plaques */}
          <div className="lg:col-span-5 border-r border-white/10 overflow-y-auto p-4 space-y-2">
            <div className="text-xs font-semibold text-stone-300 mb-2">
              Trophy Room Displays ({gameState.taxidermyMounts.length}/{LODGE_SLOTS.length} Mounted)
            </div>
            {LODGE_SLOTS.map((slot) => {
              const mount = gameState.taxidermyMounts.find((m) => m.slotId === slot.id);
              const locked = gameState.level < slot.unlockedAtLevel;
              const selected = slot.id === selectedSlotId;
              return (
                <button
                  key={slot.id}
                  onClick={() => {
                    if (movingMountId && !mount && !locked) {
                      onMoveMount(movingMountId, slot.id);
                      setMovingMountId(null);
                      setSelectedSlotId(slot.id);
                    } else {
                      setSelectedSlotId(slot.id);
                    }
                  }}
                  className={`w-full text-left p-3 border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#1c281f] border-amber-500/70'
                      : movingMountId && !mount && !locked
                      ? 'bg-emerald-950/30 border-emerald-500/50'
                      : 'bg-[#161e18] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{slot.label}</span>
                    <span className="text-[11px] text-stone-400">
                      {slot.mountType === 'full_body' ? 'Full-Body' : 'Head Plaque'}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px]">
                    {locked ? (
                      <span className="text-stone-500 flex items-center gap-1">
                        <Lock className="h-3 w-3" /> Unlocks at Level {slot.unlockedAtLevel} (West Annex)
                      </span>
                    ) : mount ? (
                      <span className="text-amber-300">
                        Mounted: {mount.harvest.speciesName} ({mount.harvest.trophyMedal}) · {mount.pose}
                      </span>
                    ) : (
                      <span className="text-stone-500">
                        {movingMountId ? 'Click to move trophy here' : 'Empty Display'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Selected Slot Controls & Saved Animals Roster */}
          <div className="lg:col-span-7 overflow-y-auto p-5 space-y-5 bg-[#0f1410]">
            {/* Current Slot Status */}
            <div className="p-4 bg-[#161e18] border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-amber-400">
                    {selectedSlot.wing === 'west_annex' ? 'West Trophy Annex' : 'Main Trophy Hall'} ·{' '}
                    {selectedSlot.mountType === 'full_body' ? 'Floor Pedestal' : 'Wall Head Plaque'}
                  </div>
                  <h3 className="font-display text-xl text-white">{selectedSlot.label}</h3>
                </div>
                {existingMount && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono-tabular text-amber-300">
                    <Award className="h-4 w-4" /> {existingMount.harvest.trophyScore}
                  </span>
                )}
              </div>

              {slotLocked ? (
                <div className="text-xs text-stone-400">
                  Reach Hunter Level {selectedSlot.unlockedAtLevel} by completing harvests and missions to unlock the West Annex Trophy Wing.
                </div>
              ) : existingMount ? (
                <div className="space-y-3">
                  <div className="text-xs text-stone-300">
                    <strong className="text-white">{existingMount.harvest.speciesName}</strong> ·{' '}
                    {existingMount.harvest.gender} · {existingMount.harvest.weightKg} kg ·{' '}
                    {existingMount.harvest.furName}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => onRotateMount(existingMount.id, -Math.PI / 4)}
                      className="px-3 py-1.5 text-xs bg-[#1e2820] hover:bg-[#27342a] border border-white/15 text-stone-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5 -scale-x-100" /> Rotate Left
                    </button>
                    <button
                      onClick={() => onRotateMount(existingMount.id, Math.PI / 4)}
                      className="px-3 py-1.5 text-xs bg-[#1e2820] hover:bg-[#27342a] border border-white/15 text-stone-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5" /> Rotate Right
                    </button>
                    <button
                      onClick={() =>
                        setMovingMountId(movingMountId === existingMount.id ? null : existingMount.id)
                      }
                      className={`px-3 py-1.5 text-xs border flex items-center gap-1.5 cursor-pointer ${
                        movingMountId === existingMount.id
                          ? 'bg-emerald-700 border-emerald-400 text-white'
                          : 'bg-[#1e2820] hover:bg-[#27342a] border-white/15 text-stone-200'
                      }`}
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      {movingMountId === existingMount.id ? 'Select Empty Slot...' : 'Move Trophy'}
                    </button>
                    <button
                      onClick={() => onRemoveMount(existingMount.id)}
                      className="px-3 py-1.5 text-xs bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove to Storage
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {selectedSlot.mountType === 'full_body' && (
                    <div>
                      <div className="text-xs text-stone-400 mb-1.5">Choose Trophy Pose:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {POSES.map((p) => (
                          <button
                            key={p.key}
                            onClick={() => setSelectedPose(p.key)}
                            className={`px-3 py-1.5 text-xs border cursor-pointer ${
                              selectedPose === p.key
                                ? 'bg-amber-600 border-amber-400 text-white'
                                : 'bg-[#1a221c] border-white/10 text-stone-300'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="text-xs text-stone-400">
                    Select a saved animal below to commission taxidermy and mount it here.
                  </div>
                </div>
              )}
            </div>

            {/* Saved Animals Roster (Up to 10) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-stone-200">
                  Saved Animals ({gameState.savedAnimals.length} / 10)
                </span>
                <span className="text-stone-400">Saved during harvest inspection</span>
              </div>

              {gameState.savedAnimals.length === 0 ? (
                <div className="p-6 text-center text-xs text-stone-400 bg-[#151c17] border border-white/10">
                  No saved harvests in freezer storage. When harvesting an animal in the field, select "Save Animal" or "Taxidermy".
                </div>
              ) : (
                <div className="space-y-2">
                  {gameState.savedAnimals.map((h) => {
                    const spec = SPECIES_MAP[h.speciesId];
                    const plaqueIncompatible =
                      selectedSlot.mountType === 'head_plaque' && spec.category === 'bird';
                    const canMount = !slotLocked && !existingMount && !plaqueIncompatible && gameState.money >= h.taxidermyCost;

                    return (
                      <div
                        key={h.id}
                        className="p-3.5 bg-[#161e18] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">
                            {h.speciesName} · {h.gender} · {h.trophyMedal} ({h.trophyScore})
                          </div>
                          <div className="text-[11px] text-stone-400 mt-0.5">
                            {h.weightKg} kg · {h.ageStage} · {h.furName} ({h.furRarity})
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => onMountAnimal(h.id, selectedSlot.id, selectedPose)}
                            disabled={!canMount}
                            className={`px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                              canMount
                                ? 'bg-amber-600 hover:bg-amber-500 text-white'
                                : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                            }`}
                          >
                            {plaqueIncompatible
                              ? 'Pedestal Only'
                              : existingMount
                              ? 'Slot Occupied'
                              : `Mount ($${h.taxidermyCost})`}
                          </button>
                          <button
                            onClick={() => onDeleteSavedAnimal(h.id)}
                            className="p-1.5 text-stone-400 hover:text-rose-400 cursor-pointer"
                            title="Discard saved harvest"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
