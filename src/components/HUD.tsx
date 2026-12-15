import React from 'react';
import { Wind, Compass, Eye, Volume2 } from 'lucide-react';
import { ITEM_MAP } from '../data/equipment';
import { SPECIES_MAP } from '../data/species';
import { HudSnapshot } from '../engine/simulation';
import { SavedGameState } from '../types/game';

interface HUDProps {
  hud: HudSnapshot;
  gameState: SavedGameState;
  notification: { msg: string; tone: 'info' | 'success' | 'warn' } | null;
  onSelectHotbar: (idx: number) => void;
  onResumePointerLock: () => void;
}

function formatClock(mins: number): string {
  const m = Math.floor(mins) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function cardinalLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(((deg % 360) / 45)) % 8];
}

export const HUD: React.FC<HUDProps> = ({
  hud,
  gameState,
  notification,
  onSelectHotbar,
  onResumePointerLock,
}) => {
  const isScopeOverlay =
    hud.isScopeReady &&
    (hud.activeToolType === 'rifle' ||
      hud.activeToolType === 'binoculars' ||
      hud.activeToolType === 'camera');

  // Relative wind arrow angle relative to player heading
  const relWindDeg = (hud.weather.windDirectionDeg - hud.headingDeg + 360) % 360;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none">
      {/* Telescopic Scope / Binoculars / Camera ADS Overlay */}
      {isScopeOverlay && hud.activeToolType === 'rifle' && (
        <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
          <div
            className="relative rounded-full border-[14px] border-[#0a0d0b] ring-2 ring-white/10"
            style={{
              width: 'min(78vh, 660px)',
              height: 'min(78vh, 660px)',
              boxShadow:
                '0 0 0 9999px rgba(4, 6, 5, 0.96), inset 0 0 55px rgba(0, 0, 0, 0.82), inset 0 0 12px rgba(0, 0, 0, 0.95)',
              background:
                'radial-gradient(circle at 50% 50%, rgba(255,255,255,0) 64%, rgba(6,10,8,0.38) 88%, rgba(2,4,3,0.88) 100%)',
            }}
          >
            {/* Clean Full-Intersection Duplex Crosshair Reticle */}
            <svg viewBox="0 0 400 400" className="w-full h-full block">
              {/* Tapered Outer Duplex Posts */}
              <line x1="0" y1="200" x2="96" y2="200" stroke="#080a09" strokeWidth="3.8" />
              <line x1="304" y1="200" x2="400" y2="200" stroke="#080a09" strokeWidth="3.8" />
              <line x1="200" y1="0" x2="200" y2="96" stroke="#080a09" strokeWidth="3.8" />
              <line x1="200" y1="304" x2="200" y2="400" stroke="#080a09" strokeWidth="3.8" />

              {/* Clean Continuous Center Cross Lines */}
              <line x1="96" y1="200" x2="304" y2="200" stroke="#0a0c0b" strokeWidth="1.25" />
              <line x1="200" y1="96" x2="200" y2="304" stroke="#0a0c0b" strokeWidth="1.25" />
            </svg>

            {/* Top Bezel Optic Label */}
            <div className="absolute top-5 left-1/2 -translate-x-1/2 bg-[#0a0f0c]/88 border border-white/10 px-3 py-0.5 text-[11px] font-mono-tabular text-stone-300 tracking-wide">
              {hud.scopeName}
            </div>

            {/* Bottom Bezel Magnification & Ballistic Readout */}
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 bg-[#0a0f0c]/90 border border-amber-500/30 px-3.5 py-1 text-xs font-mono-tabular text-amber-300">
              <span className="font-bold">{hud.aimZoom}.0x</span>
              <span className="text-stone-500">|</span>
              <span className="text-stone-300">Zero 150m</span>
              <span className="text-stone-500">|</span>
              <span className="text-sky-300">{hud.weather.windSpeedMs.toFixed(1)} m/s</span>
            </div>
          </div>
        </div>
      )}

      {isScopeOverlay && hud.activeToolType === 'binoculars' && (
        <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
          <div
            className="relative flex items-center justify-center"
            style={{
              width: 'min(92vw, 940px)',
              height: 'min(64vh, 540px)',
              boxShadow: '0 0 0 9999px rgba(4, 6, 5, 0.94)',
              borderRadius: '260px',
              border: '12px solid #090c0a',
              background:
                'radial-gradient(circle at 33% 50%, transparent 40%, rgba(4,6,5,0.72) 66%), radial-gradient(circle at 67% 50%, transparent 40%, rgba(4,6,5,0.72) 66%)',
            }}
          >
            {/* Rangefinder Stadia */}
            <svg viewBox="0 0 400 240" className="w-full h-full block">
              <line x1="168" y1="120" x2="192" y2="120" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
              <line x1="208" y1="120" x2="232" y2="120" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
              <line x1="200" y1="96" x2="200" y2="112" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
              <line x1="200" y1="128" x2="200" y2="156" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
              <circle cx="200" cy="120" r="1.8" fill="#fbbf24" />
            </svg>
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 bg-[#0a0f0c]/90 border border-white/15 px-3.5 py-1 text-xs font-mono-tabular text-amber-300">
              Binoculars · {hud.aimZoom}.0x · Scroll to Adjust
            </div>
          </div>
        </div>
      )}

      {isScopeOverlay && hud.activeToolType === 'camera' && (
        <div className="absolute inset-0 flex items-center justify-center p-10">
          <div className="relative w-full max-w-3xl aspect-[16/10] border border-white/35 bg-black/5 shadow-[0_0_0_9999px_rgba(4,6,5,0.72)]">
            <div className="absolute left-4 top-4 h-6 w-6 border-l-2 border-t-2 border-amber-400" />
            <div className="absolute right-4 top-4 h-6 w-6 border-r-2 border-t-2 border-amber-400" />
            <div className="absolute left-4 bottom-4 h-6 w-6 border-l-2 border-b-2 border-amber-400" />
            <div className="absolute right-4 bottom-4 h-6 w-6 border-r-2 border-b-2 border-amber-400" />
            <div className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 border border-amber-400/85" />
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#0b100c]/90 border border-white/15 px-3.5 py-1 text-xs font-mono-tabular text-amber-300">
              RAW · {hud.aimZoom * 35}mm · Left Click to Photograph
            </div>
          </div>
        </div>
      )}

      {/* Subtle Center Crosshair when not using scope or shotgun iron sights */}
      {!isScopeOverlay && !(hud.isAiming && hud.activeToolType === 'shotgun') && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="h-1.5 w-1.5 rounded-full bg-white/80 shadow-[0_0_4px_rgba(0,0,0,0.95)]" />
        </div>
      )}

      {/* Spotted Animal Readout */}
      {hud.spottedAnimalInfo && (
        <div className="absolute left-1/2 top-[22%] -translate-x-1/2 bg-[#101611]/90 border border-amber-500/40 px-4 py-2 text-center">
          <div className="text-sm font-semibold text-amber-300">
            {hud.spottedAnimalInfo.name} · {hud.spottedAnimalInfo.gender}
          </div>
          <div className="text-xs font-mono-tabular text-stone-300 mt-0.5">
            {hud.spottedAnimalInfo.distanceM} m · Est. {hud.spottedAnimalInfo.weightEst} · State:{' '}
            <span className="capitalize text-white">{hud.spottedAnimalInfo.alertState}</span>
          </div>
        </div>
      )}

      {/* Top-Left Minimal Compass, Wind & Region */}
      <div className="absolute left-5 top-4 flex flex-col gap-1.5 bg-[#0e1410]/85 border border-white/10 px-3.5 py-2.5">
        <div className="flex items-center gap-3 text-xs text-stone-200">
          <Compass className="h-4 w-4 text-amber-400 shrink-0" />
          <span className="font-mono-tabular font-semibold text-white">
            {cardinalLabel(hud.headingDeg)} {hud.headingDeg}°
          </span>
          <span className="text-stone-500">·</span>
          <span className="text-stone-300">{hud.regionName}</span>
        </div>
        <div className="flex items-center gap-3 text-xs text-stone-300">
          <Wind
            className="h-4 w-4 text-sky-400 shrink-0 transition-transform"
            style={{ transform: `rotate(${relWindDeg}deg)` }}
          />
          <span className="font-mono-tabular">
            Wind {hud.weather.windSpeedMs.toFixed(1)} m/s
          </span>
          <span className="text-stone-500">·</span>
          <span className="capitalize">{hud.weather.condition}</span>
          <span className="text-stone-500">·</span>
          <span className="font-mono-tabular">{hud.weather.temperatureC}°C</span>
        </div>
        {(hud.scentMaskedTimer > 0 || hud.trackingActive) && (
          <div className="flex items-center gap-3 text-[11px] text-amber-300 pt-0.5">
            {hud.trackingActive && (
              <span className="flex items-center gap-1">
                <Eye className="h-3.5 w-3.5" /> Tracking Mode
              </span>
            )}
            {hud.scentMaskedTimer > 0 && (
              <span>Scent Masked {Math.ceil(hud.scentMaskedTimer)}s</span>
            )}
          </div>
        )}
      </div>

      {/* Top-Right Minimal Time & Balance */}
      <div className="absolute right-5 top-4 flex items-center gap-4 bg-[#0e1410]/85 border border-white/10 px-4 py-2 text-xs">
        <span className="font-mono-tabular text-stone-200">
          Day {gameState.dayCount} · {formatClock(gameState.timeOfDayMinutes)}
        </span>
        <span className="text-stone-500">|</span>
        <span className="font-mono-tabular font-semibold text-amber-400">
          ${gameState.money.toLocaleString()}
        </span>
        <span className="text-stone-500">|</span>
        <span className="font-mono-tabular text-stone-300">Lvl {gameState.level}</span>
      </div>

      {/* Notification Toast */}
      {notification && (
        <div
          className={`absolute left-1/2 top-16 -translate-x-1/2 px-4 py-2 text-xs font-medium border ${
            notification.tone === 'success'
              ? 'bg-[#112217]/95 border-emerald-500/40 text-emerald-200'
              : notification.tone === 'warn'
              ? 'bg-[#261611]/95 border-amber-500/50 text-amber-200'
              : 'bg-[#101612]/92 border-white/15 text-stone-100'
          }`}
        >
          {notification.msg}
        </div>
      )}

      {/* Track Evidence Inspection Panel (when TAB active & looking at track) */}
      {hud.inspectedTrack && (
        <div className="absolute left-1/2 bottom-40 -translate-x-1/2 bg-[#0e1510]/92 border border-amber-500/45 px-4 py-2.5 text-xs min-w-[280px]">
          <div className="font-semibold text-amber-300">
            {SPECIES_MAP[hud.inspectedTrack.speciesId].name} · {hud.inspectedTrack.type.toUpperCase()}
          </div>
          <div className="text-stone-300 mt-1 flex items-center gap-2 font-mono-tabular">
            <span>Age: {hud.inspectedTrack.ageCategory}</span>
            <span>·</span>
            <span>Gender: {hud.inspectedTrack.gender}</span>
            <span>·</span>
            <span>
              Dir: {Math.round(((hud.inspectedTrack.headingRad * 180) / Math.PI + 360) % 360)}°
            </span>
          </div>
          {hud.inspectedTrack.bleedRate && (
            <div className="text-rose-400 font-medium mt-0.5">
              Bleed Rate: {hud.inspectedTrack.bleedRate}
            </div>
          )}
        </div>
      )}

      {/* Context Interaction Prompt */}
      {hud.interactPrompt && (
        <div className="absolute left-1/2 bottom-28 -translate-x-1/2 bg-[#121913]/92 border border-amber-400/60 px-4 py-2 text-xs font-semibold tracking-wide text-amber-200">
          {hud.interactPrompt}
        </div>
      )}

      {/* Click-to-Aim Prompt when pointer unlocked during active play */}
      {!hud.pointerLocked && (
        <button
          onClick={onResumePointerLock}
          className="pointer-events-auto absolute left-1/2 top-28 -translate-x-1/2 bg-[#131b14]/90 hover:bg-[#1b271d] border border-amber-500/40 px-4 py-1.5 text-xs text-stone-200 transition-colors cursor-pointer"
        >
          Click viewport to lock mouse aim · ESC for menu
        </button>
      )}

      {/* Bottom-Center 5-Slot Hotbar */}
      <div className="pointer-events-auto absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        <div className="flex items-center gap-1.5 bg-[#0e1410]/88 border border-white/10 p-1.5">
          {gameState.hotbar.map((itemId, idx) => {
            const item = itemId ? ITEM_MAP[itemId] : null;
            const active = gameState.activeHotbarIndex === idx;
            return (
              <button
                key={idx}
                onClick={() => onSelectHotbar(idx)}
                className={`relative flex items-center gap-2 px-3 py-2 text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-600/25 border border-amber-500/70 text-amber-200'
                    : 'bg-[#161e17] border border-white/5 text-stone-400 hover:text-stone-200'
                }`}
              >
                <span className="font-mono-tabular text-[11px] text-stone-400">{idx + 1}</span>
                <span className="max-w-[110px] truncate font-medium">
                  {item ? item.name.replace('Silverpine 8x42 ', '').replace('Tikka T3x ', 'T3x ') : 'Empty'}
                </span>
              </button>
            );
          })}
        </div>
        <div className="text-[11px] text-stone-400 bg-[#0d120e]/80 px-3 py-0.5 border border-white/5">
          WASD Move · Shift Sprint · C Crouch · RMB Aim · TAB Track · H Phone · I Inventory
        </div>
      </div>

      {/* Bottom-Right Minimal Weapon, Ammo & Stamina */}
      <div className="absolute right-5 bottom-4 bg-[#0e1410]/88 border border-white/10 px-4 py-3 min-w-[220px]">
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs font-semibold text-stone-100 truncate max-w-[155px]">
            {hud.activeItemName}
          </span>
          <span className="text-[11px] text-stone-400">
            {hud.isCrouching ? 'Crouch' : hud.isSprinting ? 'Sprint' : 'Stand'}
          </span>
        </div>

        {(hud.activeToolType === 'rifle' || hud.activeToolType === 'shotgun') && (
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-[11px] text-stone-400 truncate max-w-[130px]">{hud.ammoName}</span>
            <span className="font-mono-tabular text-lg font-bold text-amber-400">
              {hud.ammoInMag} <span className="text-xs font-normal text-stone-400">/ {hud.reserveAmmo}</span>
            </span>
          </div>
        )}

        {hud.activeToolType === 'caller' && (
          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-amber-300">
            <Volume2 className="h-3.5 w-3.5" /> Left Click to Call
          </div>
        )}

        <div className="mt-2.5 flex items-center gap-2">
          <span className="text-[10px] text-stone-400 uppercase tracking-wider">Stamina</span>
          <div className="h-1.5 flex-1 bg-stone-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-100"
              style={{ width: `${Math.round(hud.stamina)}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
