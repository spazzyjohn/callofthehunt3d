import React, { useState } from 'react';
import { X, Crosshair, Volume2, Camera, Binoculars, Shield, Package, ArrowRight } from 'lucide-react';
import { ITEM_MAP } from '../data/equipment';
import { EquipmentCategory, GameItem, SavedGameState } from '../types/game';

interface InventoryModalProps {
  gameState: SavedGameState;
  onClose: () => void;
  onAssignHotbar: (slotIndex: number, itemId: string | null) => void;
  onEquipScope: (scopeId: string) => void;
  onEquipAmmo: (ammoId: string, weaponCaliber: string) => void;
  onSetRifleFinish: (finish: 'walnut' | 'synthetic' | 'camo' | 'blued') => void;
  onEquipHat: (hatId: string | undefined) => void;
  onEquipJacket: (jacketId: string | undefined) => void;
  onEquipTrousers: (trousersId: string | undefined) => void;
  onEquipBoots: (bootsId: string | undefined) => void;
  onEquipGloves: (glovesId: string | undefined) => void;
  onEquipBackpack: (backpackId: string | undefined) => void;
}

const CATEGORIES: { key: 'all' | EquipmentCategory; label: string }[] = [
  { key: 'all', label: 'All Gear' },
  { key: 'weapon', label: 'Weapons' },
  { key: 'ammo', label: 'Ammunition' },
  { key: 'scope', label: 'Scopes' },
  { key: 'caller', label: 'Callers' },
  { key: 'equipment', label: 'Equipment' },
  { key: 'consumable', label: 'Consumables' },
  { key: 'cosmetic', label: 'Apparel & Finishes' },
];

function ItemIcon({ item }: { item: GameItem }) {
  if (item.category === 'weapon' || item.category === 'scope') {
    return <Crosshair className="h-4 w-4 text-amber-400" />;
  }
  if (item.category === 'caller') return <Volume2 className="h-4 w-4 text-emerald-400" />;
  if (item.id === 'equip_camera') return <Camera className="h-4 w-4 text-sky-400" />;
  if (item.id === 'equip_binoculars') return <Binoculars className="h-4 w-4 text-sky-400" />;
  if (item.category === 'cosmetic') return <Shield className="h-4 w-4 text-amber-300" />;
  return <Package className="h-4 w-4 text-stone-300" />;
}

