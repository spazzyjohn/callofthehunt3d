import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapIcon,
  Target,
  CloudSun,
  BookOpen,
  Backpack,
  BarChart3,
  X,
  Wind,
  CheckCircle2,
  Settings as SettingsIcon,
  Navigation,
  MapPin,
  ZoomIn,
  ZoomOut,
  Crosshair,
  Home,
  Shirt,
} from 'lucide-react';
import { ITEM_MAP } from '../data/equipment';
import { OUTPOST_LOCATIONS, WORLD_REGIONS } from '../data/missions';
import { SPECIES_GUIDE_NOTES, SPECIES_LIST, SPECIES_MAP } from '../data/species';
import { AVATAR_HEAD_SHAPES, AVATAR_SKIN_TONES } from '../engine/avatar';
import { PLAYABLE_RADIUS } from '../engine/terrain';
import { AvatarHeadShape, GraphicsSettings, MultiplayerPlayerState, SavedGameState, WeatherCondition, WeatherState } from '../types/game';
import { AvatarPreview3D } from './AvatarPreview3D';

interface SmartphoneModalProps {
  gameState: SavedGameState;
  weather: WeatherState;
  playerPos: { x: number; z: number; yaw: number };
  activeAnimals: { id: string; speciesId: string; x: number; z: number }[];
  remotePlayers?: MultiplayerPlayerState[];
  roomCode?: string | null;
  onClose: () => void;
  onReturnToMainMenu?: () => void;
  onSetActiveMission: (missionId: string) => void;
  onOpenFullInventory: () => void;
  onChangeWeather: (cond: WeatherCondition) => void;
  onSetTimeOfDay: (minutes: number) => void;
  onUpdateSettings: (next: GraphicsSettings) => void;
  onFastTravel: (outpostId: string) => void;
  onEquipHat: (hatId: string | undefined) => void;
  onEquipJacket: (jacketId: string | undefined) => void;
  onEquipTrousers: (trousersId: string | undefined) => void;
  onEquipBoots: (bootsId: string | undefined) => void;
  onEquipGloves: (glovesId: string | undefined) => void;
  onEquipBackpack: (backpackId: string | undefined) => void;
  onSetHeadShape: (shape: AvatarHeadShape) => void;
  onSetSkinTone: (hex: string) => void;
}

type PhoneApp = 'home' | 'missions' | 'map' | 'weather' | 'journal' | 'inventory' | 'stats' | 'settings' | 'avatar';

