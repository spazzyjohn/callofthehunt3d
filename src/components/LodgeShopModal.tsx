import React, { useState } from 'react';
import { X, ShoppingBag, Lock, Check } from 'lucide-react';
import { GAME_ITEMS } from '../data/equipment';
import { EquipmentCategory, SavedGameState } from '../types/game';

interface LodgeShopModalProps {
  gameState: SavedGameState;
  onClose: () => void;
  onBuyItem: (itemId: string) => void;
}

const SHOP_CATS: { key: 'all' | EquipmentCategory; label: string }[] = [
  { key: 'all', label: 'All Stock' },
  { key: 'weapon', label: 'Firearms' },
  { key: 'scope', label: 'Optics' },
  { key: 'ammo', label: 'Ammunition' },
  { key: 'caller', label: 'Callers' },
  { key: 'equipment', label: 'Field Gear' },
  { key: 'consumable', label: 'Supplies' },
  { key: 'cosmetic', label: 'Finishes' },
];

export const LodgeShopModal: React.FC<LodgeShopModalProps> = ({
  gameState,
  onClose,
  onBuyItem,
}) => {
  const [cat, setCat] = useState<'all' | EquipmentCategory>('all');

  const items = GAME_ITEMS.filter((it) => it.price > 0 && (cat === 'all' || it.category === cat));

  const getOwnedQty = (id: string) =>
    gameState.inventory.find((i) => i.itemId === id)?.quantity || 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
      <div className="w-full max-w-5xl max-h-[90vh] bg-[#121814] border border-white/15 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0d120e]">
          <div>
            <h2 className="font-display text-2xl tracking-wide text-white">Silverpine Outfitter</h2>
            <p className="text-xs text-stone-400">
              Purchase precision firearms, optics, ammunition, callers, and field supplies.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[11px] text-stone-400">Hunter Balance</div>
              <div className="font-mono-tabular text-base font-bold text-amber-400">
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
        <div className="px-6 py-2.5 bg-[#101511] border-b border-white/10 flex items-center gap-1.5 overflow-x-auto">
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

        {/* Catalog Grid */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 content-start">
          {items.map((item) => {
            const ownedQty = getOwnedQty(item.id);
            const isConsumableOrAmmo = item.category === 'ammo' || item.category === 'consumable';
            const alreadyOwnedUnique = !isConsumableOrAmmo && ownedQty > 0;
            const locked = gameState.level < item.unlockedLevel;
            const canAfford = gameState.money >= item.price;

            return (
              <div
                key={item.id}
                className="p-4 bg-[#161e18] border border-white/10 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-wider text-amber-400">
                      {item.category}
                    </span>
                    {ownedQty > 0 && (
                      <span className="text-[11px] font-mono-tabular text-emerald-400">
                        Owned: {ownedQty}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-xl text-white mt-0.5">{item.name}</h3>
                  <p className="text-xs text-stone-300 mt-1.5 leading-relaxed">{item.description}</p>
                  <div className="mt-3 pt-2.5 border-t border-white/10 space-y-1">
                    {Object.entries(item.stats).slice(0, 3).map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between text-[11px]">
                        <span className="text-stone-400">{k}</span>
                        <span className="font-mono-tabular text-stone-200">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-sm font-bold text-white">
                    ${item.price.toLocaleString()}
                  </span>

                  {locked ? (
                    <span className="px-3 py-1.5 text-xs bg-stone-800 text-stone-400 flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5" /> Level {item.unlockedLevel}
                    </span>
                  ) : alreadyOwnedUnique ? (
                    <span className="px-3 py-1.5 text-xs bg-emerald-950/60 border border-emerald-700/40 text-emerald-300 flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5" /> Owned
                    </span>
                  ) : (
                    <button
                      onClick={() => onBuyItem(item.id)}
                      disabled={!canAfford}
                      className={`px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        canAfford
                          ? 'bg-amber-600 hover:bg-amber-500 text-white'
                          : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      {isConsumableOrAmmo ? `Buy (+${item.packQuantity || 1})` : 'Purchase'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
