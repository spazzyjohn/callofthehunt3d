import React from 'react';
import { X, RotateCcw } from 'lucide-react';
import { GraphicsSettings } from '../types/game';

interface SettingsModalProps {
  settings: GraphicsSettings;
  openedFromTitle?: boolean;
  onUpdate: (next: GraphicsSettings) => void;
  onClose: () => void;
  onResetSave: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  openedFromTitle = false,
  onUpdate,
  onClose,
  onResetSave,
}) => {
  const applyPreset = (q: GraphicsSettings['quality']) => {
    const map: Record<GraphicsSettings['quality'], Partial<GraphicsSettings>> = {
      low: {
        quality: 'low',
        resolutionScale: 0.75,
        shadows: false,
        shadowQuality: 'off',
        foliageDensity: 'low',
        waterQuality: 'simple',
        atmosphericLighting: 'standard',
        anisotropy: 1,
        drawDistance: 105,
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
        drawDistance: 145,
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
        drawDistance: 190,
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
        drawDistance: 245,
      },
    };
    onUpdate({ ...settings, ...map[q] });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
      <div className="w-full max-w-2xl bg-[#121814] border border-white/15 flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0d120e]">
          <h2 className="font-display text-2xl tracking-wide text-white">Graphics, Audio &amp; Controls</h2>
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs bg-[#1b241d] hover:bg-[#243027] text-stone-200 border border-white/10 flex items-center gap-1.5 cursor-pointer"
          >
            <X className="h-4 w-4" /> {openedFromTitle ? 'Back to Menu' : 'Resume Hunt'}
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto max-h-[75vh] text-xs">
          {/* Input & Mobile Touch Controls */}
          <div className="p-3.5 bg-[#161f18] border border-white/10 flex items-center justify-between gap-4">
            <div>
              <div className="text-stone-100 font-semibold">Mobile Touch Controls</div>
              <div className="text-[11px] text-stone-400 mt-0.5">
                On-screen virtual thumbstick, touch look pad, and tap buttons for phones &amp; tablets.
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {([false, true] as const).map((enabled) => (
                <button
                  key={String(enabled)}
                  type="button"
                  onClick={() => onUpdate({ ...settings, mobileControls: enabled })}
                  className={`px-3 py-1.5 border cursor-pointer font-medium ${
                    Boolean(settings.mobileControls) === enabled
                      ? 'bg-amber-600 border-amber-400 text-white font-semibold'
                      : 'bg-[#121814] border-white/10 text-stone-300'
                  }`}
                >
                  {enabled ? 'On' : 'Off'}
                </button>
              ))}
            </div>
          </div>

          {/* Gamepad / Controller Support Toggle */}
          <div className="p-3.5 bg-[#161f18] border border-white/10 flex items-center justify-between gap-4">
            <div>
              <div className="text-stone-100 font-semibold">Gamepad / Controller Support</div>
              <div className="text-[11px] text-stone-400 mt-0.5">
                Enable USB/Bluetooth gamepad controllers (Xbox/PlayStation) for analog movement &amp; aiming.
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {([false, true] as const).map((enabled) => (
                <button
                  key={String(enabled)}
                  type="button"
                  onClick={() => onUpdate({ ...settings, gamepadSupport: enabled })}
                  className={`px-3 py-1.5 border cursor-pointer font-medium ${
                    Boolean(settings.gamepadSupport) === enabled
                      ? 'bg-amber-600 border-amber-400 text-white font-semibold'
                      : 'bg-[#121814] border-white/10 text-stone-300'
                  }`}
                >
                  {enabled ? 'On' : 'Off'}
                </button>
              ))}
            </div>
          </div>

          {/* Quality Preset */}
          <div>
            <div className="text-stone-300 font-medium mb-2">Graphics Quality Preset</div>
            <div className="grid grid-cols-4 gap-2">
              {(['low', 'medium', 'high', 'ultra'] as GraphicsSettings['quality'][]).map((q) => (
                <button
                  key={q}
                  onClick={() => applyPreset(q)}
                  className={`py-2 capitalize border cursor-pointer ${
                    settings.quality === q
                      ? 'bg-amber-600 border-amber-400 text-white font-semibold'
                      : 'bg-[#172019] border-white/10 text-stone-300'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Granular Graphic Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="text-stone-300 font-medium mb-1.5">Shadow Detail</div>
              <div className="grid grid-cols-4 gap-1">
                {(['off', 'medium', 'high', 'ultra'] as GraphicsSettings['shadowQuality'][]).map((sq) => (
                  <button
                    key={sq}
                    onClick={() => onUpdate({ ...settings, shadowQuality: sq, shadows: sq !== 'off' })}
                    className={`py-1.5 capitalize border cursor-pointer ${
                      (settings.shadows ? settings.shadowQuality : 'off') === sq
                        ? 'bg-amber-600/80 border-amber-400 text-white font-semibold'
                        : 'bg-[#172019] border-white/10 text-stone-300'
                    }`}
                  >
                    {sq}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-stone-300 font-medium mb-1.5">Foliage &amp; Grass Density</div>
              <div className="grid grid-cols-4 gap-1">
                {(['low', 'medium', 'high', 'ultra'] as GraphicsSettings['foliageDensity'][]).map((fd) => (
                  <button
                    key={fd}
                    onClick={() => onUpdate({ ...settings, foliageDensity: fd })}
                    className={`py-1.5 capitalize border cursor-pointer ${
                      settings.foliageDensity === fd
                        ? 'bg-amber-600/80 border-amber-400 text-white font-semibold'
                        : 'bg-[#172019] border-white/10 text-stone-300'
                    }`}
                  >
                    {fd}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-stone-300 font-medium mb-1.5">Atmospheric Lighting</div>
              <div className="grid grid-cols-3 gap-1">
                {(['standard', 'enhanced', 'cinematic'] as GraphicsSettings['atmosphericLighting'][]).map((at) => (
                  <button
                    key={at}
                    onClick={() => onUpdate({ ...settings, atmosphericLighting: at })}
                    className={`py-1.5 capitalize border cursor-pointer ${
                      settings.atmosphericLighting === at
                        ? 'bg-amber-600/80 border-amber-400 text-white font-semibold'
                        : 'bg-[#172019] border-white/10 text-stone-300'
                    }`}
                  >
                    {at}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="text-stone-300 font-medium mb-1.5">Water</div>
                <div className="grid grid-cols-2 gap-1">
                  {(['simple', 'reflective'] as GraphicsSettings['waterQuality'][]).map((wq) => (
                    <button
                      key={wq}
                      onClick={() => onUpdate({ ...settings, waterQuality: wq })}
                      className={`py-1.5 capitalize border cursor-pointer ${
                        settings.waterQuality === wq
                          ? 'bg-amber-600/80 border-amber-400 text-white font-semibold'
                          : 'bg-[#172019] border-white/10 text-stone-300'
                      }`}
                    >
                      {wq}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-stone-300 font-medium mb-1.5">Texture Filter</div>
                <div className="grid grid-cols-4 gap-1">
                  {([1, 4, 8, 16] as GraphicsSettings['anisotropy'][]).map((an) => (
                    <button
                      key={an}
                      onClick={() => onUpdate({ ...settings, anisotropy: an })}
                      className={`py-1.5 border cursor-pointer font-mono-tabular ${
                        settings.anisotropy === an
                          ? 'bg-amber-600/80 border-amber-400 text-white font-semibold'
                          : 'bg-[#172019] border-white/10 text-stone-300'
                      }`}
                    >
                      {an}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <div className="flex justify-between text-stone-300">
                <span>Resolution Scale</span>
                <span className="font-mono-tabular text-amber-300">{Math.round(settings.resolutionScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.5}
                step={0.05}
                value={settings.resolutionScale}
                onChange={(e) => onUpdate({ ...settings, resolutionScale: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between text-stone-300">
                <span>Draw Distance</span>
                <span className="font-mono-tabular text-amber-300">{settings.drawDistance} m</span>
              </div>
              <input
                type="range"
                min={90}
                max={280}
                step={10}
                value={settings.drawDistance}
                onChange={(e) => onUpdate({ ...settings, drawDistance: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between text-stone-300">
                <span>Field of View (FOV)</span>
                <span className="font-mono-tabular text-amber-300">{settings.fov}°</span>
              </div>
              <input
                type="range"
                min={60}
                max={95}
                step={1}
                value={settings.fov}
                onChange={(e) => onUpdate({ ...settings, fov: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between text-stone-300">
                <span>Mouse Sensitivity</span>
                <span className="font-mono-tabular text-amber-300">{settings.mouseSensitivity.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.0}
                step={0.1}
                value={settings.mouseSensitivity}
                onChange={(e) => onUpdate({ ...settings, mouseSensitivity: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between text-stone-300">
                <span>ADS / Scope Sensitivity</span>
                <span className="font-mono-tabular text-amber-300">{(settings.adsSensitivity ?? 0.65).toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1.5}
                step={0.05}
                value={settings.adsSensitivity ?? 0.65}
                onChange={(e) => onUpdate({ ...settings, adsSensitivity: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between text-stone-300">
                <span>Master Audio Volume</span>
                <span className="font-mono-tabular text-amber-300">{Math.round(settings.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => onUpdate({ ...settings, masterVolume: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between text-stone-300">
                <span>Wilderness Ambience</span>
                <span className="font-mono-tabular text-amber-300">{Math.round(settings.ambientVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.ambientVolume}
                onChange={(e) => onUpdate({ ...settings, ambientVolume: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>
          </div>

          {/* Controls Summary */}
          <div className="p-4 bg-[#151c17] border border-white/10 space-y-1.5">
            <div className="font-semibold text-white mb-1">Field Controls</div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-stone-300">
              <span>WASD: Move</span>
              <span>Shift: Sprint</span>
              <span>C: Toggle Crouch</span>
              <span>Space: Jump</span>
              <span>Left Click: Fire / Call / Photo</span>
              <span>Right Click: Aim / Scope</span>
              <span>Scroll Wheel (Aiming): Zoom</span>
              <span>R: Reload Weapon</span>
              <span>TAB: Tracking Interface</span>
              <span>H: Hunting Smartphone</span>
              <span>I: Inventory &amp; Hotbar</span>
              <span>E: Harvest / Lodge Interact</span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-white/10">
            <button
              onClick={onResetSave}
              className="px-3 py-2 text-xs text-rose-300 hover:text-rose-200 bg-rose-950/40 border border-rose-500/30 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Save Progress
            </button>
            <button
              onClick={onClose}
              className="px-5 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