export const SmartphoneModal: React.FC<SmartphoneModalProps> = ({
  gameState,
  weather,
  playerPos,
  activeAnimals,
  remotePlayers = [],
  roomCode = null,
  onClose,
  onReturnToMainMenu,
  onSetActiveMission,
  onOpenFullInventory,
  onChangeWeather,
  onSetTimeOfDay,
  onUpdateSettings,
  onFastTravel,
  onEquipHat,
  onEquipJacket,
  onEquipTrousers,
  onEquipBoots,
  onEquipGloves,
  onEquipBackpack,
  onSetHeadShape,
  onSetSkinTone,
}) => {
  const [app, setApp] = useState<PhoneApp>('missions');
  const [wardrobeTab, setWardrobeTab] = useState<'look' | 'hat' | 'jacket' | 'trousers' | 'boots' | 'gloves' | 'backpack'>('look');
  const [journalTab, setJournalTab] = useState<'species' | 'harvests' | 'sightings'>('species');
  const [rarityFilter, setRarityFilter] = useState<'All' | 'Common' | 'Uncommon' | 'Rare'>('All');
  const [mapZoom, setMapZoom] = useState(1.25);
  const [mapPan, setMapPan] = useState<{ x: number; y: number }>({ x: 160, y: 160 });
  const [isDraggingMap, setIsDraggingMap] = useState(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const dragMovedRef = useRef(false);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || app !== 'map') return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      setMapZoom((prevZoom) => {
        const nextZ = Math.max(1, Math.min(4, Number((prevZoom + delta).toFixed(2))));
        const half = 160 / nextZ;
        setMapPan((prevPan) => ({
          x: Math.max(half, Math.min(320 - half, prevPan.x)),
          y: Math.max(half, Math.min(320 - half, prevPan.y)),
        }));
        return nextZ;
      });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [app]);

  const formatTime = (mins: number) => {
    const m = Math.floor(mins) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };

  // Map coords helper (-PLAYABLE_RADIUS..PLAYABLE_RADIUS -> 0..320 SVG)
  const mapSpan = PLAYABLE_RADIUS * 2;
  const toSvg = (wx: number, wz: number): [number, number] => [
    ((wx + PLAYABLE_RADIUS) / mapSpan) * 320,
    ((wz + PLAYABLE_RADIUS) / mapSpan) * 320,
  ];
  const [px, pz] = toSvg(playerPos.x, playerPos.z);

  const vbSize = 320 / mapZoom;
  const halfVb = vbSize / 2;
  const clampedCx = Math.max(halfVb, Math.min(320 - halfVb, mapPan.x));
  const clampedCy = Math.max(halfVb, Math.min(320 - halfVb, mapPan.y));
  const vbX = clampedCx - halfVb;
  const vbY = clampedCy - halfVb;
  const invMarkerScale = 1 / Math.pow(mapZoom, 0.55);

  const clampPanForZoom = (x: number, y: number, zoom: number) => {
    const half = 160 / zoom;
    return {
      x: Math.max(half, Math.min(320 - half, x)),
      y: Math.max(half, Math.min(320 - half, y)),
    };
  };

  const adjustZoom = (nextZoom: number) => {
    const z = Math.max(1, Math.min(4, Number(nextZoom.toFixed(2))));
    setMapZoom(z);
    setMapPan((prev) => clampPanForZoom(prev.x, prev.y, z));
  };

  const riverPathD = Array.from({ length: 30 }, (_, i) => {
    const wx = -880 + (i / 29) * 1660;
    const wz = 128 + Math.sin(wx * 0.014) * 38 + Math.cos(wx * 0.007) * 22;
    const [sx, sz] = toSvg(wx, wz);
    return `${i === 0 ? 'M' : 'L'} ${sx.toFixed(1)} ${sz.toFixed(1)}`;
  }).join(' ');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center sm:justify-end p-2 sm:pr-6 md:pr-14 pointer-events-none">
      {/* Rugged Outdoor Smartphone Chassis */}
      <div className="w-[390px] max-w-[96vw] h-[640px] max-h-[92dvh] bg-[#121614] border-4 border-[#272f29] rounded-[26px] sm:rounded-[30px] shadow-2xl flex flex-col overflow-hidden pointer-events-auto">
        {/* Top Phone Bezel / Status Bar */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-2.5 bg-[#0b0e0c] border-b border-white/10 text-xs gap-2">
          <span className="font-mono-tabular font-semibold text-stone-200">
            {formatTime(gameState.timeOfDayMinutes)}
          </span>
          <span className="text-[11px] font-medium text-amber-400 truncate">
            {roomCode ? `Co-Op · ${roomCode}` : 'Silverpine OS'}
          </span>
          <div className="flex items-center gap-1.5">
            {onReturnToMainMenu && (
              <button
                type="button"
                onClick={onReturnToMainMenu}
                className="px-2 py-1 rounded bg-[#18211b] hover:bg-amber-600/30 border border-white/15 text-[10px] font-semibold text-amber-300 flex items-center gap-1 cursor-pointer"
                title="Return to Main Menu & Multiplayer Lobby"
              >
                <Home className="h-3 w-3" />
                <span>Menu</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1 text-stone-400 hover:text-white transition-colors cursor-pointer"
              title="Close Phone (H)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* App Navigation Strip */}
        <div className="grid grid-cols-8 bg-[#161c18] border-b border-white/10 px-1 py-1.5 gap-0.5">
          {[
            { id: 'missions' as const, icon: Target, label: 'Tasks' },
            { id: 'map' as const, icon: MapIcon, label: 'Map' },
            { id: 'weather' as const, icon: CloudSun, label: 'Weather' },
            { id: 'journal' as const, icon: BookOpen, label: 'Journal' },
            { id: 'inventory' as const, icon: Backpack, label: 'Gear' },
            { id: 'stats' as const, icon: BarChart3, label: 'Stats' },
            { id: 'settings' as const, icon: SettingsIcon, label: 'Setup' },
            { id: 'avatar' as const, icon: Shirt, label: 'Avatar' },
          ].map((item) => {
            const Icon = item.icon;
            const active = app === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setApp(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] transition-colors cursor-pointer ${
                  active ? 'bg-amber-600/25 text-amber-300' : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5 mb-0.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* App Viewport */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#121814]">
          {/* 1. MISSIONS APP */}
          {app === 'missions' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg tracking-wide text-white">Active Contracts</h3>
                <span className="text-xs font-mono-tabular text-amber-400">
                  {gameState.missions.filter((m) => m.completed).length}/{gameState.missions.length} Done
                </span>
              </div>
              {gameState.missions.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 border rounded-lg ${
                    m.completed
                      ? 'bg-emerald-950/25 border-emerald-700/35'
                      : m.active
                      ? 'bg-[#1a241d] border-amber-500/50'
                      : 'bg-[#151c17] border-white/10'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-stone-400">
                        {m.category} · {m.giver}
                      </div>
                      <div className="text-sm font-semibold text-white mt-0.5">{m.title}</div>
                    </div>
                    {m.completed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : (
                      !m.active && (
                        <button
                          onClick={() => onSetActiveMission(m.id)}
                          className="px-2 py-1 text-[11px] bg-amber-600/20 hover:bg-amber-600/40 text-amber-300 border border-amber-500/40 rounded cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Track
                        </button>
                      )
                    )}
                  </div>
                  <p className="text-xs text-stone-300 mt-1.5 leading-relaxed">{m.description}</p>
                  <div className="mt-2.5 space-y-1.5">
                    {m.objectives.map((obj) => (
                      <div key={obj.id} className="text-xs flex items-center justify-between gap-2">
                        <span
                          className={
                            obj.currentCount >= obj.requiredCount
                              ? 'text-emerald-300 line-through'
                              : 'text-stone-200'
                          }
                        >
                          {obj.description}
                        </span>
                        <span className="font-mono-tabular text-amber-300 shrink-0">
                          {Math.min(obj.currentCount, obj.requiredCount)}/{obj.requiredCount}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-stone-400 font-mono-tabular">
                    <span>Reward: ${m.rewardCash}</span>
                    <span>+{m.rewardXp} XP</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 2. TOPOGRAPHIC MAP & QUICK TRAVEL APP */}
          {app === 'map' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg tracking-wide text-white">Silverpine Reserve</h3>
                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-mono-tabular text-stone-400 mr-1">
                    {Math.round(playerPos.x)}, {Math.round(playerPos.z)}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustZoom(mapZoom - 0.35)}
                    className="p-1 rounded bg-[#18211b] border border-white/10 text-stone-300 hover:text-white cursor-pointer"
                    title="Zoom Out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustZoom(mapZoom + 0.35)}
                    className="p-1 rounded bg-[#18211b] border border-white/10 text-stone-300 hover:text-white cursor-pointer"
                    title="Zoom In"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapPan(clampPanForZoom(px, pz, mapZoom))}
                    className="p-1 rounded bg-[#18211b] border border-white/10 text-amber-300 hover:text-amber-200 cursor-pointer"
                    title="Center on Player"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div
                ref={mapContainerRef}
                className={`relative border border-white/15 bg-[#1b291e] rounded-lg overflow-hidden touch-none select-none ${
                  isDraggingMap ? 'cursor-grabbing' : 'cursor-grab'
                }`}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  dragStartRef.current = {
                    clientX: e.clientX,
                    clientY: e.clientY,
                    panX: clampedCx,
                    panY: clampedCy,
                  };
                  dragMovedRef.current = false;
                  setIsDraggingMap(true);
                }}
                onPointerMove={(e) => {
                  const start = dragStartRef.current;
                  if (!start) return;
                  const dxPx = e.clientX - start.clientX;
                  const dyPx = e.clientY - start.clientY;
                  if (Math.hypot(dxPx, dyPx) > 4) {
                    dragMovedRef.current = true;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  const unitsPerPx = vbSize / Math.max(1, rect.width);
                  setMapPan(
                    clampPanForZoom(
                      start.panX - dxPx * unitsPerPx,
                      start.panY - dyPx * unitsPerPx,
                      mapZoom
                    )
                  );
                }}
                onPointerUp={() => {
                  dragStartRef.current = null;
                  setIsDraggingMap(false);
                }}
                onPointerCancel={() => {
                  dragStartRef.current = null;
                  setIsDraggingMap(false);
                }}
              >
                <svg
                  viewBox={`${vbX.toFixed(2)} ${vbY.toFixed(2)} ${vbSize.toFixed(2)} ${vbSize.toFixed(2)}`}
                  className="w-full h-auto block"
                >
                  {/* Topo background */}
                  <rect width="320" height="320" fill="#1b291e" />
                  {/* Expanded Frontier Biomes (scaled dynamically to mapSpan) */}
                  <circle cx={toSvg(585, 25)[0]} cy={toSvg(585, 25)[1]} r={(260 / mapSpan) * 320} fill="#3a3922" />
                  <circle cx={toSvg(-535, 520)[0]} cy={toSvg(-535, 520)[1]} r={(250 / mapSpan) * 320} fill="#462b22" />
                  <circle cx={toSvg(-640, -480)[0]} cy={toSvg(-640, -480)[1]} r={(260 / mapSpan) * 320} fill="#182b23" />
                  <circle cx={toSvg(495, -485)[0]} cy={toSvg(495, -485)[1]} r={(235 / mapSpan) * 320} fill="#233722" />
                  {/* Golden Savanna & Watering Hole Oasis */}
                  <circle cx={toSvg(1060, -140)[0]} cy={toSvg(1060, -140)[1]} r={(340 / mapSpan) * 320} fill="#8f7242" opacity="0.88" />
                  <ellipse cx={toSvg(1130, -180)[0]} cy={toSvg(1130, -180)[1]} rx={(52 / mapSpan) * 320} ry={(40 / mapSpan) * 320} fill="#1f5866" />
                  {/* High Alps Glaciated Peaks & Glacial Tarn */}
                  <circle cx={toSvg(-760, -1040)[0]} cy={toSvg(-760, -1040)[1]} r={(330 / mapSpan) * 320} fill="#556066" />
                  <circle cx={toSvg(-760, -1040)[0]} cy={toSvg(-760, -1040)[1]} r={(185 / mapSpan) * 320} fill="#dce5ec" opacity="0.82" />
                  <ellipse cx={toSvg(-705, -965)[0]} cy={toSvg(-705, -965)[1]} rx={(44 / mapSpan) * 320} ry={(36 / mapSpan) * 320} fill="#236073" />
                  {/* Everglades Bayou / Swamp & Braided Channels */}
                  <circle cx={toSvg(-320, 1060)[0]} cy={toSvg(-320, 1060)[1]} r={(340 / mapSpan) * 320} fill="#243b2a" />
                  <ellipse cx={toSvg(-320, 1060)[0]} cy={toSvg(-320, 1060)[1]} rx={(92 / mapSpan) * 320} ry={(56 / mapSpan) * 320} fill="#1e4a52" opacity="0.9" />
                  <ellipse cx={toSvg(-240, 995)[0]} cy={toSvg(-240, 995)[1]} rx={(62 / mapSpan) * 320} ry={(42 / mapSpan) * 320} fill="#1e4a52" opacity="0.85" />
                  <ellipse cx={toSvg(-410, 1110)[0]} cy={toSvg(-410, 1110)[1]} rx={(70 / mapSpan) * 320} ry={(46 / mapSpan) * 320} fill="#1e4a52" opacity="0.85" />
                  {/* Frostpeak Heights (NW Snow Ridge) */}
                  <circle cx={toSvg(-275, -275)[0]} cy={toSvg(-275, -275)[1]} r={(165 / mapSpan) * 320} fill="#2e393a" />
                  <circle cx={toSvg(-275, -275)[0]} cy={toSvg(-275, -275)[1]} r={(92 / mapSpan) * 320} fill="#637074" />
                  {/* Cragstone Ridge elevation */}
                  <circle cx={toSvg(215, 215)[0]} cy={toSvg(215, 215)[1]} r={(182 / mapSpan) * 320} fill="#2c352d" />
                  <circle cx={toSvg(215, 215)[0]} cy={toSvg(215, 215)[1]} r={(104 / mapSpan) * 320} fill="#414a42" />
                  {/* Whispering Pines */}
                  <circle cx={toSvg(-195, -125)[0]} cy={toSvg(-195, -125)[1]} r={(156 / mapSpan) * 320} fill="#152418" />
                  {/* Ashwood Marsh */}
                  <circle cx={toSvg(25, -315)[0]} cy={toSvg(25, -315)[1]} r={(130 / mapSpan) * 320} fill="#213834" />
                  {/* Heron Lake, Prairie Tarn, Pinecrest Bay & Training Island */}
                  <ellipse cx={toSvg(175, -145)[0]} cy={toSvg(175, -145)[1]} rx={(115 / mapSpan) * 320} ry={(90 / mapSpan) * 320} fill="#1d495c" />
                  <ellipse cx={toSvg(610, -140)[0]} cy={toSvg(610, -140)[1]} rx={(78 / mapSpan) * 320} ry={(58 / mapSpan) * 320} fill="#1d495c" />
                  <ellipse cx={toSvg(590, 700)[0]} cy={toSvg(590, 700)[1]} rx={(245 / mapSpan) * 320} ry={(285 / mapSpan) * 320} fill="#194256" />
                  <rect
                    x={toSvg(528, 548)[0]}
                    y={toSvg(528, 548)[1]}
                    width={((652 - 528) / mapSpan) * 320}
                    height={((842 - 548) / mapSpan) * 320}
                    rx="5"
                    fill="#2b4229"
                    stroke="#9c8a66"
                    strokeWidth="1"
                  />
                  <circle cx={toSvg(-58, -58)[0]} cy={toSvg(-58, -58)[1]} r={(32 / mapSpan) * 320} fill="#22546a" />
                  <circle cx={toSvg(58, 52)[0]} cy={toSvg(58, 52)[1]} r={(32 / mapSpan) * 320} fill="#22546a" />
                  <ellipse cx={toSvg(-48, 44)[0]} cy={toSvg(-48, 44)[1]} rx={(21 / mapSpan) * 320} ry={(20 / mapSpan) * 320} fill="#22546a" />
                  <ellipse cx={toSvg(-132, -22)[0]} cy={toSvg(-132, -22)[1]} rx={(24 / mapSpan) * 320} ry={(20 / mapSpan) * 320} fill="#22546a" />
                  <ellipse cx={toSvg(995, -52)[0]} cy={toSvg(995, -52)[1]} rx={(25 / mapSpan) * 320} ry={(23 / mapSpan) * 320} fill="#1f5866" />
                  {/* Mossbrook River */}
                  <path d={riverPathD} stroke="#23576d" strokeWidth="3.6" fill="none" />

                  {/* Regions */}
                  {WORLD_REGIONS.map((reg) => {
                    const [rx, rz] = toSvg(reg.centerX, reg.centerZ);
                    const disc = gameState.discoveredRegions.includes(reg.id);
                    return (
                      <g key={reg.id}>
                        <circle
                          cx={rx}
                          cy={rz}
                          r={(reg.radius / mapSpan) * 320}
                          fill="none"
                          stroke={disc ? 'rgba(245,158,11,0.35)' : 'rgba(255,255,255,0.12)'}
                          strokeWidth={1 * invMarkerScale}
                          strokeDasharray={`${3 * invMarkerScale} ${3 * invMarkerScale}`}
                        />
                        <text
                          x={rx}
                          y={rz - 6 * invMarkerScale}
                          textAnchor="middle"
                          fontSize={7.8 * invMarkerScale}
                          fill={disc ? '#f3e8d2' : '#7a877d'}
                          fontWeight="600"
                        >
                          {reg.name}
                        </text>
                      </g>
                    );
                  })}

                  {/* Quick Travel Outpost Markers (clickable when not dragging) */}
                  {OUTPOST_LOCATIONS.map((op) => {
                    const [ox, oz] = toSvg(op.x, op.z);
                    const size = 9 * invMarkerScale;
                    return (
                      <g
                        key={op.id}
                        className="cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!dragMovedRef.current) onFastTravel(op.id);
                        }}
                      >
                        <title>Quick Travel: {op.name}</title>
                        <rect
                          x={ox - size / 2}
                          y={oz - size / 2}
                          width={size}
                          height={size}
                          rx={1.5 * invMarkerScale}
                          fill={op.id === 'outpost_lodge' ? '#f59e0b' : op.id === 'outpost_training' ? '#38bdf8' : '#10b981'}
                          stroke="#0b0e0c"
                          strokeWidth={1.2 * invMarkerScale}
                        />
                      </g>
                    );
                  })}

                  {/* Logged Sightings */}
                  {gameState.sightings.slice(-16).map((s) => {
                    const [sx, sz] = toSvg(s.x, s.z);
                    return <circle key={s.id} cx={sx} cy={sz} r={2.3 * invMarkerScale} fill="#38bdf8" />;
                  })}

                  {/* Remote Co-Op Teammates */}
                  {remotePlayers.map((rp) => {
                    const [rx, rz] = toSvg(rp.x, rp.z);
                    return (
                      <g
                        key={rp.id}
                        transform={`translate(${rx}, ${rz}) scale(${invMarkerScale})`}
                      >
                        <g transform={`rotate(${(-rp.yaw * 180) / Math.PI})`}>
                          <polygon
                            points="0,-6.5 4.5,4.5 0,2 -4.5,4.5"
                            fill={rp.color || '#38bdf8'}
                            stroke="#ffffff"
                            strokeWidth="1"
                          />
                        </g>
                        <text
                          y={-9}
                          textAnchor="middle"
                          fontSize="6.8"
                          fill="#f8fafc"
                          fontWeight="700"
                        >
                          {rp.name.slice(0, 10)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Player Position & Heading */}
                  <g
                    transform={`translate(${px}, ${pz}) rotate(${(-playerPos.yaw * 180) / Math.PI}) scale(${invMarkerScale})`}
                  >
                    <polygon points="0,-7 5,5 0,2 -5,5" fill="#ef4444" stroke="#ffffff" strokeWidth="1" />
                  </g>
                </svg>
                <div className="absolute bottom-1.5 right-2 px-1.5 py-0.5 rounded bg-black/55 text-[10px] font-mono-tabular text-stone-200 pointer-events-none">
                  {mapZoom.toFixed(1)}x
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-stone-400">
                <span>Drag to pan · Wheel to zoom · Squares travel</span>
                <span className="font-mono-tabular">{activeAnimals.length} Wildlife</span>
              </div>

              {/* Quick Travel Outposts List */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-stone-400">
                  <Navigation className="h-3 w-3 text-emerald-400" />
                  <span>Quick Travel Outposts (All Have Shop &amp; Rest)</span>
                </div>
                {OUTPOST_LOCATIONS.map((op) => (
                  <div
                    key={op.id}
                    className="p-2.5 bg-[#161e18] border border-white/10 rounded-lg flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                        <MapPin className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate">{op.name}</span>
                      </div>
                      <div className="text-[11px] text-stone-400 mt-0.5 leading-snug">{op.description}</div>
                    </div>
                    <button
                      onClick={() => onFastTravel(op.id)}
                      className="px-2.5 py-1.5 text-[11px] font-medium bg-emerald-700/35 hover:bg-emerald-600/50 text-emerald-200 border border-emerald-500/40 rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Travel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. WEATHER APP */}
          {app === 'weather' && (
            <div className="space-y-3">
              <h3 className="font-display text-lg tracking-wide text-white">Field Meteorology</h3>
              <div className="p-4 bg-[#19231c] border border-white/10 rounded-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-bold font-mono-tabular text-white">
                      {weather.temperatureC}°C
                    </div>
                    <div className="text-xs capitalize text-amber-300 mt-0.5">{weather.condition}</div>
                  </div>
                  <div className="text-right text-xs text-stone-300 space-y-1 font-mono-tabular">
                    <div>Humidity: {weather.humidityPct}%</div>
                    <div>Visibility: {weather.visibilityM} m</div>
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-sky-300">
                    <Wind className="h-4 w-4" />
                    <span>Wind {weather.windSpeedMs.toFixed(1)} m/s</span>
                  </div>
                  <span className="font-mono-tabular text-stone-300">
                    Blowing {Math.round(weather.windDirectionDeg)}°
                  </span>
                </div>

                {/* Time of Light Selector right beneath Temperature */}
                <div className="mt-4 pt-3 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-stone-300">
                    <span>Time of Light</span>
                    <span className="font-mono-tabular text-amber-300">
                      {String(Math.floor(gameState.timeOfDayMinutes / 60) % 24).padStart(2, '0')}:
                      {String(Math.floor(gameState.timeOfDayMinutes % 60)).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {[
                      { label: 'Dawn', mins: 375 },
                      { label: 'Morn', mins: 540 },
                      { label: 'Noon', mins: 750 },
                      { label: 'Dusk', mins: 1125 },
                      { label: 'Night', mins: 60 },
                    ].map((preset) => {
                      const active = Math.abs((gameState.timeOfDayMinutes % 1440) - preset.mins) < 75;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => onSetTimeOfDay(preset.mins)}
                          className={`py-1.5 text-[10px] rounded border cursor-pointer transition-colors ${
                            active
                              ? 'bg-amber-500/30 border-amber-400 text-amber-200 font-semibold'
                              : 'bg-[#121914] border-white/10 text-stone-300 hover:text-white'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-[#151c17] border border-white/10 rounded-lg text-xs text-stone-300 leading-relaxed">
                <div className="font-semibold text-white mb-1">Hunting Advisory</div>
                {weather.condition === 'fog' || weather.condition === 'storm'
                  ? 'Low visibility masks your silhouette—ideal for stalking close with a shotgun or bow-range shots, though scent carries fast in high winds.'
                  : 'Clear conditions maximize long-range glassing across Heron Lake and Cragstone Ridge. Stay upwind of feeding herds.'}
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-stone-400">Simulate Weather Front</div>
                <div className="grid grid-cols-5 gap-1">
                  {(['clear', 'cloudy', 'fog', 'rain', 'storm'] as WeatherCondition[]).map((c) => (
                    <button
                      key={c}
                      onClick={() => onChangeWeather(c)}
                      className={`py-1.5 text-[11px] capitalize rounded border cursor-pointer ${
                        weather.condition === c
                          ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                          : 'bg-[#171f19] border-white/10 text-stone-300 hover:text-white'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 4. HUNTING JOURNAL APP */}
          {app === 'journal' && (
            <div className="space-y-3">
              <div className="flex gap-1 bg-[#171e19] p-1 rounded-lg">
                {(['species', 'harvests', 'sightings'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setJournalTab(t)}
                    className={`flex-1 py-1.5 text-xs capitalize rounded cursor-pointer ${
                      journalTab === t ? 'bg-amber-600/30 text-amber-200 font-medium' : 'text-stone-400'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {journalTab === 'species' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-4 gap-1 bg-[#161d18] p-1 rounded border border-white/10">
                    {(['All', 'Common', 'Uncommon', 'Rare'] as const).map((rf) => (
                      <button
                        key={rf}
                        onClick={() => setRarityFilter(rf)}
                        className={`py-1 text-[11px] rounded cursor-pointer transition-colors ${
                          rarityFilter === rf
                            ? 'bg-amber-600/35 text-amber-200 font-semibold'
                            : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {rf}
                      </button>
                    ))}
                  </div>
                  {SPECIES_LIST.filter(
                    (s) => rarityFilter === 'All' || SPECIES_GUIDE_NOTES[s.id].rarity === rarityFilter
                  ).map((s) => {
                    const discovered = gameState.stats.speciesDiscovered.includes(s.id);
                    const note = SPECIES_GUIDE_NOTES[s.id];
                    const rarityColor =
                      note.rarity === 'Rare'
                        ? 'text-amber-300 border-amber-500/40 bg-amber-950/35'
                        : note.rarity === 'Uncommon'
                        ? 'text-sky-300 border-sky-500/35 bg-sky-950/30'
                        : 'text-emerald-300 border-emerald-500/30 bg-emerald-950/25';
                    return (
                      <div key={s.id} className="p-2.5 bg-[#171f19] border border-white/10 rounded-lg space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-white truncate">{s.name}</span>
                            <span className={`px-1.5 py-0.5 text-[10px] border rounded ${rarityColor}`}>
                              {note.rarity}
                            </span>
                          </div>
                          <span className={`shrink-0 text-[11px] ${discovered ? 'text-emerald-400 font-medium' : 'text-stone-500'}`}>
                            {discovered ? 'Harvested' : `Class ${s.classLevel}`}
                          </span>
                        </div>
                        <div className="text-[11px] text-amber-200/90 leading-snug">
                          <span className="text-stone-400">Where: </span>
                          {note.specialLocation}
                        </div>
                        <div className="text-[11px] text-stone-300 leading-snug">
                          <span className="text-stone-400">Tip: </span>
                          {note.tip}
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-stone-400 font-mono-tabular pt-0.5 border-t border-white/5">
                          <span>Peak: {String(s.peakActivityHours[0]).padStart(2, '0')}:00–{String(s.peakActivityHours[1]).padStart(2, '0')}:00</span>
                          <span>{s.weightKgRange[0]}–{s.weightKgRange[1]} kg</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {journalTab === 'harvests' && (
                <div className="space-y-2">
                  {gameState.harvestHistory.length === 0 ? (
                    <div className="text-xs text-stone-400 py-8 text-center">No harvests recorded yet.</div>
                  ) : (
                    gameState.harvestHistory.slice(0, 20).map((h) => (
                      <div key={h.id} className="p-2.5 bg-[#171f19] border border-white/10 rounded-lg text-xs">
                        <div className="flex items-center justify-between font-semibold text-white">
                          <span>
                            {h.speciesName} ({h.gender})
                          </span>
                          <span className="text-amber-400 font-mono-tabular">
                            {h.trophyMedal} · {h.trophyScore}
                          </span>
                        </div>
                        <div className="text-stone-400 mt-0.5">
                          {h.weightKg} kg · {h.furName} · {h.regionName}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {journalTab === 'sightings' && (
                <div className="space-y-2">
                  {gameState.sightings.length === 0 ? (
                    <div className="text-xs text-stone-400 py-8 text-center">
                      Spot animals with Binoculars or Camera to log sightings.
                    </div>
                  ) : (
                    gameState.sightings
                      .slice()
                      .reverse()
                      .slice(0, 20)
                      .map((s) => (
                        <div key={s.id} className="p-2.5 bg-[#171f19] border border-white/10 rounded-lg text-xs flex justify-between">
                          <span className="text-white font-medium">{SPECIES_MAP[s.speciesId].name}</span>
                          <span className="text-stone-400 font-mono-tabular">
                            {s.regionName} · {s.timestamp}
                          </span>
                        </div>
                      ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. INVENTORY QUICK APP */}
          {app === 'inventory' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg tracking-wide text-white">Carried Gear</h3>
                <button
                  onClick={onOpenFullInventory}
                  className="px-3 py-1 text-xs bg-amber-600 text-white rounded hover:bg-amber-500 cursor-pointer"
                >
                  Customize Hotbar
                </button>
              </div>
              <div className="space-y-1.5">
                {gameState.inventory.map((entry) => {
                  const item = ITEM_MAP[entry.itemId];
                  if (!item) return null;
                  return (
                    <div
                      key={entry.itemId}
                      className="p-2.5 bg-[#171f19] border border-white/10 rounded-lg flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-medium text-white">{item.name}</div>
                        <div className="text-[11px] text-stone-400 capitalize">{item.category}</div>
                      </div>
                      <span className="font-mono-tabular text-amber-300">x{entry.quantity}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 6. STATISTICS APP */}
          {app === 'stats' && (
            <div className="space-y-3">
              <h3 className="font-display text-lg tracking-wide text-white">Hunter Career</h3>
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['Total Harvests', gameState.stats.totalHarvests],
                  ['Money Earned', `$${gameState.stats.moneyEarned.toLocaleString()}`],
                  ['Distance Travelled', `${(gameState.stats.distanceTravelledM / 1000).toFixed(2)} km`],
                  ['Species Harvested', `${gameState.stats.speciesDiscovered.length} / ${SPECIES_LIST.length}`],
                  ['Shots Fired', gameState.stats.shotsFired],
                  ['Vital Hits', gameState.stats.vitalHits],
                  ['Tracks Inspected', gameState.stats.tracksInspected],
                  ['Saved Trophies', `${gameState.savedAnimals.length} / 10`],
                ].map(([label, val]) => (
                  <div key={String(label)} className="p-3 bg-[#171f19] border border-white/10 rounded-lg">
                    <div className="text-[11px] text-stone-400">{label}</div>
                    <div className="text-base font-bold font-mono-tabular text-white mt-0.5">{val}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7. FIELD SETTINGS APP */}
          {app === 'settings' && (
            <div className="space-y-3.5 text-xs">
              <h3 className="font-display text-lg tracking-wide text-white">Device & Field Settings</h3>

              {onReturnToMainMenu && (
                <div className="p-3 bg-[#18221b] border border-amber-500/35 rounded-lg flex items-center justify-between gap-2">
                  <div>
                    <div className="text-amber-200 font-semibold">Main Menu &amp; Co-Op Lobby</div>
                    <div className="text-[10px] text-stone-400">
                      {roomCode ? `Connected to room ${roomCode}` : 'Host or join a multiplayer hunt'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onReturnToMainMenu}
                    className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Home className="h-3.5 w-3.5" />
                    Main Menu
                  </button>
                </div>
              )}

              <div className="p-3 bg-[#171f19] border border-white/10 rounded-lg flex items-center justify-between gap-2">
                <div>
                  <div className="text-stone-200 font-medium">Mobile Touch Controls</div>
                  <div className="text-[10px] text-stone-400">On-screen stick &amp; hunting buttons</div>
                </div>
                <div className="flex items-center gap-1">
                  {([false, true] as const).map((enabled) => (
                    <button
                      key={String(enabled)}
                      type="button"
                      onClick={() => onUpdateSettings({ ...gameState.settings, mobileControls: enabled })}
                      className={`px-2.5 py-1 rounded border cursor-pointer ${
                        Boolean(gameState.settings.mobileControls) === enabled
                          ? 'bg-amber-600/35 border-amber-500 text-amber-200 font-semibold'
                          : 'bg-[#121814] border-white/10 text-stone-300'
                      }`}
                    >
                      {enabled ? 'On' : 'Off'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 bg-[#171f19] border border-white/10 rounded-lg space-y-3">
                <label className="block space-y-1">
                  <div className="flex justify-between text-stone-300">
                    <span>Master Audio Volume</span>
                    <span className="font-mono-tabular text-amber-300">
                      {Math.round(gameState.settings.masterVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={gameState.settings.masterVolume}
                    onChange={(e) =>
                      onUpdateSettings({ ...gameState.settings, masterVolume: Number(e.target.value) })
                    }
                    className="w-full accent-amber-500"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-stone-300">
                    <span>Wilderness Ambience</span>
                    <span className="font-mono-tabular text-amber-300">
                      {Math.round(gameState.settings.ambientVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={gameState.settings.ambientVolume}
                    onChange={(e) =>
                      onUpdateSettings({ ...gameState.settings, ambientVolume: Number(e.target.value) })
                    }
                    className="w-full accent-amber-500"
                  />
                </label>
              </div>

              <div className="p-3 bg-[#171f19] border border-white/10 rounded-lg space-y-3">
                <label className="block space-y-1">
                  <div className="flex justify-between text-stone-300">
                    <span>Look Sensitivity</span>
                    <span className="font-mono-tabular text-amber-300">
                      {gameState.settings.mouseSensitivity.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.0}
                    step={0.1}
                    value={gameState.settings.mouseSensitivity}
                    onChange={(e) =>
                      onUpdateSettings({ ...gameState.settings, mouseSensitivity: Number(e.target.value) })
                    }
                    className="w-full accent-amber-500"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-stone-300">
                    <span>ADS / Scope Sensitivity</span>
                    <span className="font-mono-tabular text-amber-300">
                      {(gameState.settings.adsSensitivity ?? 0.65).toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1.5}
                    step={0.05}
                    value={gameState.settings.adsSensitivity ?? 0.65}
                    onChange={(e) =>
                      onUpdateSettings({ ...gameState.settings, adsSensitivity: Number(e.target.value) })
                    }
                    className="w-full accent-amber-500"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-stone-300">
                    <span>Field of View (FOV)</span>
                    <span className="font-mono-tabular text-amber-300">{gameState.settings.fov}°</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={95}
                    step={1}
                    value={gameState.settings.fov}
                    onChange={(e) => onUpdateSettings({ ...gameState.settings, fov: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </label>
              </div>

              <div className="p-3 bg-[#171f19] border border-white/10 rounded-lg space-y-2.5">
                <div className="text-stone-300 font-medium">Graphics Quality</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['low', 'medium', 'high', 'ultra'] as GraphicsSettings['quality'][]).map((q) => {
                    const presetMap: Record<GraphicsSettings['quality'], Partial<GraphicsSettings>> = {
                      low: {
                        quality: 'low',
                        resolutionScale: 0.75,
                        shadows: false,
                        shadowQuality: 'off',
                        foliageDensity: 'low',
                        waterQuality: 'simple',
                        atmosphericLighting: 'standard',
                        anisotropy: 1,
                        drawDistance: 180,
                      },
                      medium: {
                        quality: 'medium',
                        resolutionScale: 0.9,
                        shadows: true,
                        shadowQuality: 'medium',
                        foliageDensity: 'medium',
                        waterQuality: 'reflective',
                        atmosphericLighting: 'enhanced',
                        anisotropy: 4,
                        drawDistance: 260,
                      },
                      high: {
                        quality: 'high',
                        resolutionScale: 1.0,
                        shadows: true,
                        shadowQuality: 'high',
                        foliageDensity: 'high',
                        waterQuality: 'reflective',
                        atmosphericLighting: 'enhanced',
                        anisotropy: 8,
                        drawDistance: 360,
                      },
                      ultra: {
                        quality: 'ultra',
                        resolutionScale: 1.15,
                        shadows: true,
                        shadowQuality: 'ultra',
                        foliageDensity: 'ultra',
                        waterQuality: 'reflective',
                        atmosphericLighting: 'cinematic',
                        anisotropy: 16,
                        drawDistance: 460,
                      },
                    };
                    return (
                      <button
                        key={q}
                        onClick={() => onUpdateSettings({ ...gameState.settings, ...presetMap[q] })}
                        className={`py-1.5 capitalize rounded border cursor-pointer ${
                          gameState.settings.quality === q
                            ? 'bg-amber-600/35 border-amber-500 text-amber-200 font-semibold'
                            : 'bg-[#121814] border-white/10 text-stone-300'
                        }`}
                      >
                        {q}
                      </button>
                    );
                  })}
                </div>
                <label className="block space-y-1 pt-1">
                  <div className="flex justify-between text-stone-300">
                    <span>View Distance</span>
                    <span className="font-mono-tabular text-amber-300">{gameState.settings.drawDistance} m</span>
                  </div>
                  <input
                    type="range"
                    min={90}
                    max={480}
                    step={10}
                    value={gameState.settings.drawDistance}
                    onChange={(e) => onUpdateSettings({ ...gameState.settings, drawDistance: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </label>

                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-stone-300 text-[11px]">
                    <span>Shadow Detail</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['off', 'medium', 'high', 'ultra'] as GraphicsSettings['shadowQuality'][]).map((sq) => (
                      <button
                        key={sq}
                        onClick={() =>
                          onUpdateSettings({ ...gameState.settings, shadowQuality: sq, shadows: sq !== 'off' })
                        }
                        className={`py-1 capitalize rounded border text-[11px] cursor-pointer ${
                          (gameState.settings.shadows ? gameState.settings.shadowQuality : 'off') === sq
                            ? 'bg-amber-600/35 border-amber-500 text-amber-200 font-semibold'
                            : 'bg-[#121814] border-white/10 text-stone-300'
                        }`}
                      >
                        {sq}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-stone-300 text-[11px]">
                    <span>Foliage &amp; Grass</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['low', 'medium', 'high', 'ultra'] as GraphicsSettings['foliageDensity'][]).map((fd) => (
                      <button
                        key={fd}
                        onClick={() => onUpdateSettings({ ...gameState.settings, foliageDensity: fd })}
                        className={`py-1 capitalize rounded border text-[11px] cursor-pointer ${
                          gameState.settings.foliageDensity === fd
                            ? 'bg-amber-600/35 border-amber-500 text-amber-200 font-semibold'
                            : 'bg-[#121814] border-white/10 text-stone-300'
                        }`}
                      >
                        {fd}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-stone-300 text-[11px]">
                    <span>Lighting &amp; Atmosphere</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['standard', 'enhanced', 'cinematic'] as GraphicsSettings['atmosphericLighting'][]).map((at) => (
                      <button
                        key={at}
                        onClick={() => onUpdateSettings({ ...gameState.settings, atmosphericLighting: at })}
                        className={`py-1 capitalize rounded border text-[11px] cursor-pointer ${
                          gameState.settings.atmosphericLighting === at
                            ? 'bg-amber-600/35 border-amber-500 text-amber-200 font-semibold'
                            : 'bg-[#121814] border-white/10 text-stone-300'
                        }`}
                      >
                        {at}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-stone-300 text-[11px] mb-1">Water</div>
                    <div className="grid grid-cols-2 gap-1">
                      {(['simple', 'reflective'] as GraphicsSettings['waterQuality'][]).map((wq) => (
                        <button
                          key={wq}
                          onClick={() => onUpdateSettings({ ...gameState.settings, waterQuality: wq })}
                          className={`py-1 capitalize rounded border text-[11px] cursor-pointer ${
                            gameState.settings.waterQuality === wq
                              ? 'bg-amber-600/35 border-amber-500 text-amber-200 font-semibold'
                              : 'bg-[#121814] border-white/10 text-stone-300'
                          }`}
                        >
                          {wq}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-stone-300 text-[11px] mb-1">Anisotropy</div>
                    <div className="grid grid-cols-4 gap-1">
                      {([1, 4, 8, 16] as GraphicsSettings['anisotropy'][]).map((an) => (
                        <button
                          key={an}
                          onClick={() => onUpdateSettings({ ...gameState.settings, anisotropy: an })}
                          className={`py-1 rounded border text-[10px] font-mono-tabular cursor-pointer ${
                            gameState.settings.anisotropy === an
                              ? 'bg-amber-600/35 border-amber-500 text-amber-200 font-semibold'
                              : 'bg-[#121814] border-white/10 text-stone-300'
                          }`}
                        >
                          {an}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 9. AVATAR / FULL-BODY 3D WARDROBE APP */}
          {app === 'avatar' && (
            <div className="space-y-3">
              <div>
                <h3 className="font-display text-lg tracking-wide text-white">Avatar &amp; Wardrobe</h3>
                <p className="text-[11px] text-stone-400">Live 3D character synced in multiplayer</p>
              </div>

              {/* Interactive Live 3D Full-Body Character Preview */}
              <div className="relative h-[240px] w-full bg-[radial-gradient(circle_at_50%_40%,#243127_0%,#0d130f_76%)] border border-white/15 rounded-xl overflow-hidden">
                <AvatarPreview3D
                  appearance={{
                    hatId: gameState.equippedHat,
                    jacketId: gameState.equippedJacket,
                    trousersId: gameState.equippedTrousers,
                    bootsId: gameState.equippedBoots,
                    glovesId: gameState.equippedGloves,
                    backpackId: gameState.equippedBackpack,
                    headShape: gameState.avatarHeadShape || 'round',
                    skinTone: gameState.avatarSkinTone || '#d8a67d',
                    equippedTool: gameState.hotbar[gameState.activeHotbarIndex] || 'rifle_walnut',
                  }}
                />
                <div className="pointer-events-none absolute bottom-2 left-3 right-3 flex items-center justify-between text-[10px] text-stone-400">
                  <span>Drag to spin 360°</span>
                  <span>Scroll to zoom</span>
                </div>
              </div>

              {/* Wardrobe Category Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {(
                  [
                    ['look', 'Body'],
                    ['hat', 'Hats'],
                    ['jacket', 'Jackets'],
                    ['trousers', 'Pants'],
                    ['boots', 'Boots'],
                    ['gloves', 'Gloves'],
                    ['backpack', 'Packs'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setWardrobeTab(key)}
                    className={`px-2.5 py-1 text-[10px] font-semibold rounded border cursor-pointer whitespace-nowrap shrink-0 ${
                      wardrobeTab === key
                        ? 'bg-amber-600/35 border-amber-500 text-amber-200'
                        : 'bg-[#161e18] border-white/10 text-stone-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Body: Head Shape & Skin Tone */}
              {wardrobeTab === 'look' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-stone-300 uppercase tracking-wider">Head Shape</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {AVATAR_HEAD_SHAPES.map((hs) => (
                        <button
                          key={hs.id}
                          type="button"
                          onClick={() => onSetHeadShape(hs.id)}
                          className={`py-2 text-xs font-medium rounded border cursor-pointer ${
                            (gameState.avatarHeadShape || 'round') === hs.id
                              ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                              : 'bg-[#161e18] border-white/10 text-stone-300 hover:border-white/25'
                          }`}
                        >
                          {hs.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-stone-300 uppercase tracking-wider">Skin Tone</div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {AVATAR_SKIN_TONES.map((st) => {
                        const selected = (gameState.avatarSkinTone || '#d8a67d').toLowerCase() === st.hex.toLowerCase();
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => onSetSkinTone(st.hex)}
                            title={st.label}
                            className={`h-8 rounded border-2 cursor-pointer transition-transform ${
                              selected ? 'border-amber-400 scale-105' : 'border-white/15 hover:border-white/40'
                            }`}
                            style={{ backgroundColor: st.hex }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Owned Cosmetic Slot Pickers */}
              {wardrobeTab !== 'look' && (() => {
                const slotConfig = {
                  hat: { label: 'Headwear', emptyLabel: 'Bare Head', current: gameState.equippedHat, setter: onEquipHat },
                  jacket: { label: 'Jacket', emptyLabel: 'Ranger Green', current: gameState.equippedJacket, setter: onEquipJacket },
                  trousers: { label: 'Trousers', emptyLabel: 'Field Canvas', current: gameState.equippedTrousers, setter: onEquipTrousers },
                  boots: { label: 'Boots', emptyLabel: 'Trail Leather', current: gameState.equippedBoots, setter: onEquipBoots },
                  gloves: { label: 'Gloves', emptyLabel: 'Bare Hands', current: gameState.equippedGloves, setter: onEquipGloves },
                  backpack: { label: 'Backpack', emptyLabel: 'No Pack', current: gameState.equippedBackpack, setter: onEquipBackpack },
                }[wardrobeTab];

                const owned = gameState.inventory
                  .map((i) => ITEM_MAP[i.itemId])
                  .filter((item) => item && item.category === 'cosmetic' && item.cosmeticType === wardrobeTab);

                return (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-stone-300 uppercase tracking-wider">
                      {slotConfig.label} ({owned.length} Owned)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => slotConfig.setter(undefined)}
                        className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                          !slotConfig.current
                            ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                            : 'bg-[#161e18] border-white/10 text-stone-300 hover:border-white/25'
                        }`}
                      >
                        <div className="text-xs font-bold text-white">Default</div>
                        <div className="text-[10px] text-stone-400">{slotConfig.emptyLabel}</div>
                      </button>
                      {owned.map((item) => {
                        const equipped = slotConfig.current === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => slotConfig.setter(item.id)}
                            className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                              equipped
                                ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                                : 'bg-[#161e18] border-white/10 text-stone-300 hover:border-white/25'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              {item.colorHex && (
                                <span
                                  className="h-2.5 w-2.5 rounded-sm border border-white/25 shrink-0"
                                  style={{ backgroundColor: item.colorHex }}
                                />
                              )}
                              <div className="text-xs font-bold text-white truncate">{item.name}</div>
                            </div>
                            <div className="text-[10px] text-amber-400 mt-0.5">
                              {equipped ? 'Equipped' : 'Tap to Wear'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {owned.length === 0 && (
                      <div className="text-[11px] text-stone-400 bg-[#151c17] border border-white/10 rounded-lg p-3">
                        Visit any Outfitter Lodge shop to preview and buy {slotConfig.label.toLowerCase()} in 3D.
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
