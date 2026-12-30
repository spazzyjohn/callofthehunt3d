import React, { useEffect, useMemo, useState } from 'react';
import { X, ShoppingBag, Lock, Check, Rotate3D } from 'lucide-react';
import { GAME_ITEMS } from '../data/equipment';
import { EquipmentCategory, SavedGameState } from '../types/game';
import { ItemPreview3D } from './ItemPreview3D';

interface LodgeShopModalProps {
  gameState: SavedGameState;
  initialCategory?: 'all' | EquipmentCategory;
  onClose: () => void;
  onBuyItem: (itemId: string) => void;
}

const SHOP_CATS: { key: 'all' | EquipmentCategory; label: string }[] = [
  { key: 'all', label: 'All Stock' },
  { key: 'weapon', label: 'Firearms' },
  { key: 'vehicle', label: 'ATV & Boats' },
  { key: 'scope', label: 'Optics' },
  { key: 'ammo', label: 'Ammunition' },
  { key: 'caller', label: 'Callers' },
  { key: 'equipment', label: 'Field Gear' },
  { key: 'consumable', label: 'Supplies' },
  { key: 'cosmetic', label: 'Apparel & Finishes' },
];

export const LodgeShopModal: React.FC<LodgeShopModalProps> = ({
  gameState,
  initialCategory = 'all',
  onClose,
  onBuyItem,
}) => {
  const [cat, setCat] = useState<'all' | EquipmentCategory>(initialCategory);
  useEffect(() => {
    setCat(initialCategory);
  }, [initialCategory]);
  const items = useMemo(
    () => GAME_ITEMS.filter((it) => it.price > 0 && (cat === 'all' || it.category === cat)),
    [cat]
  );
  const [selectedId, setSelectedId] = useState<string>(items[0]?.id || GAME_ITEMS[0].id);

  useEffect(() => {
    if (!items.some((i) => i.id === selectedId) && items.length > 0) {
      setSelectedId(items[0].id);
    }
  }, [items, selectedId]);

  const selectedItem = items.find((i) => i.id === selectedId) || items[0] || null;
  const getOwnedQty = (id: string) =>
    gameState.inventory.find((i) => i.itemId === id)?.quantity || 0;

  const selectedOwnedQty = selectedItem ? getOwnedQty(selectedItem.id) : 0;
  const selectedIsConsumable =
    selectedItem ? selectedItem.category === 'ammo' || selectedItem.category === 'consumable' : false;
  const selectedAlreadyOwned = Boolean(selectedItem && !selectedIsConsumable && selectedOwnedQty > 0);
  const selectedLocked = Boolean(selectedItem && gameState.level < selectedItem.unlockedLevel);
  const selectedCanAfford = Boolean(selectedItem && gameState.money >= selectedItem.price);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 pointer-events-auto">
      <div className="w-full max-w-6xl max-h-[93dvh] bg-[#111713] border border-white/15 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-white/10 bg-[#0d120e]">
          <div>
            <h2 className="font-display text-xl sm:text-2xl tracking-wide text-white">
              {cat === 'vehicle' ? 'Mossbrook Marine & Motors' : 'Silverpine Outfitter'}
            </h2>
            <p className="text-[11px] sm:text-xs text-stone-400">
              {cat === 'vehicle'
                ? 'Inspect boats, marine outboard motors, ATVs, and torque upgrade kits in 3D before purchase.'
                : 'Inspect firearms, optics, ammunition, callers, field gear, and hunter apparel in 3D before purchase.'}
            </p>
          </div>
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="text-right">
              <div className="text-[10px] sm:text-[11px] text-stone-400">Hunter Balance</div>
              <div className="font-mono-tabular text-sm sm:text-base font-bold text-amber-400">
                ${gameState.money.toLocaleString()} · Lvl {gameState.level}
              </div>
            </div>
            <button
              onClick={onClose}
              className="px-3 py-2 text-xs bg-[#1b241d] hover:bg-[#243027] text-stone-200 border border-white/10 flex items-center gap-1.5 cursor-pointer"
            >
              <X className="h-4 w-4" /> Close
            </button>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#0f1410] border-b border-white/10 flex items-center gap-1.5 overflow-x-auto">
          {SHOP_CATS.map((c) => (
            <button
              key={c.key}
              onClick={() => setCat(c.key)}
              className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                cat === c.key ? 'bg-amber-600 text-white' : 'bg-[#19221b] text-stone-300 hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Split Layout: Featured Interactive 3D Stage + Catalog Browser */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          {/* Left: Large Interactive 3D Inspection Stage */}
          <div className="lg:col-span-5 flex flex-col bg-[#0c110d] border-b lg:border-b-0 lg:border-r border-white/10">
            {selectedItem ? (
              <>
                <div className="relative h-[240px] sm:h-[290px] lg:h-[310px] w-full bg-[radial-gradient(circle_at_50%_42%,#243026_0%,#0d130f_72%)] border-b border-white/10 overflow-hidden">
                  <ItemPreview3D item={selectedItem} />
                  <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-amber-300/90">
                    <span>{selectedItem.category}</span>
                    {selectedItem.cosmeticType && (
                      <>
                        <span className="text-stone-500">·</span>
                        <span className="text-stone-300">{selectedItem.cosmeticType}</span>
                      </>
                    )}
                  </div>
                  <div className="pointer-events-none absolute bottom-2.5 left-3 flex items-center gap-1.5 text-[10px] text-stone-400">
                    <Rotate3D className="h-3.5 w-3.5 text-amber-400/80" />
                    <span>Drag to rotate · Scroll to zoom</span>
                  </div>
                  {selectedOwnedQty > 0 && (
                    <div className="pointer-events-none absolute right-3 top-3 text-[11px] font-mono-tabular text-emerald-300">
                      Owned: {selectedOwnedQty}
                    </div>
                  )}
                </div>

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div>
                      <h3 className="font-display text-2xl text-white leading-tight">{selectedItem.name}</h3>
                      <p className="text-xs text-stone-300 mt-1.5 leading-relaxed">{selectedItem.description}</p>
                    </div>

                    <div className="pt-2.5 border-t border-white/10 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                      {Object.entries(selectedItem.stats).map(([k, v]) => (
                        <div key={k} className="flex flex-col">
                          <span className="text-[10px] uppercase tracking-wider text-stone-400">{k}</span>
                          <span className="font-mono-tabular text-stone-100 mt-0.5">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-stone-400">Price</div>
                      <div className="font-mono-tabular text-lg font-bold text-white">
                        ${selectedItem.price.toLocaleString()}
                      </div>
                    </div>

                    {selectedLocked ? (
                      <span className="px-4 py-2.5 text-xs bg-stone-800 text-stone-400 flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5" /> Unlocks Level {selectedItem.unlockedLevel}
                      </span>
                    ) : selectedAlreadyOwned ? (
                      <span className="px-4 py-2.5 text-xs bg-emerald-950/60 border border-emerald-700/40 text-emerald-300 flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5" /> Owned in Loadout
                      </span>
                    ) : (
                      <button
                        onClick={() => onBuyItem(selectedItem.id)}
                        disabled={!selectedCanAfford}
                        className={`px-5 py-2.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                          selectedCanAfford
                            ? 'bg-amber-600 hover:bg-amber-500 text-white'
                            : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                        }`}
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        {selectedIsConsumable
                          ? `Buy Pack (+${selectedItem.packQuantity || 1})`
                          : 'Purchase Item'}
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="p-8 text-xs text-stone-400">Select an item to preview in 3D.</div>
            )}
          </div>

          {/* Right: Filterable Equipment Catalog Grid */}
          <div className="lg:col-span-7 lg:overflow-y-auto p-3.5 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start">
            {items.map((item) => {
              const ownedQty = getOwnedQty(item.id);
              const isConsumableOrAmmo = item.category === 'ammo' || item.category === 'consumable';
              const alreadyOwnedUnique = !isConsumableOrAmmo && ownedQty > 0;
              const locked = gameState.level < item.unlockedLevel;
              const active = selectedItem?.id === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`text-left p-3.5 border transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${
                    active
                      ? 'bg-[#1e2a21] border-amber-500/80'
                      : 'bg-[#161e18] border-white/10 hover:border-white/25'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] uppercase tracking-wider text-amber-400">
                        {item.cosmeticType || item.category}
                      </span>
                      {alreadyOwnedUnique ? (
                        <span className="text-[10px] font-medium text-emerald-400 flex items-center gap-1">
                          <Check className="h-3 w-3" /> Owned
                        </span>
                      ) : ownedQty > 0 ? (
                        <span className="text-[10px] font-mono-tabular text-emerald-400">x{ownedQty}</span>
                      ) : locked ? (
                        <span className="text-[10px] text-stone-500 flex items-center gap-1">
                          <Lock className="h-3 w-3" /> Lvl {item.unlockedLevel}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      {item.colorHex && (
                        <span
                          className="h-3 w-3 rounded-sm border border-white/25 shrink-0"
                          style={{ backgroundColor: item.colorHex }}
                        />
                      )}
                      <h4 className="font-display text-lg text-white leading-snug truncate">{item.name}</h4>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-white/5 pt-2">
                    <span className="text-stone-400 truncate max-w-[160px]">
                      {Object.values(item.stats)[0] || item.category}
                    </span>
                    <span className="font-mono-tabular font-semibold text-white">
                      ${item.price.toLocaleString()}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
