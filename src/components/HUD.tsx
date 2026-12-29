import React, { useRef, useState } from 'react';
import {
  Wind,
  Compass,
  Eye,
  Volume2,
  Smartphone,
  SlidersHorizontal,
  Crosshair,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ITEM_MAP } from '../data/equipment';
import { SPECIES_MAP } from '../data/species';
import { HudSnapshot } from '../engine/simulation';
import { MultiplayerPlayerState, SavedGameState } from '../types/game';

interface HUDProps {
  hud: HudSnapshot;
  gameState: SavedGameState;
  notification: { msg: string; tone: 'info' | 'success' | 'warn' } | null;
  remotePlayers?: MultiplayerPlayerState[];
  roomCode?: string | null;
  onSelectHotbar: (idx: number) => void;
  onResumePointerLock: () => void;
  onOpenPhone?: () => void;
  onOpenPause?: () => void;
  onTouchMove?: (strafe: number, forward: number, sprint: boolean) => void;
  onTouchLook?: (dx: number, dy: number) => void;
  onTouchPrimary?: () => void;
  onTouchAim?: (aiming: boolean) => void;
  onTouchReload?: () => void;
  onTouchCrouch?: () => void;
  onTouchJump?: () => void;
  onTouchTrack?: () => void;
  onTouchInteract?: () => void;
  onTouchZoom?: (delta: number) => void;
  onTouchLaunchClay?: () => void;
  onSummonBoat?: () => void;
  onSummonAtv?: () => void;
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
  remotePlayers = [],
  roomCode = null,
  onSelectHotbar,
  onResumePointerLock,
  onOpenPhone,
  onOpenPause,
  onTouchMove,
  onTouchLook,
  onTouchPrimary,
  onTouchAim,
  onTouchReload,
  onTouchCrouch,
  onTouchJump,
  onTouchTrack,
  onTouchInteract,
  onTouchZoom,
  onTouchLaunchClay,
  onSummonBoat,
  onSummonAtv,
}) => {
  const isMobile = Boolean(gameState.settings.mobileControls);
  const [stickOffset, setStickOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickRef = useRef<{ pointerId: number; cx: number; cy: number } | null>(null);
  const lookRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);

  const isScopeOverlay =
    hud.isScopeReady &&
    (hud.activeToolType === 'rifle' ||
      hud.activeToolType === 'binoculars' ||
      hud.activeToolType === 'camera');

  const isWeaponWithAmmo =
    hud.activeToolType === 'rifle' ||
    hud.activeToolType === 'shotgun' ||
    hud.activeToolType === 'bow';

  // Relative wind arrow angle relative to player heading
  const relWindDeg = (hud.weather.windDirectionDeg - hud.headingDeg + 360) % 360;
  const stickMaxR = isMobile ? 34 : 42;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none">
      {/* Mobile Right-Side Look Touch Surface (safely below top HUD & above right action buttons) */}
      {isMobile && (
        <div
          className="pointer-events-auto touch-none fixed right-0 top-24 bottom-44 w-[46vw] z-0"
          onPointerDown={(e) => {
            if (lookRef.current !== null) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            lookRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
          }}
          onPointerMove={(e) => {
            const cur = lookRef.current;
            if (!cur || cur.pointerId !== e.pointerId) return;
            const dx = e.clientX - cur.lastX;
            const dy = e.clientY - cur.lastY;
            cur.lastX = e.clientX;
            cur.lastY = e.clientY;
            onTouchLook?.(dx, dy);
          }}
          onPointerUp={(e) => {
            if (lookRef.current?.pointerId === e.pointerId) lookRef.current = null;
          }}
          onPointerCancel={(e) => {
            if (lookRef.current?.pointerId === e.pointerId) lookRef.current = null;
          }}
        />
      )}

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
              <line x1="0" y1="200" x2="96" y2="200" stroke="#080a09" strokeWidth="3.8" />
              <line x1="304" y1="200" x2="400" y2="200" stroke="#080a09" strokeWidth="3.8" />
              <line x1="200" y1="0" x2="200" y2="96" stroke="#080a09" strokeWidth="3.8" />
              <line x1="200" y1="304" x2="200" y2="400" stroke="#080a09" strokeWidth="3.8" />
              <line x1="96" y1="200" x2="304" y2="200" stroke="#0a0c0b" strokeWidth="1.25" />
              <line x1="200" y1="96" x2="200" y2="304" stroke="#0a0c0b" strokeWidth="1.25" />
            </svg>

            <div className="absolute top-5 left-1/2 -translate-x-1/2 bg-[#0a0f0c]/88 border border-white/10 px-3 py-0.5 text-[11px] font-mono-tabular text-stone-300 tracking-wide whitespace-nowrap">
              {hud.scopeName}
            </div>

            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 bg-[#0a0f0c]/90 border border-amber-500/30 px-3.5 py-1 text-xs font-mono-tabular text-amber-300 whitespace-nowrap">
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
            <svg viewBox="0 0 400 240" className="w-full h-full block">
              <line x1="168" y1="120" x2="192" y2="120" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
              <line x1="208" y1="120" x2="232" y2="120" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
              <line x1="200" y1="96" x2="200" y2="112" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
              <line x1="200" y1="128" x2="200" y2="156" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
              <circle cx="200" cy="120" r="1.8" fill="#fbbf24" />
            </svg>
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 bg-[#0a0f0c]/90 border border-white/15 px-3.5 py-1 text-xs font-mono-tabular text-amber-300 whitespace-nowrap">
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
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#0b100c]/90 border border-white/15 px-3.5 py-1 text-xs font-mono-tabular text-amber-300 whitespace-nowrap">
              RAW · {hud.aimZoom * 35}mm · {isMobile ? 'Tap Snap' : 'Left Click'} to Photograph
            </div>
          </div>
        </div>
      )}

      {/* Compound Bow Multi-Pin Aiming Sight */}
      {hud.isAiming && hud.activeToolType === 'bow' && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5">
          <div className="h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-black/80 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
          <div className="h-1.5 w-1.5 rounded-full bg-amber-400/90 ring-1 ring-black/75" />
          <div className="h-1.5 w-1.5 rounded-full bg-rose-400/85 ring-1 ring-black/75" />
        </div>
      )}

      {/* Subtle Center Crosshair when not using scope, shotgun iron sights, or bow sight */}
      {!isScopeOverlay &&
        !(hud.isAiming && (hud.activeToolType === 'shotgun' || hud.activeToolType === 'bow')) && (
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <div className="h-1.5 w-1.5 rounded-full bg-white/80 shadow-[0_0_4px_rgba(0,0,0,0.95)]" />
          </div>
        )}

      {/* Spotted Animal Readout */}
      {hud.spottedAnimalInfo && (
        <div className="absolute left-1/2 top-[22%] -translate-x-1/2 bg-[#101611]/92 border border-amber-500/40 px-3.5 py-1.5 text-center max-w-[85vw]">
          <div className="text-xs sm:text-sm font-semibold text-amber-300 truncate">
            {hud.spottedAnimalInfo.name} · {hud.spottedAnimalInfo.gender}
          </div>
          <div className="text-[11px] sm:text-xs font-mono-tabular text-stone-300 mt-0.5">
            {hud.spottedAnimalInfo.distanceM} m · Est. {hud.spottedAnimalInfo.weightEst} ·{' '}
            <span className="capitalize text-white">{hud.spottedAnimalInfo.alertState}</span>
          </div>
        </div>
      )}

      {/* Unified Non-Overlapping Top Bar (Responsive for Mobile Portrait & Desktop) */}
      <div className="fixed inset-x-2.5 sm:inset-x-5 top-2.5 sm:top-4 flex items-start justify-between gap-2">
        {/* Top-Left Compass, Wind, Region & Co-Op Status */}
        <div className="flex flex-col gap-1 bg-[#0e1410]/88 border border-white/10 px-2.5 sm:px-3.5 py-1.5 sm:py-2.5 min-w-0 max-w-[54vw] sm:max-w-none">
          <div className="flex items-center gap-1.5 sm:gap-2.5 text-[11px] sm:text-xs text-stone-200 min-w-0">
            <Compass className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-amber-400 shrink-0" />
            <span className="font-mono-tabular font-semibold text-white shrink-0">
              {cardinalLabel(hud.headingDeg)} {hud.headingDeg}°
            </span>
            <span className="text-stone-500 shrink-0">·</span>
            <span className="text-stone-300 truncate">{hud.regionName}</span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2.5 text-[10px] sm:text-xs text-stone-300 flex-wrap">
            <Wind
              className="h-3.5 w-3.5 text-sky-400 shrink-0 transition-transform"
              style={{ transform: `rotate(${relWindDeg}deg)` }}
            />
            <span className="font-mono-tabular">{hud.weather.windSpeedMs.toFixed(1)} m/s</span>
            <span className="text-stone-500">·</span>
            <span className="capitalize">{hud.weather.condition}</span>
            <span className="text-stone-500 hidden sm:inline">·</span>
            <span className="font-mono-tabular hidden sm:inline">{hud.weather.temperatureC}°C</span>
          </div>
          {(hud.scentMaskedTimer > 0 || hud.trackingActive || roomCode || hud.inTrainingRange) && (
            <div className="flex items-center gap-2 text-[10px] sm:text-[11px] text-amber-300 pt-0.5 flex-wrap">
              {hud.inTrainingRange && (
                <span className="text-sky-300 font-mono-tabular">
                  Range ∞{!isMobile ? ' · G Clay' : ''}
                  {hud.trainingStats && hud.trainingStats.clayStreak > 0
                    ? ` · Streak ${hud.trainingStats.clayStreak}`
                    : ''}
                </span>
              )}
              {hud.trackingActive && (
                <span className="flex items-center gap-1">
                  <Eye className="h-3 w-3" /> Track
                </span>
              )}
              {hud.scentMaskedTimer > 0 && <span>Scent {Math.ceil(hud.scentMaskedTimer)}s</span>}
              {roomCode && (
                <span className="text-emerald-300 font-mono-tabular">
                  Co-Op {roomCode} ({remotePlayers.length + 1})
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Time, Balance, Mobile Buttons & Compact Weapon Readout */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5">
            {isMobile && (
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenPhone}
                  className="p-2 bg-[#0e1410]/92 active:bg-amber-600/40 border border-white/15 text-amber-300 cursor-pointer"
                  title="Phone"
                >
                  <Smartphone className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onSummonBoat}
                  className="px-2 py-2 bg-[#0e1410]/92 active:bg-amber-600/40 border border-white/15 text-[10px] font-semibold text-sky-300 cursor-pointer"
                  title="Spawn Boat"
                >
                  BOAT
                </button>
                {hud.hasAtv && (
                  <button
                    type="button"
                    onClick={onSummonAtv}
                    className="px-2 py-2 bg-[#0e1410]/92 active:bg-amber-600/40 border border-white/15 text-[10px] font-semibold text-emerald-300 cursor-pointer"
                    title="Spawn ATV"
                  >
                    ATV
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenPause}
                  className="p-2 bg-[#0e1410]/92 active:bg-amber-600/40 border border-white/15 text-stone-200 cursor-pointer"
                  title="Settings & Pause"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>
              </div>
            )}
            <div className="flex items-center gap-2 sm:gap-3 bg-[#0e1410]/88 border border-white/10 px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs">
              <span className="font-mono-tabular text-stone-200 hidden sm:inline">
                Day {gameState.dayCount} · {formatClock(gameState.timeOfDayMinutes)}
              </span>
              <span className="font-mono-tabular text-stone-200 sm:hidden">
                {formatClock(gameState.timeOfDayMinutes)}
              </span>
              <span className="text-stone-500 hidden sm:inline">|</span>
              <span className="font-mono-tabular font-semibold text-amber-400">
                ${gameState.money.toLocaleString()}
              </span>
              <span className="text-stone-500 hidden sm:inline">|</span>
              <span className="font-mono-tabular text-stone-300 hidden sm:inline">Lvl {gameState.level}</span>
            </div>
          </div>

          {isMobile && (
            <div className="bg-[#0e1410]/88 border border-white/10 px-2.5 py-1 text-[10px] flex items-center gap-2 max-w-[44vw]">
              <span className="text-stone-200 font-medium truncate">{hud.activeItemName}</span>
              {isWeaponWithAmmo && (
                <span
                  className={`font-mono-tabular font-bold shrink-0 ${
                    hud.inTrainingRange ? 'text-sky-300' : 'text-amber-400'
                  }`}
                >
                  {hud.inTrainingRange ? '∞/∞' : `${hud.ammoInMag}/${hud.reserveAmmo}`}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Notification Toast */}
      {notification && (
        <div
          className={`absolute left-1/2 top-24 sm:top-16 -translate-x-1/2 px-3.5 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-medium border max-w-[88vw] text-center ${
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
        <div className="absolute left-1/2 bottom-40 sm:bottom-36 -translate-x-1/2 bg-[#0e1510]/94 border border-amber-500/45 px-3.5 py-2 text-[11px] sm:text-xs min-w-[240px] max-w-[88vw]">
          <div className="font-semibold text-amber-300">
            {SPECIES_MAP[hud.inspectedTrack.speciesId].name} · {hud.inspectedTrack.type.toUpperCase()}
          </div>
          <div className="text-stone-300 mt-1 flex items-center gap-2 font-mono-tabular flex-wrap">
            <span>Age: {hud.inspectedTrack.ageCategory}</span>
            <span>·</span>
            <span>{hud.inspectedTrack.gender}</span>
            <span>·</span>
            <span>
              {Math.round(((hud.inspectedTrack.headingRad * 180) / Math.PI + 360) % 360)}°
            </span>
          </div>
          {hud.inspectedTrack.bleedRate && (
            <div className="text-rose-400 font-medium mt-0.5">
              Bleed Rate: {hud.inspectedTrack.bleedRate}
            </div>
          )}
        </div>
      )}

      {/* Context Interaction Prompt (tappable on mobile) */}
      {hud.interactPrompt && (
        <button
          type="button"
          onClick={isMobile ? onTouchInteract : undefined}
          className={`${
            isMobile ? 'pointer-events-auto active:bg-amber-600/45 cursor-pointer' : 'pointer-events-none'
          } absolute left-1/2 ${
            isMobile ? 'bottom-44' : 'bottom-28'
          } -translate-x-1/2 bg-[#121913]/94 border border-amber-400/60 px-3.5 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-semibold tracking-wide text-amber-200 max-w-[78vw] truncate`}
        >
          {isMobile ? hud.interactPrompt.replace('[E]', 'Tap:') : hud.interactPrompt}
        </button>
      )}

      {/* Click-to-Aim Prompt when pointer unlocked during active play (desktop only) */}
      {!hud.pointerLocked && !isMobile && (
        <button
          onClick={onResumePointerLock}
          className="pointer-events-auto absolute left-1/2 top-28 -translate-x-1/2 bg-[#131b14]/90 hover:bg-[#1b271d] border border-amber-500/40 px-4 py-1.5 text-xs text-stone-200 transition-colors cursor-pointer"
        >
          Click viewport to lock mouse aim · ESC for menu
        </button>
      )}

      {/* Mobile Virtual Analog Thumbstick (Bottom-Left above hotbar) */}
      {isMobile && (
        <div
          className="pointer-events-auto touch-none fixed left-3 bottom-16 h-24 w-24 rounded-full border-2 border-white/25 bg-[#0d130f]/80 flex items-center justify-center"
          onPointerDown={(e) => {
            if (stickRef.current !== null) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const rect = e.currentTarget.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            stickRef.current = { pointerId: e.pointerId, cx, cy };
            const dx = e.clientX - cx;
            const dy = e.clientY - cy;
            const dist = Math.hypot(dx, dy);
            const scale = dist > stickMaxR ? stickMaxR / dist : 1;
            const sx = dx * scale;
            const sy = dy * scale;
            setStickOffset({ x: sx, y: sy });
            onTouchMove?.(sx / stickMaxR, -sy / stickMaxR, Math.min(1, dist / stickMaxR) > 0.8);
          }}
          onPointerMove={(e) => {
            const st = stickRef.current;
            if (!st || st.pointerId !== e.pointerId) return;
            const dx = e.clientX - st.cx;
            const dy = e.clientY - st.cy;
            const dist = Math.hypot(dx, dy);
            const scale = dist > stickMaxR ? stickMaxR / dist : 1;
            const sx = dx * scale;
            const sy = dy * scale;
            setStickOffset({ x: sx, y: sy });
            onTouchMove?.(sx / stickMaxR, -sy / stickMaxR, Math.min(1, dist / stickMaxR) > 0.8);
          }}
          onPointerUp={(e) => {
            if (stickRef.current?.pointerId === e.pointerId) {
              stickRef.current = null;
              setStickOffset({ x: 0, y: 0 });
              onTouchMove?.(0, 0, false);
            }
          }}
          onPointerCancel={(e) => {
            if (stickRef.current?.pointerId === e.pointerId) {
              stickRef.current = null;
              setStickOffset({ x: 0, y: 0 });
              onTouchMove?.(0, 0, false);
            }
          }}
        >
          <div
            className="h-9 w-9 rounded-full border border-amber-400/80 bg-amber-500/40 shadow-lg pointer-events-none"
            style={{ transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)` }}
          />
        </div>
      )}

      {/* Mobile Right Action Cluster */}
      {isMobile && (
        <div className="pointer-events-auto fixed right-3 bottom-16 flex flex-col items-end gap-1.5">
          {hud.isAiming &&
            (hud.activeToolType === 'rifle' ||
              hud.activeToolType === 'binoculars' ||
              hud.activeToolType === 'camera') && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onTouchZoom?.(-1)}
                  className="h-8 w-8 rounded-full bg-[#0e1410]/90 active:bg-amber-600/50 border border-white/20 text-stone-200 flex items-center justify-center cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onTouchZoom?.(1)}
                  className="h-8 w-8 rounded-full bg-[#0e1410]/90 active:bg-amber-600/50 border border-white/20 text-stone-200 flex items-center justify-center cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

          <div className="flex items-center gap-1">
            {hud.inTrainingRange && (
              <button
                type="button"
                onClick={onTouchLaunchClay}
                className="px-2 py-1.5 rounded-full border border-orange-400/70 bg-orange-600/80 active:bg-orange-500 text-[10px] font-semibold text-white cursor-pointer"
              >
                CLAY
              </button>
            )}
            <button
              type="button"
              onClick={onTouchTrack}
              className={`px-2 py-1.5 rounded-full border text-[10px] font-semibold cursor-pointer ${
                hud.trackingActive
                  ? 'bg-sky-600/85 border-sky-300 text-white'
                  : 'bg-[#0e1410]/90 border-white/15 text-stone-200'
              }`}
            >
              TRACK
            </button>
            <button
              type="button"
              onClick={onTouchCrouch}
              className={`px-2 py-1.5 rounded-full border text-[10px] font-semibold cursor-pointer ${
                hud.isCrouching
                  ? 'bg-amber-600/85 border-amber-300 text-white'
                  : 'bg-[#0e1410]/90 border-white/15 text-stone-200'
              }`}
            >
              CROUCH
            </button>
            <button
              type="button"
              onClick={onTouchJump}
              className="px-2 py-1.5 rounded-full border border-white/15 bg-[#0e1410]/90 active:bg-amber-600/45 text-[10px] font-semibold text-stone-200 cursor-pointer"
            >
              JUMP
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isWeaponWithAmmo && (
              <button
                type="button"
                onClick={onTouchReload}
                className="h-10 w-10 rounded-full bg-[#0e1410]/90 active:bg-amber-600/50 border border-white/20 text-stone-200 flex items-center justify-center cursor-pointer"
                title="Reload / Nock"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onTouchAim?.(!hud.isAiming)}
              className={`h-12 w-12 rounded-full border flex flex-col items-center justify-center text-[9px] font-bold cursor-pointer ${
                hud.isAiming
                  ? 'bg-amber-600/85 border-amber-300 text-white'
                  : 'bg-[#0e1410]/90 border-white/20 text-stone-200'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5 mb-0.5" />
              AIM
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onTouchPrimary?.();
              }}
              className="h-14 w-14 rounded-full bg-amber-600/95 active:bg-amber-500 border-2 border-amber-300 text-white text-[11px] font-bold shadow-lg flex items-center justify-center cursor-pointer"
            >
              {hud.activeToolType === 'camera'
                ? 'SNAP'
                : hud.activeToolType === 'caller'
                ? 'CALL'
                : hud.activeToolType === 'consumable'
                ? 'USE'
                : hud.activeToolType === 'bow'
                ? 'LOOSE'
                : 'FIRE'}
            </button>
          </div>
        </div>
      )}

      {/* Bottom-Center 5-Slot Hotbar */}
      <div className="pointer-events-auto absolute bottom-2 sm:bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-[96vw]">
        <div className="flex items-center gap-1 sm:gap-1.5 bg-[#0e1410]/90 border border-white/10 p-1 sm:p-1.5 overflow-x-auto max-w-full">
          {gameState.hotbar.map((itemId, idx) => {
            const item = itemId ? ITEM_MAP[itemId] : null;
            const active = gameState.activeHotbarIndex === idx;
            return (
              <button
                key={idx}
                onClick={() => onSelectHotbar(idx)}
                className={`relative flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1 sm:py-2 text-[11px] sm:text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-600/25 border border-amber-500/70 text-amber-200'
                    : 'bg-[#161e17] border border-white/5 text-stone-400 hover:text-stone-200'
                }`}
              >
                <span className="font-mono-tabular text-[10px] sm:text-[11px] text-stone-400">{idx + 1}</span>
                <span className="max-w-[64px] sm:max-w-[110px] truncate font-medium">
                  {item ? item.name.replace('Silverpine 8x42 ', '').replace('Tikka T3x ', 'T3x ') : 'Empty'}
                </span>
              </button>
            );
          })}
        </div>
        {hud.activeVehicle && (
          <div className="mb-1 flex items-center gap-3 bg-[#0e1410]/92 border border-amber-400/50 px-3.5 py-1 text-xs font-mono-tabular text-amber-200">
            <span className="font-semibold text-white">{hud.activeVehicle.label}</span>
            <span>{hud.activeVehicle.speedKmh} km/h</span>
            <span className="text-stone-400">
              {hud.activeVehicle.kind === 'atv' ? 'W/S Throttle · Space Brake · E Exit' : 'W/S Sail · RMB Aim · E Exit'}
            </span>
          </div>
        )}
        {!isMobile && (
          <div className="text-[11px] text-stone-400 bg-[#0d120e]/80 px-3 py-0.5 border border-white/5">
            WASD Move · Shift Sprint · C Crouch · RMB Aim · TAB Track · H Phone · I Inventory · B Boat{hud.hasAtv ? ' · V ATV' : ''}
          </div>
        )}
      </div>

      {/* Bottom-Right Minimal Weapon, Ammo & Stamina (Desktop) */}
      {!isMobile && (
        <div className="absolute right-5 bottom-4 bg-[#0e1410]/88 border border-white/10 px-4 py-3 min-w-[220px]">
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-semibold text-stone-100 truncate max-w-[155px]">
              {hud.activeItemName}
            </span>
            <span className="text-[11px] text-stone-400">
              {hud.isCrouching ? 'Crouch' : hud.isSprinting ? 'Sprint' : 'Stand'}
            </span>
          </div>

          {isWeaponWithAmmo && (
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-[11px] text-stone-400 truncate max-w-[130px]">{hud.ammoName}</span>
              {hud.inTrainingRange ? (
                <span className="font-mono-tabular text-lg font-bold text-sky-300">
                  ∞ <span className="text-xs font-normal text-sky-400/80">/ ∞ Range</span>
                </span>
              ) : (
                <span className="font-mono-tabular text-lg font-bold text-amber-400">
                  {hud.ammoInMag} <span className="text-xs font-normal text-stone-400">/ {hud.reserveAmmo}</span>
                </span>
              )}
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
      )}
    </div>
  );
};
