import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ScanLine, Award, Bookmark, DollarSign, ShieldAlert, Info } from 'lucide-react';
import { buildArticulatedAnimal } from '../engine/animals';
import { AnatomicalZone, HarvestData } from '../types/game';

const ANATOMY_INFO: Record<
  AnatomicalZone,
  { label: string; color: string; rating: string; summary: string }
> = {
  heart: {
    label: 'Heart',
    color: '#dc2626',
    rating: 'Instant Vital',
    summary: 'Tucked low in the chest just behind the shoulder elbow. Produces rapid, ethical drops with maximum quick-kill bonus.',
  },
  lungs: {
    label: 'Lungs',
    color: '#f472b6',
    rating: 'Double-Vital Target',
    summary: 'Broadest vital target in the upper-middle ribcage behind the shoulder blade. Reliable broadside placement at long range.',
  },
  liver: {
    label: 'Liver',
    color: '#c084fc',
    rating: 'Delayed Vital',
    summary: 'Located behind the diaphragm just aft of the lungs. Causes moderate bleed rate; animal may travel a short distance.',
  },
  brain: {
    label: 'Brain',
    color: '#facc15',
    rating: 'Precision CNS',
    summary: 'Instant incapacitation, though small and risks trophy skull damage if poorly aligned. Reserved for close, stationary shots.',
  },
  spine: {
    label: 'Spine',
    color: '#eab308',
    rating: 'CNS Paralysis',
    summary: 'High along the backline beneath the vertebrae. Anchors the animal immediately; follow-up chest shot recommended if needed.',
  },
  neck: {
    label: 'Neck',
    color: '#fb923c',
    rating: 'High-Risk',
    summary: 'Carries major arteries and cervical vertebrae. Narrow margin for error compared to the broadside heart-lung pocket.',
  },
  flesh: {
    label: 'Flesh / Muscle',
    color: '#94a3b8',
    rating: 'Non-Vital',
    summary: 'Non-lethal hit outside vital cavities. Leaves light blood tracks; aim slightly forward and lower behind the front leg.',
  },
  limb: {
    label: 'Limb / Leg',
    color: '#64748b',
    rating: 'Non-Vital',
    summary: 'Striking a leg wounds the animal without stopping vital function. Wait for a clear broadside profile before firing.',
  },
};

interface HarvestModalProps {
  harvest: HarvestData;
  savedCount: number;
  money: number;
  onSell: () => void;
  onSave: () => void;
  onTaxidermyNow: () => void;
}