export const InventoryModal: React.FC<InventoryModalProps> = ({
  gameState,
  onClose,
  onAssignHotbar,
  onEquipScope,
  onEquipAmmo,
  onSetRifleFinish,
  onEquipHat,
  onEquipJacket,
  onEquipTrousers,
  onEquipBoots,
  onEquipGloves,
  onEquipBackpack,
}) => {
  const [filter, setFilter] = useState<'all' | EquipmentCategory>('all');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    gameState.inventory[0]?.itemId || null
  );
  const [dragItemId, setDragItemId] = useState<string | null>(null);

  const ownedItems = gameState.inventory
    .filter((entry) => entry.quantity > 0 && ITEM_MAP[entry.itemId])
    .map((entry) => ({ item: ITEM_MAP[entry.itemId], quantity: entry.quantity }))
    .filter(({ item }) => filter === 'all' || item.category === filter);

  const selectedItem = selectedItemId ? ITEM_MAP[selectedItemId] : null;
  const isHotbarAssignable = (item: GameItem) =>
    item.category === 'weapon' ||
    item.category === 'caller' ||
    item.category === 'equipment' ||
    item.category === 'consumable';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 pointer-events-auto">
      <div className="w-full max-w-5xl max-h-[92dvh] bg-[#121814] border border-white/15 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 sm:py-4 border-b border-white/10 bg-[#0d120e]">
          <div>
            <h2 className="font-display text-xl sm:text-2xl tracking-wide text-white">Field Loadout & Hotbar</h2>
            <p className="text-[11px] sm:text-xs text-stone-400">
              Tap or drag any weapon, bow, caller, optic, or consumable onto slots 1–5.
            </p>
          </div>
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs bg-[#1b241d] hover:bg-[#243027] text-stone-200 border border-white/10 flex items-center gap-1.5 cursor-pointer"
          >
            <X className="h-4 w-4" /> Close
          </button>
        </div>

        {/* 5-Slot Customisable Hotbar */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 bg-[#161e18] border-b border-white/10">
          <div className="text-xs font-medium text-stone-300 mb-2">
            Active Equipment Hotbar (Keys 1 – 5)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {gameState.hotbar.map((slotItemId, idx) => {
              const slotItem = slotItemId ? ITEM_MAP[slotItemId] : null;
              return (
                <div
                  key={idx}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragItemId && ITEM_MAP[dragItemId] && isHotbarAssignable(ITEM_MAP[dragItemId])) {
                      onAssignHotbar(idx, dragItemId);
                      setDragItemId(null);
                    }
                  }}
                  className="p-3 bg-[#101511] border border-white/15 hover:border-amber-500/60 transition-colors flex flex-col justify-between min-h-[74px]"
                >
                  <div className="flex items-center justify-between text-[11px] text-stone-400">
                    <span className="font-mono-tabular font-semibold text-amber-400">Slot {idx + 1}</span>
                    {slotItem && (
                      <button
                        onClick={() => onAssignHotbar(idx, null)}
                        className="text-stone-500 hover:text-rose-400 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="mt-1.5 text-xs font-medium text-white truncate">
                    {slotItem ? slotItem.name : 'Drop or Assign Item'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="px-6 py-2.5 bg-[#101511] border-b border-white/10 flex items-center gap-1.5 overflow-x-auto">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              onClick={() => setFilter(c.key)}
              className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === c.key
                  ? 'bg-amber-600 text-white'
                  : 'bg-[#19221b] text-stone-300 hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Main Split: Inventory Grid + Selected Item Inspector */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 overflow-y-auto md:overflow-hidden">
          {/* Inventory List */}
          <div className="md:col-span-7 md:overflow-y-auto p-3.5 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start border-b md:border-b-0 md:border-r border-white/10">
            {ownedItems.map(({ item, quantity }) => {
              const selected = selectedItemId === item.id;
              const isEquippedAmmo =
                (item.compatibleCaliber &&
                  gameState.equippedAmmoByCaliber?.[item.compatibleCaliber] === item.id) ||
                item.id === gameState.equippedRifleAmmoId ||
                item.id === gameState.equippedShotgunAmmoId;
              const isEquippedScope = item.id === gameState.equippedRifleScopeId;
              const isEquippedFinish =
                item.category === 'cosmetic' &&
                ((item.finishStyle && item.finishStyle === gameState.equippedRifleFinish) ||
                  item.id === gameState.equippedHat ||
                  item.id === gameState.equippedJacket ||
                  item.id === gameState.equippedTrousers ||
                  item.id === gameState.equippedBoots ||
                  item.id === gameState.equippedGloves ||
                  item.id === gameState.equippedBackpack);
              const assignable = isHotbarAssignable(item);

              return (
                <div
                  key={item.id}
                  draggable={assignable}
                  onDragStart={() => setDragItemId(item.id)}
                  onClick={() => setSelectedItemId(item.id)}
                  className={`p-3 border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#1d2820] border-amber-500/70'
                      : 'bg-[#161e18] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ItemIcon item={item} />
                      <span className="text-xs font-semibold text-white truncate">{item.name}</span>
                    </div>
                    <span className="text-xs font-mono-tabular text-stone-400 shrink-0">
                      x{quantity}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-stone-400">
                    <span className="capitalize">{item.category}</span>
                    {(isEquippedAmmo || isEquippedScope || isEquippedFinish) && (
                      <span className="text-emerald-400 font-medium">Equipped</span>
                    )}
                    {assignable && !isEquippedAmmo && (
                      <span className="text-stone-500">Tap / Drag</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Item Details & Quick Actions */}
          <div className="md:col-span-5 p-3.5 sm:p-5 md:overflow-y-auto bg-[#0f1410] flex flex-col justify-between">
            {selectedItem ? (
              <div className="space-y-4">
                <div>
                  <div className="text-xs text-amber-400 capitalize">{selectedItem.category}</div>
                  <h3 className="font-display text-2xl text-white mt-0.5">{selectedItem.name}</h3>
                  <p className="text-xs text-stone-300 mt-2 leading-relaxed">
                    {selectedItem.description}
                  </p>
                </div>

                <div className="border-t border-white/10 pt-3 space-y-2">
                  {Object.entries(selectedItem.stats).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between text-xs">
                      <span className="text-stone-400">{k}</span>
                      <span className="font-mono-tabular text-stone-100">{v}</span>
                    </div>
                  ))}
                </div>

                {/* Contextual Equip / Assign Controls */}
                <div className="border-t border-white/10 pt-4 space-y-2.5">
                  {selectedItem.category === 'scope' && (
                    <button
                      onClick={() => onEquipScope(selectedItem.id)}
                      className="w-full py-2.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                    >
                      {gameState.equippedRifleScopeId === selectedItem.id
                        ? 'Currently Mounted on Rifle'
                        : 'Mount Optic on Rifle'}
                    </button>
                  )}

                  {selectedItem.category === 'ammo' && selectedItem.compatibleCaliber && (
                    <button
                      onClick={() => onEquipAmmo(selectedItem.id, selectedItem.compatibleCaliber!)}
                      className="w-full py-2.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                    >
                      {(selectedItem.compatibleCaliber &&
                        gameState.equippedAmmoByCaliber?.[selectedItem.compatibleCaliber] === selectedItem.id) ||
                      gameState.equippedRifleAmmoId === selectedItem.id ||
                      gameState.equippedShotgunAmmoId === selectedItem.id
                        ? 'Currently Chambered Ammunition'
                        : `Load ${selectedItem.compatibleCaliber} Ammunition`}
                    </button>
                  )}

                  {selectedItem.category === 'cosmetic' &&
                    selectedItem.finishStyle && (
                      <button
                        onClick={() =>
                          onSetRifleFinish(
                            selectedItem.finishStyle as 'walnut' | 'synthetic' | 'camo' | 'blued'
                          )
                        }
                        className="w-full py-2.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                      >
                        {gameState.equippedRifleFinish === selectedItem.finishStyle
                          ? 'Active Rifle Stock Finish'
                          : 'Apply Stock Finish to Rifle'}
                      </button>
                    )}

                  {selectedItem.category === 'cosmetic' && selectedItem.cosmeticType === 'hat' && (
                    <button
                      onClick={() =>
                        onEquipHat(gameState.equippedHat === selectedItem.id ? undefined : selectedItem.id)
                      }
                      className="w-full py-2.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                    >
                      {gameState.equippedHat === selectedItem.id ? 'Remove Hat' : 'Wear Hat'}
                    </button>
                  )}

                  {selectedItem.category === 'cosmetic' && selectedItem.cosmeticType === 'jacket' && (
                    <button
                      onClick={() =>
                        onEquipJacket(gameState.equippedJacket === selectedItem.id ? undefined : selectedItem.id)
                      }
                      className="w-full py-2.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                    >
                      {gameState.equippedJacket === selectedItem.id ? 'Remove Jacket' : 'Wear Jacket'}
                    </button>
                  )}

                  {selectedItem.category === 'cosmetic' && selectedItem.cosmeticType === 'trousers' && (
                    <button
                      onClick={() =>
                        onEquipTrousers(gameState.equippedTrousers === selectedItem.id ? undefined : selectedItem.id)
                      }
                      className="w-full py-2.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                    >
                      {gameState.equippedTrousers === selectedItem.id ? 'Remove Trousers' : 'Wear Trousers'}
                    </button>
                  )}

                  {selectedItem.category === 'cosmetic' && selectedItem.cosmeticType === 'boots' && (
                    <button
                      onClick={() =>
                        onEquipBoots(gameState.equippedBoots === selectedItem.id ? undefined : selectedItem.id)
                      }
                      className="w-full py-2.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                    >
                      {gameState.equippedBoots === selectedItem.id ? 'Remove Boots' : 'Wear Boots'}
                    </button>
                  )}

                  {selectedItem.category === 'cosmetic' && selectedItem.cosmeticType === 'gloves' && (
                    <button
                      onClick={() =>
                        onEquipGloves(gameState.equippedGloves === selectedItem.id ? undefined : selectedItem.id)
                      }
                      className="w-full py-2.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                    >
                      {gameState.equippedGloves === selectedItem.id ? 'Remove Gloves' : 'Wear Gloves'}
                    </button>
                  )}

                  {selectedItem.category === 'cosmetic' && selectedItem.cosmeticType === 'backpack' && (
                    <button
                      onClick={() =>
                        onEquipBackpack(gameState.equippedBackpack === selectedItem.id ? undefined : selectedItem.id)
                      }
                      className="w-full py-2.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                    >
                      {gameState.equippedBackpack === selectedItem.id ? 'Remove Backpack' : 'Equip Backpack'}
                    </button>
                  )}

                  {isHotbarAssignable(selectedItem) && (
                    <div>
                      <div className="text-xs text-stone-400 mb-2 flex items-center gap-1">
                        <ArrowRight className="h-3.5 w-3.5 text-amber-400" /> Assign directly to Hotbar Slot:
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[0, 1, 2, 3, 4].map((slotIdx) => (
                          <button
                            key={slotIdx}
                            onClick={() => onAssignHotbar(slotIdx, selectedItem.id)}
                            className={`py-2 text-xs font-mono-tabular border cursor-pointer ${
                              gameState.hotbar[slotIdx] === selectedItem.id
                                ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                                : 'bg-[#19221b] border-white/15 text-stone-200 hover:border-amber-400'
                            }`}
                          >
                            {slotIdx + 1}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-xs text-stone-400">Select an item to inspect details.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
