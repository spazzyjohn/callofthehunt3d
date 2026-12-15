import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ScanLine, Award, Bookmark, DollarSign, ShieldAlert } from 'lucide-react';
import { buildArticulatedAnimal } from '../engine/animals';
import { HarvestData } from '../types/game';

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
  const xraySetterRef = useRef<((v: boolean) => void) | null>(null);

  useEffect(() => {
    xraySetterRef.current?.(xray);
  }, [xray]);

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

    // Bullet Wound Trajectory Tubes & Impact Points inside X-Ray view
    const woundGroup = new THREE.Group();
    const hitZones = harvest.hits.map((h) => h.zone);
    harvest.hits.forEach((hit) => {
      const p1 = new THREE.Vector3(...hit.entryLocal);
      const p2 = new THREE.Vector3(...hit.exitLocal);
      const color = hit.isVital ? 0xff2a2a : 0xfacc15;
      const dist = Math.max(0.12, p1.distanceTo(p2));
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      const dir = p2.clone().sub(p1).normalize();

      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.008, dist, 8),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 })
      );
      tube.position.copy(mid);
      tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      tube.renderOrder = 60;

      const entryDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 10, 10),
        new THREE.MeshBasicMaterial({ color, depthTest: false })
      );
      entryDot.position.copy(p1);
      entryDot.renderOrder = 61;

      const exitDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.024, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false })
      );
      exitDot.position.copy(p2);
      exitDot.renderOrder = 61;

      woundGroup.add(tube, entryDot, exitDot);
    });
    woundGroup.visible = false;
    rig.root.add(woundGroup);

    xraySetterRef.current = (enabled: boolean) => {
      rig.setXrayMode(enabled, hitZones);
      woundGroup.visible = enabled;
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
    const renderTick = () => {
      if (disposed) return;
      if (!dragging) orbitYaw += 0.004;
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 pointer-events-auto">
      <div className="w-full max-w-5xl bg-[#111713] border border-white/15 grid grid-cols-1 lg:grid-cols-12 overflow-hidden shadow-2xl">
        {/* Left: Interactive 3D Animal + X-Ray Viewport */}
        <div className="lg:col-span-7 relative min-h-[380px] lg:min-h-[520px] bg-[#0d120e] border-b lg:border-b-0 lg:border-r border-white/10">
          <div ref={viewportRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
          <div className="absolute left-4 top-4 flex items-center gap-2">
            <button
              onClick={() => setXray((v) => !v)}
              className={`px-3.5 py-2 text-xs font-semibold flex items-center gap-2 border cursor-pointer transition-colors ${
                xray
                  ? 'bg-sky-600/30 border-sky-400 text-sky-200'
                  : 'bg-[#171f19]/90 border-white/15 text-stone-200 hover:border-amber-400'
              }`}
            >
              <ScanLine className="h-4 w-4" />
              {xray ? 'Anatomical X-Ray: ON' : 'Anatomical X-Ray View'}
            </button>
          </div>
          {xray && (
            <div className="absolute right-4 top-4 bg-[#0b100d]/92 border border-sky-500/30 px-3 py-2 text-[11px] space-y-1 text-stone-300">
              <div className="font-semibold text-sky-300">Internal Organs</div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#e02424]" /> Heart
                <span className="h-2 w-2 rounded-full bg-[#e87979] ml-1" /> Lungs
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#8f3b2e]" /> Liver
                <span className="h-2 w-2 rounded-full bg-[#f5b7b1] ml-1" /> Brain
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#e6dfd1]" /> Spine
                <span className="h-2 w-2 rounded-full bg-[#ff2a2a] ml-1" /> Struck / Path
              </div>
            </div>
          )}
          <div className="absolute bottom-3 left-4 text-[11px] text-stone-400">
            Drag to rotate 3D specimen · Scroll to zoom
          </div>
        </div>

        {/* Right: Detailed Harvest Inspection Report & Actions */}
        <div className="lg:col-span-5 p-6 flex flex-col justify-between space-y-5">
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