export const HarvestModal: React.FC<HarvestModalProps> = ({
  harvest,
  savedCount,
  money,
  onSell,
  onSave,
  onTaxidermyNow,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [xray, setXray] = useState(false);
  const [showScanPanel, setShowScanPanel] = useState(false);
  const [selectedZone, setSelectedZone] = useState<AnatomicalZone>(
    harvest.hits[0]?.zone || 'lungs'
  );
  const xraySetterRef = useRef<((v: boolean, focusZone?: AnatomicalZone) => void) | null>(null);

  useEffect(() => {
    xraySetterRef.current?.(xray, selectedZone);
  }, [xray, selectedZone]);

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    const w = container.clientWidth || 520;
    const h = container.clientHeight || 420;
    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101612);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 40);
    const keyLight = new THREE.DirectionalLight(0xffe7c4, 2.0);
    keyLight.position.set(3, 5, 4);
    const rimLight = new THREE.DirectionalLight(0x9bc4e2, 0.9);
    rimLight.position.set(-4, 3, -3);
    const hemi = new THREE.HemisphereLight(0xdce8f2, 0x2f2920, 0.7);
    scene.add(keyLight, rimLight, hemi);

    // Turntable Pedestal
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3, 1.4, 0.16, 32),
      new THREE.MeshStandardMaterial({ color: 0x2b241d, roughness: 0.75 })
    );
    pedestal.position.y = -0.08;
    scene.add(pedestal);

    const rig = buildArticulatedAnimal(
      harvest.speciesId,
      harvest.gender,
      harvest.furVariation,
      harvest.antlerSeed,
      harvest.antlerScale
    );
    rig.applyTaxidermyPose('alert', false);
    scene.add(rig.root);

    // Bullet Wound Trajectory Cavitation Cones, Oriented Entry Rings, Animated Tracer Pulses & Exit Markers
    const woundGroup = new THREE.Group();
    const woundPulseTargets: THREE.Mesh[] = [];
    const tracerPulses: { mesh: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3; phase: number }[] = [];
    const hitZones = harvest.hits.map((h) => h.zone);
    harvest.hits.forEach((hit, hitIdx) => {
      const p1 = new THREE.Vector3(...hit.entryLocal);
      const p2 = new THREE.Vector3(...hit.exitLocal);
      const color = hit.isVital ? 0xff2a2a : 0xfacc15;
      const dist = Math.max(0.16, p1.distanceTo(p2));
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      const dir = p2.clone().sub(p1);
      if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
      dir.normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

      // Core trajectory beam
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.009, 0.007, dist, 10),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.96 })
      );
      tube.position.copy(mid);
      tube.quaternion.copy(quat);
      tube.renderOrder = 60;

      // Translucent temporary cavitation cone widening along internal path
      const cavity = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.044, dist * 0.9, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color,
          depthTest: false,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
        })
      );
      cavity.position.copy(mid);
      cavity.quaternion.copy(quat);
      cavity.renderOrder = 58;
      woundPulseTargets.push(cavity);

      // Oriented impact entry halo ring
      const entryRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.036, 0.006, 8, 20),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 })
      );
      entryRing.position.copy(p1);
      entryRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      entryRing.renderOrder = 62;
      woundPulseTargets.push(entryRing);

      const entryDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 10, 10),
        new THREE.MeshBasicMaterial({ color, depthTest: false })
      );
      entryDot.position.copy(p1);
      entryDot.renderOrder = 63;

      const exitDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.018, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xe2e8f0, depthTest: false })
      );
      exitDot.position.copy(p2);
      exitDot.renderOrder = 62;

      // Animated glowing ballistic tracer pulse travelling from entry -> exit along wound path
      const tracer = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.96 })
      );
      tracer.renderOrder = 66;
      tracerPulses.push({ mesh: tracer, start: p1.clone(), end: p2.clone(), phase: hitIdx * 0.35 });

      woundGroup.add(cavity, tube, entryRing, entryDot, exitDot, tracer);
    });
    woundGroup.visible = false;
    rig.root.add(woundGroup);

    xraySetterRef.current = (enabled: boolean, focusZone?: AnatomicalZone) => {
      const highlightSet = focusZone ? Array.from(new Set([...hitZones, focusZone])) : hitZones;
      rig.setXrayMode(enabled, highlightSet);
      woundGroup.visible = enabled;
      pedestal.visible = !enabled;
      scene.background = new THREE.Color(enabled ? 0x020811 : 0x101612);
    };

    // Fit camera to bounding box
    const box = new THREE.Box3().setFromObject(rig.root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.7);
    let orbitYaw = 0.65;
    let orbitPitch = 0.2;
    let orbitDist = maxDim * 2.15;
    let dragging = false;
    let prevX = 0;
    let prevY = 0;

    const onDown = (e: MouseEvent) => {
      dragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e: MouseEvent) => {
      if (!dragging) return;
      orbitYaw -= (e.clientX - prevX) * 0.01;
      orbitPitch = THREE.MathUtils.clamp(orbitPitch + (e.clientY - prevY) * 0.008, -0.35, 1.1);
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      orbitDist = THREE.MathUtils.clamp(orbitDist + e.deltaY * 0.003, maxDim * 1.1, maxDim * 3.8);
    };
    const dom = renderer.domElement;
    dom.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: true });

    let frameId = 0;
    let disposed = false;
    let pulseClock = 0;
    const renderTick = () => {
      if (disposed) return;
      pulseClock += 0.08;
      if (!dragging) orbitYaw += 0.004;
      if (woundGroup.visible) {
        const sPulse = 1 + Math.sin(pulseClock * 2.2) * 0.1;
        for (const m of woundPulseTargets) {
          m.scale.setScalar(sPulse);
        }
        for (const tp of tracerPulses) {
          const u = (pulseClock * 0.24 + tp.phase) % 1;
          tp.mesh.position.lerpVectors(tp.start, tp.end, u);
          tp.mesh.scale.setScalar(0.85 + Math.sin(u * Math.PI) * 0.45);
        }
      }
      camera.position.set(
        center.x + Math.sin(orbitYaw) * Math.cos(orbitPitch) * orbitDist,
        center.y + Math.sin(orbitPitch) * orbitDist,
        center.z + Math.cos(orbitYaw) * Math.cos(orbitPitch) * orbitDist
      );
      camera.lookAt(center);
      renderer.render(scene, camera);
      if (isSoftwareGl) {
        frameId = window.setTimeout(renderTick, 80);
      } else {
        frameId = requestAnimationFrame(renderTick);
      }
    };
    renderTick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      dom.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      dom.removeEventListener('wheel', onWheel);
      env.dispose();
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, [harvest]);

  const firstHit = harvest.hits[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 pointer-events-auto">
      <div className="w-full max-w-5xl max-h-[94dvh] bg-[#111713] border border-white/15 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden shadow-2xl">
        {/* Left: Interactive 3D Animal + X-Ray Viewport */}
        <div className="lg:col-span-7 relative min-h-[260px] sm:min-h-[380px] lg:min-h-[520px] bg-[#0d120e] border-b lg:border-b-0 lg:border-r border-white/10">
          <div ref={viewportRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
          {/* Radiographic Forensic Scanner Reticle & Subtle Scanline Grid (X-Ray ON) */}
          {xray && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div
                className="w-full h-full opacity-20"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(56,189,248,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.22) 1px, transparent 1px)',
                  backgroundSize: '32px 32px',
                }}
              />
              <div className="absolute inset-0 bg-radial from-transparent via-transparent to-[#020810]/70" />
              <div className="absolute left-3 bottom-9 border-l-2 border-b-2 border-sky-400/60 w-5 h-5" />
              <div className="absolute right-3 bottom-9 border-r-2 border-b-2 border-sky-400/60 w-5 h-5" />
            </div>
          )}
          <div className="absolute left-3 sm:left-4 top-3 sm:top-4 flex items-center gap-2 z-10">
            <button
              onClick={() =>
                setXray((v) => {
                  const next = !v;
                  if (!next) setShowScanPanel(false);
                  return next;
                })
              }
              className={`px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold flex items-center gap-2 border cursor-pointer transition-colors ${
                xray
                  ? 'bg-sky-500/30 border-sky-300 text-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.25)]'
                  : 'bg-[#171f19]/90 border-white/15 text-stone-200 hover:border-amber-400'
              }`}
            >
              <ScanLine className="h-4 w-4" />
              {xray ? 'Radiographic X-Ray: ON' : 'Anatomical X-Ray View'}
            </button>
          </div>
          {xray && (
            <div className="absolute right-3 sm:right-4 top-3 sm:top-4 z-10 flex flex-col items-end gap-2">
              <button
                type="button"
                onClick={() => setShowScanPanel((v) => !v)}
                className={`px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold flex items-center gap-2 border cursor-pointer transition-colors ${
                  showScanPanel
                    ? 'bg-sky-500/35 border-sky-300 text-sky-50'
                    : 'bg-[#040d14]/92 border-sky-400/55 text-sky-200 hover:border-sky-300'
                }`}
              >
                <Info className="h-3.5 w-3.5" />
                {showScanPanel ? 'Hide Vital Report' : `Vital Report (${harvest.hits.length})`}
              </button>
              {showScanPanel && (
                <div className="w-60 sm:w-68 max-h-[68vh] overflow-y-auto bg-[#040d14]/95 border border-sky-400/45 p-2.5 sm:p-3 text-[10px] sm:text-[11px] space-y-2.5 text-stone-200 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-sky-400/20 pb-1.5">
                    <span className="font-semibold tracking-wide text-sky-300 uppercase text-[10px]">Ballistic Forensic Scan</span>
                    <Info className="h-3.5 w-3.5 text-sky-400/80" />
                  </div>
              {harvest.hits.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wide text-sky-400/80 font-semibold">
                    Wound Channels ({harvest.hits.length})
                  </div>
                  {harvest.hits.map((h, i) => {
                    const dx = h.exitLocal[0] - h.entryLocal[0];
                    const dy = h.exitLocal[1] - h.entryLocal[1];
                    const dz = h.exitLocal[2] - h.entryLocal[2];
                    const penCm = Math.round(Math.hypot(dx, dy, dz) * 100);
                    const absX = Math.abs(dx);
                    const absZ = Math.abs(dz);
                    const angleLabel =
                      absX > absZ * 1.45 ? 'Broadside' : absZ > absX * 1.45 ? (dz > 0 ? 'Rear' : 'Frontal') : 'Quartering';
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setSelectedZone(h.zone)}
                        className="w-full text-left px-2 py-1.5 bg-[#081722] hover:bg-[#0d2232] border border-sky-400/25 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            Shot #{i + 1} · {ANATOMY_INFO[h.zone].label}
                          </div>
                          <div className="text-[9.5px] text-sky-200/80 font-mono-tabular">
                            {angleLabel} · {penCm} cm path
                          </div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 text-[9px] font-bold uppercase shrink-0 ${
                            h.isVital ? 'bg-rose-500/25 text-rose-300 border border-rose-400/40' : 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                          }`}
                        >
                          {h.isVital ? 'Vital' : 'Non-Vital'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="grid grid-cols-2 gap-1 pt-0.5">
                {(['heart', 'lungs', 'liver', 'brain', 'spine', 'neck'] as AnatomicalZone[]).map((z) => {
                  const info = ANATOMY_INFO[z];
                  const wasHit = harvest.hits.some((h) => h.zone === z);
                  const active = selectedZone === z;
                  return (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setSelectedZone(z)}
                      className={`px-2 py-1 text-left flex items-center gap-1.5 border cursor-pointer transition-colors ${
                        active
                          ? 'bg-sky-600/35 border-sky-300 text-white'
                          : 'bg-[#081620] border-white/10 text-stone-300 hover:border-sky-400/50'
                      }`}
                    >
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: info.color }} />
                      <span className="truncate">{info.label}</span>
                      {wasHit && <span className="ml-auto text-rose-400 font-bold">●</span>}
                    </button>
                  );
                })}
              </div>
              <div className="border-t border-white/10 pt-2 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{ANATOMY_INFO[selectedZone].label}</span>
                  <span className="text-[10px] text-amber-300">{ANATOMY_INFO[selectedZone].rating}</span>
                </div>
                  <p className="text-[10px] leading-relaxed text-stone-300">
                    {ANATOMY_INFO[selectedZone].summary}
                  </p>
                </div>
              </div>
              )}
            </div>
          )}
          <div className="absolute bottom-2.5 left-3 sm:left-4 text-[11px] text-stone-400 z-10">
            Drag to rotate 3D specimen · Scroll to zoom
          </div>
        </div>

        {/* Right: Detailed Harvest Inspection Report & Actions */}
        <div className="lg:col-span-5 p-4 sm:p-6 flex flex-col justify-between space-y-4 sm:space-y-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs text-amber-400 font-medium">
                  Harvest Inspection · {harvest.regionName}
                </div>
                <h2 className="font-display text-3xl text-white mt-0.5">{harvest.speciesName}</h2>
              </div>
              <div className="text-right">
                <div className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-300 font-mono-tabular">
                  <Award className="h-4 w-4" /> {harvest.trophyMedal}
                </div>
                <div className="text-xs font-mono-tabular text-stone-400">
                  Score {harvest.trophyScore}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs bg-[#171e19] border border-white/10 p-3.5">
              <div>
                <div className="text-stone-400">Gender & Age</div>
                <div className="text-white font-medium mt-0.5">
                  {harvest.gender} · {harvest.ageStage}
                </div>
              </div>
              <div>
                <div className="text-stone-400">Body Weight</div>
                <div className="text-white font-mono-tabular font-medium mt-0.5">
                  {harvest.weightKg} kg
                </div>
              </div>
              <div>
                <div className="text-stone-400">Fur / Plumage</div>
                <div className="text-white font-medium mt-0.5">
                  {harvest.furName} ({harvest.furRarity})
                </div>
              </div>
              <div>
                <div className="text-stone-400">Shot Distance</div>
                <div className="text-white font-mono-tabular font-medium mt-0.5">
                  {firstHit ? `${firstHit.distanceM} m` : '—'}
                </div>
              </div>
              <div>
                <div className="text-stone-400">Weapon Used</div>
                <div className="text-white font-medium mt-0.5 truncate">
                  {firstHit ? firstHit.weaponName : '—'}
                </div>
              </div>
              <div>
                <div className="text-stone-400">Ammunition</div>
                <div className="text-white font-medium mt-0.5 truncate">
                  {firstHit ? firstHit.ammoName : '—'}
                </div>
              </div>
            </div>

            {/* Ballistics & Organ Breakdown */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-stone-300">
                Shot Breakdown ({harvest.hits.length} Hit{harvest.hits.length !== 1 ? 's' : ''})
              </div>
              <div className="max-h-28 overflow-y-auto space-y-1.5">
                {harvest.hits.map((h, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between text-xs bg-[#151c17] px-3 py-2 border border-white/10"
                  >
                    <div>
                      <span className={h.isVital ? 'text-rose-400 font-semibold' : 'text-amber-300'}>
                        {h.zone.toUpperCase()}
                      </span>
                      <span className="text-stone-400"> · {h.weaponName}</span>
                    </div>
                    <span className="font-mono-tabular text-stone-300">{h.distanceM} m</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-4 text-[11px] pt-1">
                <span className={harvest.integrityBonus ? 'text-emerald-400' : 'text-stone-500'}>
                  Integrity Bonus: {harvest.integrityBonus ? '+25%' : 'Missed'}
                </span>
                <span className={harvest.quickKillBonus ? 'text-emerald-400' : 'text-stone-500'}>
                  Quick-Kill Bonus: {harvest.quickKillBonus ? '+15%' : 'None'}
                </span>
              </div>
            </div>
          </div>

          {/* Actions: Harvest & Sell / Save Animal / Taxidermy */}
          <div className="space-y-2.5 pt-3 border-t border-white/10">
            <button
              onClick={onSell}
              className="w-full py-3 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <DollarSign className="h-4 w-4" />
              Harvest & Sell (+${harvest.cashValue.toLocaleString()})
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={onSave}
                disabled={savedCount >= 10}
                className={`py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer ${
                  savedCount >= 10
                    ? 'bg-stone-800 border-stone-700 text-stone-500 cursor-not-allowed'
                    : 'bg-[#19231b] hover:bg-[#233126] border-white/15 text-stone-100'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5 text-amber-400" />
                Save Animal ({savedCount}/10)
              </button>
              <button
                onClick={onTaxidermyNow}
                disabled={money < harvest.taxidermyCost}
                className={`py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer ${
                  money < harvest.taxidermyCost
                    ? 'bg-stone-800 border-stone-700 text-stone-500 cursor-not-allowed'
                    : 'bg-amber-700 hover:bg-amber-600 border-amber-500/40 text-white'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Taxidermy (${harvest.taxidermyCost})
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
